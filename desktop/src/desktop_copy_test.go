package main

import "testing"

func TestDesktopTextLooksUpLocaleWithEnglishDefault(t *testing.T) {
	if got := desktopText(LocaleZH, copyStatusReady); got != "元控智能已就绪" {
		t.Fatalf("zh: %s", got)
	}
	if got := desktopText(LocaleEN, copyStatusReady); got != "MetaControl AI is ready" {
		t.Fatalf("en: %s", got)
	}
	if got := desktopText(Locale(""), copyStatusReady); got != "MetaControl AI is ready" {
		t.Fatalf("unknown locale should fall back to English: %s", got)
	}
	if got := desktopText(LocaleZH, "missing.key"); got != "missing.key" {
		t.Fatalf("unknown key: %s", got)
	}
}

func TestDesktopTextFormatsArgs(t *testing.T) {
	got := desktopText(LocaleEN, copyStatusBackupDatabase, "0.9.32")
	if got != "Desktop update 0.9.32 found. Backing up the database…" {
		t.Fatalf("format: %s", got)
	}
}

func TestDesktopTextIncludesSplashHints(t *testing.T) {
	if got := desktopText(LocaleZH, copyHintNormal); got == copyHintNormal || got == "" {
		t.Fatalf("missing zh normal hint: %s", got)
	}
	if got := desktopText(LocaleEN, copyHintNormal); got == copyHintNormal || got == "" {
		t.Fatalf("missing en normal hint: %s", got)
	}
	if got := desktopText(LocaleZH, copyHintSlow); got == copyHintSlow || got == "" {
		t.Fatalf("missing zh slow hint: %s", got)
	}
	if got := desktopText(LocaleEN, copyHintSlow); got == copyHintSlow || got == "" {
		t.Fatalf("missing en slow hint: %s", got)
	}
}
