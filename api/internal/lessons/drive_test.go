package lessons

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
)

type driveFixture struct {
	t          *testing.T
	key        *rsa.PrivateKey
	srv        *httptest.Server
	tokenCalls atomic.Int32
	lastRange  atomic.Value
}

func newDriveFixture(t *testing.T) (*driveFixture, *DriveClient) {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	f := &driveFixture{t: t, key: key}

	mux := http.NewServeMux()
	mux.HandleFunc("/token", f.token)
	mux.HandleFunc("/drive/v3/files", f.list)
	mux.HandleFunc("/drive/v3/files/", f.file)
	f.srv = httptest.NewServer(mux)
	t.Cleanup(f.srv.Close)

	der, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatal(err)
	}
	creds, err := json.Marshal(map[string]string{
		"type":         "service_account",
		"client_email": "ascend-drive@ascend-aulas.iam.gserviceaccount.com",
		"private_key":  string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: der})),
		"token_uri":    f.srv.URL + "/token",
	})
	if err != nil {
		t.Fatal(err)
	}
	c, err := NewDriveClient(creds, f.srv.Client())
	if err != nil {
		t.Fatal(err)
	}
	c.apiBase = f.srv.URL + "/drive/v3"
	return f, c
}

func (f *driveFixture) token(w http.ResponseWriter, r *http.Request) {
	f.tokenCalls.Add(1)
	if err := r.ParseForm(); err != nil {
		http.Error(w, err.Error(), 400)
		return
	}
	if r.Form.Get("grant_type") != "urn:ietf:params:oauth:grant-type:jwt-bearer" {
		http.Error(w, "bad grant", 400)
		return
	}
	parts := strings.Split(r.Form.Get("assertion"), ".")
	if len(parts) != 3 {
		http.Error(w, "bad jwt", 400)
		return
	}
	sig, _ := base64.RawURLEncoding.DecodeString(parts[2])
	sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if err := rsa.VerifyPKCS1v15(&f.key.PublicKey, crypto.SHA256, sum[:], sig); err != nil {
		http.Error(w, "bad signature", 401)
		return
	}
	payload, _ := base64.RawURLEncoding.DecodeString(parts[1])
	var claims map[string]any
	_ = json.Unmarshal(payload, &claims)
	if claims["scope"] != driveReadonlyScope || claims["iss"] != "ascend-drive@ascend-aulas.iam.gserviceaccount.com" {
		http.Error(w, "bad claims", 401)
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]any{"access_token": "tok", "expires_in": 3600, "token_type": "Bearer"})
}

func (f *driveFixture) authorized(w http.ResponseWriter, r *http.Request) bool {
	if r.Header.Get("Authorization") != "Bearer tok" {
		http.Error(w, "unauthorized", 401)
		return false
	}
	return true
}

func (f *driveFixture) list(w http.ResponseWriter, r *http.Request) {
	if !f.authorized(w, r) {
		return
	}
	if got := r.URL.Query().Get("q"); got != "'folder-1' in parents and trashed = false" {
		http.Error(w, "bad q: "+got, 400)
		return
	}
	if r.URL.Query().Get("pageToken") == "" {
		_, _ = io.WriteString(w, `{"nextPageToken":"p2","files":[{"id":"v1","name":"Aula (x)","mimeType":"video/mp4","size":"1234","createdTime":"2026-12-15T23:30:00Z"}]}`)
		return
	}
	_, _ = io.WriteString(w, `{"files":[{"id":"n1","name":"Aula - Anotações do Gemini","mimeType":"application/vnd.google-apps.document","createdTime":"2026-12-15T23:31:00Z"}]}`)
}

func (f *driveFixture) file(w http.ResponseWriter, r *http.Request) {
	if !f.authorized(w, r) {
		return
	}
	switch {
	case r.URL.Path == "/drive/v3/files/v1" && r.URL.Query().Get("alt") == "media":
		f.lastRange.Store(r.Header.Get("Range"))
		w.Header().Set("Content-Type", "video/mp4")
		w.Header().Set("Content-Range", "bytes 0-3/1234")
		w.Header().Set("Content-Length", "4")
		w.WriteHeader(http.StatusPartialContent)
		_, _ = io.WriteString(w, "abcd")
	case r.URL.Path == "/drive/v3/files/n1/export" && r.URL.Query().Get("mimeType") == "text/html":
		_, _ = io.WriteString(w, "<html><body>ata</body></html>")
	default:
		http.NotFound(w, r)
	}
}

func TestDriveClient_ListFolderPaginatesAndReusesToken(t *testing.T) {
	f, c := newDriveFixture(t)
	ctx := context.Background()

	files, err := c.ListFolder(ctx, "folder-1")
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 2 || files[0].ID != "v1" || files[0].Size != 1234 || files[1].ID != "n1" {
		t.Fatalf("files = %+v", files)
	}
	if _, err := c.ListFolder(ctx, "folder-1"); err != nil {
		t.Fatal(err)
	}
	if n := f.tokenCalls.Load(); n != 1 {
		t.Errorf("token requested %d times, want 1 (cached)", n)
	}
}

func TestDriveClient_OpenMediaForwardsRange(t *testing.T) {
	f, c := newDriveFixture(t)

	m, err := c.OpenMedia(context.Background(), "v1", "bytes=0-3")
	if err != nil {
		t.Fatal(err)
	}
	defer m.Body.Close()
	body, _ := io.ReadAll(m.Body)

	if got := f.lastRange.Load(); got != "bytes=0-3" {
		t.Errorf("forwarded Range = %v", got)
	}
	if m.StatusCode != http.StatusPartialContent || string(body) != "abcd" {
		t.Errorf("status=%d body=%q", m.StatusCode, body)
	}
	if m.Header.Get("Content-Range") != "bytes 0-3/1234" {
		t.Errorf("Content-Range = %q", m.Header.Get("Content-Range"))
	}
}

func TestDriveClient_ExportHTML(t *testing.T) {
	_, c := newDriveFixture(t)
	rc, err := c.ExportHTML(context.Background(), "n1")
	if err != nil {
		t.Fatal(err)
	}
	defer rc.Close()
	body, _ := io.ReadAll(rc)
	if !strings.Contains(string(body), "ata") {
		t.Errorf("body = %q", body)
	}
}

func TestDriveClient_ErrorsOnMissingFile(t *testing.T) {
	_, c := newDriveFixture(t)
	if _, err := c.OpenMedia(context.Background(), "nope", ""); err == nil {
		t.Fatal("want error for 404")
	}
}

func TestParseCredentials_AcceptsBase64(t *testing.T) {
	raw := `{"client_email":"a@b","private_key":"k","token_uri":"https://oauth2.googleapis.com/token"}`
	for _, in := range []string{raw, base64.StdEncoding.EncodeToString([]byte(raw))} {
		got, err := DecodeCredentials(in)
		if err != nil {
			t.Fatalf("DecodeCredentials: %v", err)
		}
		if string(got) != raw {
			t.Errorf("got %q", got)
		}
	}
}
