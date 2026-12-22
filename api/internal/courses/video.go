// Package courses holds the recorded courses: their lessons and exercises,
// the classes that give access to them, and the requests for access. The
// rules are in openspec/changes/cursos-e-turmas.
package courses

import (
	"errors"
	"net/url"
	"regexp"
	"strings"
)

// Where a lesson's video lives.
const (
	VideoDrive   = "drive"
	VideoYouTube = "youtube"
)

// ErrUnknownVideo means the link isn't one Ascend knows how to play.
var ErrUnknownVideo = errors.New("use um link de arquivo do Google Drive ou de vídeo do YouTube")

var (
	driveFile = regexp.MustCompile(`^/(?:a/[^/]+/)?file/d/([\w-]{10,})`)
	driveID   = regexp.MustCompile(`^[\w-]{10,}$`)
	youtubeID = regexp.MustCompile(`^[\w-]{11}$`)
)

// ParseVideo reads the link a teacher pasted. An empty link means no video.
func ParseVideo(link string) (kind, ref string, err error) {
	link = strings.TrimSpace(link)
	if link == "" {
		return "", "", nil
	}
	u, err := url.Parse(link)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") {
		return "", "", ErrUnknownVideo
	}
	switch strings.TrimPrefix(strings.ToLower(u.Hostname()), "www.") {
	case "drive.google.com":
		if m := driveFile.FindStringSubmatch(u.Path); m != nil {
			return VideoDrive, m[1], nil
		}
		if id := u.Query().Get("id"); driveID.MatchString(id) {
			return VideoDrive, id, nil
		}
	case "youtu.be":
		if id := strings.Trim(u.Path, "/"); youtubeID.MatchString(id) {
			return VideoYouTube, id, nil
		}
	case "youtube.com", "m.youtube.com", "youtube-nocookie.com":
		id := u.Query().Get("v")
		for _, prefix := range []string{"/shorts/", "/embed/", "/live/"} {
			if rest, ok := strings.CutPrefix(u.Path, prefix); ok {
				id = strings.Trim(rest, "/")
			}
		}
		if youtubeID.MatchString(id) {
			return VideoYouTube, id, nil
		}
	}
	return "", "", ErrUnknownVideo
}

// VideoLink is the address the teacher sees when editing.
func VideoLink(kind, ref string) string {
	switch kind {
	case VideoDrive:
		return "https://drive.google.com/file/d/" + ref + "/view"
	case VideoYouTube:
		return "https://www.youtube.com/watch?v=" + ref
	}
	return ""
}
