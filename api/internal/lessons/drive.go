package lessons

import (
	"bytes"
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	driveReadonlyScope = "https://www.googleapis.com/auth/drive.readonly"
	driveAPIBase       = "https://www.googleapis.com/drive/v3"
	jwtBearerGrant     = "urn:ietf:params:oauth:grant-type:jwt-bearer"
)

// ErrNotFound is returned when Drive answers 404 for a file.
var ErrNotFound = errors.New("drive: file not found")

// serviceAccount is the subset of a Google service-account JSON key we use.
type serviceAccount struct {
	ClientEmail string `json:"client_email"`
	PrivateKey  string `json:"private_key"`
	TokenURI    string `json:"token_uri"`
}

// DriveClient is a minimal, stdlib-only read-only Google Drive v3 client
// authenticated as a service account (OAuth2 JWT bearer flow). It only does
// what the lessons feature needs: list a folder, download media with Range,
// and export a Google Doc as HTML.
type DriveClient struct {
	http    *http.Client
	apiBase string
	email   string
	key     *rsa.PrivateKey
	tokURI  string

	mu       sync.Mutex
	token    string
	tokenExp time.Time
	now      func() time.Time
}

// DecodeCredentials accepts the service-account key either as raw JSON or
// base64-encoded JSON (handy when an env var can't hold newlines).
func DecodeCredentials(v string) ([]byte, error) {
	v = strings.TrimSpace(v)
	if strings.HasPrefix(v, "{") {
		return []byte(v), nil
	}
	b, err := base64.StdEncoding.DecodeString(v)
	if err != nil {
		return nil, fmt.Errorf("decode base64 credentials: %w", err)
	}
	return b, nil
}

// NewDriveClient builds a client from a service-account JSON key. A nil
// httpClient uses a client with a generous timeout for metadata calls;
// media downloads are bounded by the request context instead.
func NewDriveClient(credentialsJSON []byte, httpClient *http.Client) (*DriveClient, error) {
	var sa serviceAccount
	if err := json.Unmarshal(credentialsJSON, &sa); err != nil {
		return nil, fmt.Errorf("parse service account json: %w", err)
	}
	if sa.ClientEmail == "" || sa.PrivateKey == "" {
		return nil, errors.New("service account json missing client_email or private_key")
	}
	if sa.TokenURI == "" {
		sa.TokenURI = "https://oauth2.googleapis.com/token"
	}
	key, err := parseRSAKey(sa.PrivateKey)
	if err != nil {
		return nil, err
	}
	if httpClient == nil {
		httpClient = &http.Client{}
	}
	return &DriveClient{
		http:    httpClient,
		apiBase: driveAPIBase,
		email:   sa.ClientEmail,
		key:     key,
		tokURI:  sa.TokenURI,
		now:     time.Now,
	}, nil
}

func parseRSAKey(pemKey string) (*rsa.PrivateKey, error) {
	block, _ := pem.Decode([]byte(pemKey))
	if block == nil {
		return nil, errors.New("service account private_key is not PEM")
	}
	if k, err := x509.ParsePKCS8PrivateKey(block.Bytes); err == nil {
		rk, ok := k.(*rsa.PrivateKey)
		if !ok {
			return nil, errors.New("service account private_key is not RSA")
		}
		return rk, nil
	}
	rk, err := x509.ParsePKCS1PrivateKey(block.Bytes)
	if err != nil {
		return nil, fmt.Errorf("parse service account private_key: %w", err)
	}
	return rk, nil
}

