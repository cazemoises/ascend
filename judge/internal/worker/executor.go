package worker

import (
	"archive/tar"
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"strconv"
	"sync"
	"time"
)

var (
	ErrTimeLimitExceeded   = errors.New("time limit exceeded")
	ErrRuntimeError        = errors.New("runtime error")
	ErrCompile             = errors.New("compile error")
	ErrOutputLimitExceeded = errors.New("output limit exceeded")
)

type Language string

const (
	LanguagePython     Language = "python"
	LanguageJavaScript Language = "javascript"
	LanguageGo         Language = "go"
	LanguageSQL        Language = "sql"
	LanguageCSharp     Language = "csharp"
	LanguageCPP        Language = "cpp"
)

type RunRequest struct {
	Language      Language
	SourceCode    string
	Input         string
	MemoryLimitMB int
	// Program is what Compile returned; empty for languages that aren't compiled.
	Program []byte
}

type RunResult struct {
	Stdout   string
	Stderr   string
	ExitCode int
}

type DockerExecutor interface {
	// Compile builds the submission once, for every test case to run. Languages
	// that aren't compiled return nil. A source that doesn't build is ErrCompile,
	// with the compiler's message in the result's Stderr.
	Compile(ctx context.Context, req RunRequest) ([]byte, RunResult, error)
	Run(ctx context.Context, req RunRequest) (RunResult, error)
}

type dockerCLIExecutor struct {
	binary string
}

func NewDockerExecutor(binary string) DockerExecutor {
	if binary == "" {
		binary = "docker"
	}
	return &dockerCLIExecutor{binary: binary}
}

const (
	maxRunOutput = 64 * 1024
	// A Go binary is a couple of MB; the others, a few KB.
	maxProgram = 32 * 1024 * 1024
	// Compilers need more than most challenges allow the program.
	compileMemoryMB = 768
)

func (e *dockerCLIExecutor) Compile(ctx context.Context, req RunRequest) ([]byte, RunResult, error) {
	t, err := toolchainFor(req.Language)
	if err != nil {
		return nil, RunResult{}, err
	}
	if t.compile == "" {
		return nil, RunResult{}, nil
	}
	payload, err := buildArchive(archiveFile{name: t.source, content: []byte(req.SourceCode)})
	if err != nil {
		return nil, RunResult{}, fmt.Errorf("build source archive: %w", err)
	}
	// The compiler talks on stderr; stdout is the program itself.
	result, err := e.sandbox(ctx, t.image, t.compile+" >&2 && cat /tmp/"+t.program, payload, compileMemoryMB, maxProgram)
	program := []byte(result.Stdout)
	result.Stdout = ""
	switch {
	case err == nil && len(program) == 0:
		return nil, result, fmt.Errorf("compiler left no program: %w", ErrRuntimeError)
	case err != nil && result.ExitCode != 0:
		// The compiler ran and refused: that's the student's to fix.
		return nil, result, ErrCompile
	case err != nil:
		return nil, result, err
	}
	return program, result, nil
}

func (e *dockerCLIExecutor) Run(ctx context.Context, req RunRequest) (RunResult, error) {
	t, err := toolchainFor(req.Language)
	if err != nil {
		return RunResult{}, err
	}
	main := archiveFile{name: t.source, content: []byte(req.SourceCode)}
	if t.compile != "" {
		main = archiveFile{name: t.program, content: req.Program, executable: true}
	}
	payload, err := buildArchive(main, archiveFile{name: "input.txt", content: []byte(req.Input)})
	if err != nil {
		return RunResult{}, fmt.Errorf("build payload archive: %w", err)
	}
	return e.sandbox(ctx, t.image, t.run, payload, req.MemoryLimitMB, maxRunOutput)
}

