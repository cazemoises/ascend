package worker

import "testing"

func TestToolchainFor(t *testing.T) {
	for _, tt := range []struct {
		language Language
		image    string
		source   string
		compiled bool
	}{
		{LanguagePython, "python:3.11-alpine", "solution.py", false},
		{LanguageJavaScript, "node:20-alpine", "solution.js", false},
		{LanguageSQL, "ascend-sqlite:latest", "solution.sql", false},
		{LanguageGo, "ascend-go:latest", "solution.go", true},
		{LanguageCSharp, "ascend-csharp:latest", "solution.cs", true},
		{LanguageCPP, "ascend-cpp:latest", "solution.cpp", true},
	} {
		got, err := toolchainFor(tt.language)
		if err != nil {
			t.Fatalf("%s: %v", tt.language, err)
		}
		if got.image != tt.image || got.source != tt.source || (got.compile != "") != tt.compiled || (got.program != "") != tt.compiled || got.run == "" {
			t.Errorf("%s: %+v", tt.language, got)
		}
	}
	if _, err := toolchainFor("java"); err == nil {
		t.Error("java: want an error")
	}
	t.Setenv("SANDBOX_TAG", "hom")
	if got, _ := toolchainFor(LanguageGo); got.image != "ascend-go:hom" {
		t.Errorf("with SANDBOX_TAG: %s", got.image)
	}
}
