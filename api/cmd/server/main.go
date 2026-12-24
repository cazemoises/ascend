package main

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/golang-migrate/migrate/v4"
	_ "github.com/golang-migrate/migrate/v4/database/postgres"
	_ "github.com/golang-migrate/migrate/v4/source/file"
	_ "github.com/lib/pq"
	"github.com/redis/go-redis/v9"

	"github.com/caze/ascend/api/internal/courses"
	"github.com/caze/ascend/api/internal/handler"
	"github.com/caze/ascend/api/internal/lessons"
	"github.com/caze/ascend/api/internal/login"
	appmw "github.com/caze/ascend/api/internal/middleware"
	"github.com/caze/ascend/api/internal/payments"
	"github.com/caze/ascend/api/internal/router"
	"github.com/caze/ascend/api/internal/store"
)

// runMigrations applies all pending schema migrations before the HTTP router
// starts. MIGRATIONS_PATH points at the SQL files (defaults to ./migrations
// for local `go run` from the repo root; the container image sets it to
// /migrations). golang-migrate takes a Postgres advisory lock, so concurrent
// api replicas won't race each other.
func runMigrations(dbURL string) error {
	path := os.Getenv("MIGRATIONS_PATH")
	if path == "" {
		path = "migrations"
	}
	m, err := migrate.New("file://"+path, dbURL)
	if err != nil {
		return fmt.Errorf("init migrator (path %q): %w", path, err)
	}
	defer m.Close()

	if err := m.Up(); err != nil {
		if errors.Is(err, migrate.ErrNoChange) {
			slog.Info("database schema up to date")
			return nil
		}
		// The database already has a migration this binary doesn't know: an
		// older version coming back in a rollback. Migrations only add things
		// the previous version can ignore (see docs/deploy.md), so it runs.
		if errors.Is(err, fs.ErrNotExist) {
			version, dirty, verr := m.Version()
			if verr == nil && !dirty {
				slog.Warn("database schema is newer than this version", "schema", version)
				return nil
			}
		}
		return fmt.Errorf("apply migrations: %w", err)
	}
	slog.Info("database migrations applied")
	return nil
}

// envInt reads an integer env var, falling back when unset or invalid.
func envInt(name string, fallback int) int {
	if v := os.Getenv(name); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			return n
		}
		slog.Warn("invalid env value, using default", "name", name, "default", fallback)
	}
	return fallback
}

// newLessonsService builds the Drive-backed lessons service from
// GDRIVE_SA_JSON (service-account key, raw or base64 JSON) and
// GDRIVE_FOLDER_ID (Meet's "Google Meet" folder). Returns nil, nil when
// either is unset so the feature is simply off. LESSONS_CACHE_S tunes how
// long the folder listing is cached; LESSONS_WEEKDAY (0=Sunday … 6=Saturday,
// default 5 = Friday, "all" to show every meeting), LESSONS_FROM_HOUR
// (default 18) and LESSONS_TZ (default America/Sao_Paulo) define which
// meetings count as classes for students.
func newLessonsService(db *sql.DB) (*lessons.Service, error) {
	rawCreds := os.Getenv("GDRIVE_SA_JSON")
	folderID := os.Getenv("GDRIVE_FOLDER_ID")
	if rawCreds == "" || folderID == "" {
		return nil, nil
	}
	creds, err := lessons.DecodeCredentials(rawCreds)
	if err != nil {
		return nil, fmt.Errorf("GDRIVE_SA_JSON: %w", err)
	}
	client, err := lessons.NewDriveClient(creds, nil)
	if err != nil {
		return nil, fmt.Errorf("GDRIVE_SA_JSON: %w", err)
	}
	ttl := time.Duration(envInt("LESSONS_CACHE_S", 120)) * time.Second
	schedule, err := lessonsSchedule()
	if err != nil {
		return nil, err
	}
	return lessons.NewService(client, folderID, ttl).
		WithSchedule(schedule).
		WithVisibility(lessons.NewPGVisibility(db)).
		WithSharing(client, lessons.NewPGGrants(db)), nil
}