// sandbox runs one shell command over the files of payload, extracted in
// /tmp, with nothing else in reach.
func (e *dockerCLIExecutor) sandbox(ctx context.Context, image, command string, payload []byte, memoryMB, maxOutput int) (result RunResult, runErr error) {
	nameBytes := make([]byte, 16)
	if _, err := rand.Read(nameBytes); err != nil {
		return RunResult{}, fmt.Errorf("generate sandbox name: %w", err)
	}
	name := fmt.Sprintf("ascend-run-%x", nameBytes)
	// Create never starts student code. Only an acknowledged creation may start,
	// avoiding a late daemon start after the request has already timed out.
	created := false
	defer func() {
		// Kill first: removal must not wait for a graceful shutdown of hostile code.
		killCtx, cancelKill := context.WithTimeout(context.Background(), 2*time.Second)
		kill := exec.CommandContext(killCtx, e.binary, "kill", "--signal", "KILL", name)
		kill.WaitDelay = time.Second
		_ = kill.Run() // Already-exited containers need no signal; removal is authoritative.
		cancelKill()
		// A stuck kill must not consume the deadline for removal.
		cleanupCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		cleanup := exec.CommandContext(cleanupCtx, e.binary, "rm", "-f", name)
		cleanup.WaitDelay = time.Second
		if err := cleanup.Run(); err != nil {
			runErr = errors.Join(runErr, fmt.Errorf("remove sandbox: %w", err), ErrRuntimeError)
			if created {
				const diagnostic = "\nSandbox cleanup failed; contact the mentor."
				result.Stderr = truncate(result.Stderr, maxRunOutput-len(diagnostic)) + diagnostic
			}
		}
	}()
	args := []string{
		"create", "--name", name,
		"-i",
		// Hardening: total network isolation plus least-privilege execution.
		// The submission runs as the unprivileged "nobody" user with every
		// capability dropped, no privilege escalation and a bounded process
		// count, so scripts cannot reach the network, escalate, or fork-bomb.
		"--network", "none",
		"--user", "65534:65534",
		"--cap-drop", "ALL",
		"--security-opt", "no-new-privileges",
		"--pids-limit", "128",
		// Toolchains need a writable HOME as nobody; keep it in /tmp,
		// which is the only world-writable path in the container.
		"-e", "HOME=/tmp",
		"--memory", strconv.Itoa(memoryMB) + "m",
		"--cpus", "0.5",
		image,
		"sh", "-c", "tar -xf - -C /tmp && cd /tmp && " + command,
	}

	// Image/daemon diagnostics are bounded too, without canceling on pull progress.
	createOutput := &boundedOutput{limit: maxRunOutput}
	create := exec.CommandContext(ctx, e.binary, args...)
	create.Stdout = io.Discard
	create.Stderr = outputStream{output: createOutput, stderr: true}
	create.WaitDelay = time.Second
	if err := create.Run(); err != nil {
		result.Stderr = createOutput.stderr.String()
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return result, fmt.Errorf("create sandbox timed out: %w", ErrTimeLimitExceeded)
		}
		return result, fmt.Errorf("create sandbox: %w", errors.Join(ErrRuntimeError, err))
	}

	created = true
	runCtx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	output := &boundedOutput{limit: maxOutput, cancel: cancel}
	cmd := exec.CommandContext(runCtx, e.binary, "start", "--attach", "--interactive", name)
	cmd.Stdin = bytes.NewReader(payload)
	cmd.Stdout = outputStream{output: output}
	cmd.Stderr = outputStream{output: output, stderr: true}
	cmd.WaitDelay = time.Second
	err := cmd.Run()
	result.Stdout, result.Stderr = output.stdout.String(), output.stderr.String()
	if errors.Is(context.Cause(runCtx), ErrOutputLimitExceeded) {
		result.Stderr = "Output limit exceeded (64 KiB combined stdout/stderr)."
		return result, errors.Join(ErrRuntimeError, ErrOutputLimitExceeded)
	}
	if errors.Is(context.Cause(runCtx), context.DeadlineExceeded) {
		return result, fmt.Errorf("sandbox timed out: %w", ErrTimeLimitExceeded)
	}
	if err == nil {
		return result, nil
	}
	var exitErr *exec.ExitError
	if errors.As(err, &exitErr) {
		result.ExitCode = exitErr.ExitCode()
	}
	return result, fmt.Errorf("start sandbox: %w", errors.Join(ErrRuntimeError, err))
}

