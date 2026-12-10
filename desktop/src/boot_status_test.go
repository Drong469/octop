package main

import (
	"testing"
	"time"
)

func TestWaitWebviewReadyReturnsImmediatelyWhenSignaled(t *testing.T) {
	api := &App{webviewReady: make(chan struct{})}
	api.markWebviewReady()
	// Idempotent second call should not panic.
	api.markWebviewReady()

	start := time.Now()
	if !api.waitWebviewReady(500 * time.Millisecond) {
		t.Fatal("expected waitWebviewReady to return true when signaled")
	}
	if elapsed := time.Since(start); elapsed > 100*time.Millisecond {
		t.Fatalf("waitWebviewReady took %v after ready signal", elapsed)
	}
}

func TestWaitWebviewReadyTimesOutWhenUnsignaled(t *testing.T) {
	api := &App{webviewReady: make(chan struct{})}
	if api.waitWebviewReady(20 * time.Millisecond) {
		t.Fatal("expected waitWebviewReady to time out when unsignaled")
	}
}

func TestBootStatusTracksSlowNormalAndErrorStages(t *testing.T) {
	api := &App{webviewReady: make(chan struct{})}

	api.setStatus(desktopText(LocaleZH, copyStatusFirstExtract))
	got := api.GetBootStatus()
	if !got.Slow || got.IsError || got.Message != desktopText(LocaleZH, copyStatusFirstExtract) ||
		got.Hint != desktopText(LocaleZH, copyHintSlow) {
		t.Fatalf("unexpected extract boot status: %+v", got)
	}
	// GetBootStatus must also mark the main webview ready.
	if !api.waitWebviewReady(100 * time.Millisecond) {
		t.Fatal("GetBootStatus should signal webviewReady")
	}

	// Formatted backup message (%s) must also be detected as a slow stage.
	api.setStatus(desktopText(LocaleZH, copyStatusBackupDatabase, "0.12.1001"))
	got = api.GetBootStatus()
	if !got.Slow || got.IsError || got.Hint != desktopText(LocaleZH, copyHintSlow) {
		t.Fatalf("unexpected backup boot status: %+v", got)
	}

	api.setStatus(desktopText(LocaleZH, copyStatusStartingService))
	got = api.GetBootStatus()
	if got.Slow || got.IsError || got.Hint != desktopText(LocaleZH, copyHintNormal) {
		t.Fatalf("normal startup stage should clear Slow and IsError: %+v", got)
	}

	// Non-fatal fallback notice keeps IsError=false even though message mentions failure.
	api.setStatus(desktopText(LocaleZH, copyStatusUpdateFailedKeep))
	got = api.GetBootStatus()
	if got.IsError || got.Slow || got.Hint != desktopText(LocaleZH, copyHintNormal) {
		t.Fatalf("non-fatal update keep status should not set IsError: %+v", got)
	}

	api.setErrorStatus(desktopText(LocaleZH, copyErrorNoFreePort, 8088, 8187))
	got = api.GetBootStatus()
	if got.Slow || !got.IsError || got.Hint != "" ||
		got.Message != desktopText(LocaleZH, copyErrorNoFreePort, 8088, 8187) {
		t.Fatalf("unexpected error boot status: %+v", got)
	}
}