func lessonsSchedule() (*lessons.Schedule, error) {
	weekday := os.Getenv("LESSONS_WEEKDAY")
	if weekday == "all" {
		return nil, nil
	}
	day := 5 // sexta-feira
	if weekday != "" {
		n, err := strconv.Atoi(weekday)
		if err != nil || n < 0 || n > 6 {
			return nil, fmt.Errorf("LESSONS_WEEKDAY must be 0-6 or \"all\", got %q", weekday)
		}
		day = n
	}
	fromHour := 18
	if v := os.Getenv("LESSONS_FROM_HOUR"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 0 || n > 23 {
			return nil, fmt.Errorf("LESSONS_FROM_HOUR must be 0-23, got %q", v)
		}
		fromHour = n
	}
	tz := os.Getenv("LESSONS_TZ")
	if tz == "" {
		tz = "America/Sao_Paulo"
	}
	loc, err := time.LoadLocation(tz)
	if err != nil {
		return nil, fmt.Errorf("LESSONS_TZ: %w", err)
	}
	return &lessons.Schedule{Weekday: time.Weekday(day), FromHour: fromHour, Location: loc}, nil
}

func main() {
	slog.SetDefault(slog.New(slog.NewJSONHandler(os.Stdout, nil)))

	dbURL := os.Getenv("DATABASE_URL")
	if dbURL == "" {
		slog.Error("DATABASE_URL is not set")
		os.Exit(1)
	}
	db, err := sql.Open("postgres", dbURL)
	if err != nil {
		slog.Error("failed to open database", "err", err)
		os.Exit(1)
	}
	defer db.Close()
	// Queue bursts inside the API instead of exhausting PostgreSQL connections.
	db.SetMaxOpenConns(envInt("DB_MAX_OPEN_CONNS", 20))
	db.SetMaxIdleConns(envInt("DB_MAX_IDLE_CONNS", 5))
	db.SetConnMaxIdleTime(5 * time.Minute)

	if err := db.Ping(); err != nil {
		slog.Error("failed to connect to database", "err", err)
		os.Exit(1)
	}
	slog.Info("connected to database")

	if err := runMigrations(dbURL); err != nil {
		slog.Error("failed to run migrations", "err", err)
		os.Exit(1)
	}

	redisURL := os.Getenv("REDIS_URL")
	if redisURL == "" {
		slog.Error("REDIS_URL is not set")
		os.Exit(1)
	}
	redisOpts, err := redis.ParseURL(redisURL)
	if err != nil {
		slog.Error("invalid REDIS_URL", "err", err)
		os.Exit(1)
	}
	rdb := redis.NewClient(redisOpts)
	if err := rdb.Ping(context.Background()).Err(); err != nil {
		slog.Error("failed to connect to Redis", "err", err)
		os.Exit(1)
	}
	defer rdb.Close()
	slog.Info("connected to Redis")

	s := store.New(db, rdb)

	devFakeEmail := os.Getenv("DEV_FAKE_EMAIL")
	if devFakeEmail != "" {
		slog.Warn("DEV_FAKE_EMAIL ativo — NÃO usar em produção", "email", devFakeEmail)
	}
	pa := appmw.NewPangolinAuth(s, devFakeEmail)
	hom := os.Getenv("ASCEND_ENV") == "hom"
	if hom {
		slog.Warn("homologação: testers can be anyone")
		pa = pa.WithTestPeople(strings.Split(os.Getenv("ASCEND_TESTERS"), ","))
	}

	rl := appmw.NewRateLimiter(rdb,
		envInt("SUBMIT_RATE_LIMIT", 10),
		time.Duration(envInt("SUBMIT_RATE_WINDOW_S", 60))*time.Second,
		appmw.UserKey)

	addr := os.Getenv("API_ADDR")
	if addr == "" {
		addr = "0.0.0.0:8080"
	}

	courseStore := courses.NewStore(db)
	routerOpts := []router.Option{router.WithCourses(courseStore)}
	if svc, err := newLessonsService(db); err != nil {
		slog.Error("lessons disabled: invalid Drive configuration", "err", err)
	} else if svc != nil {
		routerOpts = append(routerOpts, router.WithLessons(svc))
		go svc.KeepWarm(context.Background())
		go courses.Sweep(context.Background(), courseStore, svc.Revoke, 15*time.Minute)
		slog.Info("lessons enabled")
	} else {
		slog.Info("lessons disabled: GDRIVE_SA_JSON / GDRIVE_FOLDER_ID not set")
	}

	if id := os.Getenv("GOOGLE_CLIENT_ID"); id != "" {
		svc, err := login.New(db, login.Config{
			ClientID: id, ClientSecret: os.Getenv("GOOGLE_CLIENT_SECRET"), PublicURL: os.Getenv("PUBLIC_URL"),
		}, func(ctx context.Context, email string) (string, error) {
			u, err := pa.FindOrCreateUser(ctx, email)
			return u.ID, err
		})
		if err != nil {
			slog.Error("own login disabled", "err", err)
		} else {
			pa = pa.WithSessions(svc.Host(), svc.Email)
			routerOpts = append(routerOpts, router.WithLogin(svc))
			slog.Info("own login enabled", "host", svc.Host())
		}
	} else {
		slog.Info("own login disabled: GOOGLE_CLIENT_ID not set")
	}

	if hom {
		routerOpts = append(routerOpts, router.WithTestPeople(handler.TestPeople(s)))
	}
	if key := os.Getenv("ASAAS_API_KEY"); key != "" {
		// Follows the environment, not the key: a key pasted in the wrong
		// place is refused by the provider instead of charging someone.
		base := payments.AsaasProduction
		if hom {
			base = payments.AsaasSandbox
		}
		if v := os.Getenv("ASAAS_URL"); v != "" {
			base = v
		}
		svc := payments.NewService(db, payments.NewAsaas(base, key))
		routerOpts = append(routerOpts, router.WithPayments(svc, os.Getenv("ASAAS_WEBHOOK_TOKEN")))
		go svc.Run(context.Background(), 5*time.Minute)
		slog.Info("payments enabled", "provider", base)
	} else {
		slog.Info("payments disabled: ASAAS_API_KEY not set")
	}

	r := router.New(s, pa, rl, routerOpts...)
	version := os.Getenv("ASCEND_VERSION")
	ready := handler.NewReadiness(version)
	mux := http.NewServeMux()
	mux.Handle("GET /readyz", ready)
	mux.Handle("GET /api/v1/version", handler.Version(version))
	mux.Handle("/", r)
	srv := &http.Server{
		Addr:              addr,
		Handler:           mux,
		ReadHeaderTimeout: 10 * time.Second,
		// Longer than the gateway keeps its idle connections, so it's never
		// the api that closes one the gateway is about to reuse.
		IdleTimeout: 5 * time.Minute,
	}

	go func() {
		slog.Info("server starting", "addr", addr)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			slog.Error("server error", "err", err)
			os.Exit(1)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGTERM, syscall.SIGINT)
	<-quit

	// Stay up while the gateway notices this instance is leaving, then let
	// the requests in progress finish.
	ready.Drain()
	drain := time.Duration(envInt("DRAIN_S", 5)) * time.Second
	slog.Info("server draining", "for", drain.String())
	select {
	case <-time.After(drain):
	case <-quit: // a second signal skips the wait
	}

	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()

	slog.Info("server shutting down")
	if err := srv.Shutdown(ctx); err != nil {
		slog.Error("shutdown error", "err", err)
	}
	slog.Info("server stopped")
}