func (c *DriveClient) accessToken(ctx context.Context) (string, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	now := c.now()
	if c.token != "" && now.Before(c.tokenExp) {
		return c.token, nil
	}

	assertion, err := c.signJWT(now)
	if err != nil {
		return "", err
	}
	form := url.Values{"grant_type": {jwtBearerGrant}, "assertion": {assertion}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.tokURI, strings.NewReader(form.Encode()))
	if err != nil {
		return "", fmt.Errorf("build token request: %w", err)
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := c.http.Do(req)
	if err != nil {
		return "", fmt.Errorf("token request: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return "", fmt.Errorf("token request: status %d: %s", resp.StatusCode, body)
	}
	var tok struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&tok); err != nil {
		return "", fmt.Errorf("decode token response: %w", err)
	}
	if tok.AccessToken == "" {
		return "", errors.New("token response without access_token")
	}
	c.token = tok.AccessToken
	// Refresh a minute early so an in-flight request never carries an
	// expired token.
	c.tokenExp = now.Add(time.Duration(tok.ExpiresIn)*time.Second - time.Minute)
	return c.token, nil
}

func (c *DriveClient) signJWT(now time.Time) (string, error) {
	enc := base64.RawURLEncoding
	header := enc.EncodeToString([]byte(`{"alg":"RS256","typ":"JWT"}`))
	claims, err := json.Marshal(map[string]any{
		"iss":   c.email,
		"scope": driveReadonlyScope,
		"aud":   c.tokURI,
		"iat":   now.Unix(),
		"exp":   now.Add(time.Hour).Unix(),
	})
	if err != nil {
		return "", fmt.Errorf("marshal jwt claims: %w", err)
	}
	unsigned := header + "." + enc.EncodeToString(claims)
	sum := sha256.Sum256([]byte(unsigned))
	sig, err := rsa.SignPKCS1v15(rand.Reader, c.key, crypto.SHA256, sum[:])
	if err != nil {
		return "", fmt.Errorf("sign jwt: %w", err)
	}
	return unsigned + "." + enc.EncodeToString(sig), nil
}

func (c *DriveClient) get(ctx context.Context, path string, q url.Values, header http.Header) (*http.Response, error) {
	tok, err := c.accessToken(ctx)
	if err != nil {
		return nil, err
	}
	u := c.apiBase + path
	if len(q) > 0 {
		u += "?" + q.Encode()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return nil, fmt.Errorf("build drive request: %w", err)
	}
	for k, v := range header {
		req.Header[k] = v
	}
	req.Header.Set("Authorization", "Bearer "+tok)
	resp, err := c.http.Do(req)
	if err != nil {
		return nil, fmt.Errorf("drive request: %w", err)
	}
	if resp.StatusCode == http.StatusNotFound {
		resp.Body.Close()
		return nil, ErrNotFound
	}
	// 416 is a legitimate answer to a bad Range; let the caller relay it.
	if resp.StatusCode >= 400 && resp.StatusCode != http.StatusRequestedRangeNotSatisfiable {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		resp.Body.Close()
		return nil, fmt.Errorf("drive %s: status %d: %s", path, resp.StatusCode, bytes.TrimSpace(body))
	}
	return resp, nil
}

// ListFolder returns every non-trashed file directly inside folderID.
func (c *DriveClient) ListFolder(ctx context.Context, folderID string) ([]File, error) {
	if strings.ContainsAny(folderID, `'\`) {
		return nil, errors.New("invalid folder id")
	}
	q := url.Values{
		"q":                         {fmt.Sprintf("'%s' in parents and trashed = false", folderID)},
		"fields":                    {"nextPageToken,files(id,name,mimeType,size,createdTime)"},
		"pageSize":                  {"1000"},
		"supportsAllDrives":         {"true"},
		"includeItemsFromAllDrives": {"true"},
	}
	var out []File
	for {
		resp, err := c.get(ctx, "/files", q, nil)
		if err != nil {
			return nil, err
		}
		var page struct {
			NextPageToken string `json:"nextPageToken"`
			Files         []struct {
				ID          string    `json:"id"`
				Name        string    `json:"name"`
				MimeType    string    `json:"mimeType"`
				Size        string    `json:"size"`
				CreatedTime time.Time `json:"createdTime"`
			} `json:"files"`
		}
		err = json.NewDecoder(resp.Body).Decode(&page)
		resp.Body.Close()
		if err != nil {
			return nil, fmt.Errorf("decode file list: %w", err)
		}
		for _, f := range page.Files {
			size, _ := strconv.ParseInt(f.Size, 10, 64)
			out = append(out, File{ID: f.ID, Name: f.Name, MimeType: f.MimeType, Size: size, CreatedTime: f.CreatedTime})
		}
		if page.NextPageToken == "" {
			return out, nil
		}
		q.Set("pageToken", page.NextPageToken)
	}
}

// OpenMedia downloads a file's bytes, forwarding rangeHeader (may be empty)
// so the browser's video player can seek. The caller must close Body.
func (c *DriveClient) OpenMedia(ctx context.Context, id string, rangeHeader string) (*Media, error) {
	h := http.Header{}
	if rangeHeader != "" {
		h.Set("Range", rangeHeader)
	}
	q := url.Values{"alt": {"media"}, "supportsAllDrives": {"true"}}
	resp, err := c.get(ctx, "/files/"+url.PathEscape(id), q, h)
	if err != nil {
		return nil, err
	}
	return &Media{StatusCode: resp.StatusCode, Header: resp.Header, Body: resp.Body}, nil
}

// ExportHTML exports a Google Doc (e.g. Gemini meeting notes) as HTML.
func (c *DriveClient) ExportHTML(ctx context.Context, id string) (io.ReadCloser, error) {
	return c.export(ctx, id, "text/html")
}

// ExportText exports a Google Doc as plain text.
func (c *DriveClient) ExportText(ctx context.Context, id string) (io.ReadCloser, error) {
	return c.export(ctx, id, "text/plain")
}

func (c *DriveClient) export(ctx context.Context, id, mime string) (io.ReadCloser, error) {
	q := url.Values{"mimeType": {mime}}
	resp, err := c.get(ctx, "/files/"+url.PathEscape(id)+"/export", q, nil)
	if err != nil {
		return nil, err
	}
	return resp.Body, nil
}