// Both CLI output pipes share one budget. Continue consuming excess bytes until
// cancellation takes effect so a full pipe cannot deadlock process shutdown.
type boundedOutput struct {
	mu             sync.Mutex
	stdout, stderr bytes.Buffer
	used, limit    int
	cancel         context.CancelCauseFunc
}
type outputStream struct {
	output *boundedOutput
	stderr bool
}

func (w outputStream) Write(p []byte) (int, error) {
	o := w.output
	o.mu.Lock()
	defer o.mu.Unlock()
	n := min(len(p), o.limit-o.used)
	if w.stderr {
		_, _ = o.stderr.Write(p[:n])
	} else {
		_, _ = o.stdout.Write(p[:n])
	}
	o.used += n
	if n < len(p) && o.cancel != nil {
		o.cancel(ErrOutputLimitExceeded)
	}
	return len(p), nil
}

// ownImage names a sandbox image built in this repository. Staging uses its
// own tag, so trying a new image there doesn't change production's.
func ownImage(name string) string {
	tag := os.Getenv("SANDBOX_TAG")
	if tag == "" {
		tag = "latest"
	}
	return "ascend-" + name + ":" + tag
}

// toolchain is how a language is judged. The commands run in /tmp, where the
// source (or the compiled program) and input.txt are.
type toolchain struct {
	image  string
	source string
	// compile turns source into program; empty when there's nothing to build.
	compile, program string
	run              string
}

func toolchainFor(language Language) (toolchain, error) {
	switch language {
	case LanguagePython:
		return toolchain{image: "python:3.11-alpine", source: "solution.py", run: "python solution.py < input.txt"}, nil
	case LanguageJavaScript:
		return toolchain{image: "node:20-alpine", source: "solution.js", run: "node solution.js < input.txt"}, nil
	case LanguageSQL:
		// -list -separator '|' makes sqlite3's output deterministic: one row
		// per line, columns pipe-separated — the same format test_case rows
		// are stored in, so the judge can string-compare stdout directly.
		// solution.sql is the schema + seed + student query already
		// concatenated by the worker (see buildSQLScript).
		return toolchain{image: ownImage("sqlite"), source: "solution.sql",
			run: "sqlite3 -list -separator '|' :memory: < solution.sql"}, nil
	case LanguageGo:
		// docker/go.Dockerfile: the official image compiles the standard
		// library again in every new container; ours has it ready.
		return toolchain{image: ownImage("go"), source: "solution.go",
			compile: "go build -o solution solution.go", program: "solution", run: "./solution < input.txt"}, nil
	case LanguageCSharp:
		// docker/csharp: the compiler and runtime without the rest of the SDK.
		return toolchain{image: ownImage("csharp"), source: "solution.cs",
			compile: "csharp-run build solution.cs", program: "solution.dll", run: "csharp-run exec solution.dll < input.txt"}, nil
	case LanguageCPP:
		return toolchain{image: ownImage("cpp"), source: "solution.cpp",
			compile: "g++ -O2 -std=c++17 -o solution solution.cpp", program: "solution", run: "./solution < input.txt"}, nil
	default:
		return toolchain{}, fmt.Errorf("unsupported language: %s", language)
	}
}

type archiveFile struct {
	name       string
	content    []byte
	executable bool
}

func buildArchive(files ...archiveFile) ([]byte, error) {
	var buf bytes.Buffer
	writer := tar.NewWriter(&buf)
	for _, f := range files {
		head := &tar.Header{Name: f.name, Mode: 0o644, Size: int64(len(f.content))}
		if f.executable {
			head.Mode = 0o755
		}
		if err := writer.WriteHeader(head); err != nil {
			return nil, fmt.Errorf("write tar header for %s: %w", f.name, err)
		}
		if _, err := writer.Write(f.content); err != nil {
			return nil, fmt.Errorf("write tar content for %s: %w", f.name, err)
		}
	}
	if err := writer.Close(); err != nil {
		return nil, fmt.Errorf("finalize tar archive: %w", err)
	}
	return buf.Bytes(), nil
}
