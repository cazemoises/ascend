package courses

import "testing"

func TestParseVideo(t *testing.T) {
	const drive, yt = "1ahaVV-HIw_lwKpOeAnKhiN91uzy", "dQw4w9WgXcQ"
	tests := []struct{ name, link, kind, ref string }{
		{"no video", "  ", "", ""},
		{"drive share link", "https://drive.google.com/file/d/" + drive + "/view?usp=sharing", VideoDrive, drive},
		{"drive open link", "https://drive.google.com/open?id=" + drive, VideoDrive, drive},
		{"youtube", "https://www.youtube.com/watch?v=" + yt + "&t=10s", VideoYouTube, yt},
		{"youtube short link", "https://youtu.be/" + yt + "?si=x", VideoYouTube, yt},
		{"youtube embed", "https://www.youtube.com/embed/" + yt, VideoYouTube, yt},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			kind, ref, err := ParseVideo(tt.link)
			if err != nil || kind != tt.kind || ref != tt.ref {
				t.Fatalf("ParseVideo = %q, %q, %v; want %q, %q", kind, ref, err, tt.kind, tt.ref)
			}
		})
	}
	for _, link := range []string{
		"https://vimeo.com/123", "https://drive.google.com/drive/folders/" + drive, "https://evil.com/file/d/" + drive,
		"https://drive.google.com.evil.com/file/d/" + drive, "javascript:alert(1)", "https://youtu.be/curto", "texto",
	} {
		if kind, ref, err := ParseVideo(link); err == nil {
			t.Errorf("ParseVideo(%q) = %q, %q; want an error", link, kind, ref)
		}
	}
}
