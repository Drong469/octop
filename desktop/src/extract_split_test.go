package main

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

// Benchmark/manual check for the two-phase extraction. Skipped unless a real
// portable zip and a scratch destination are provided:
//
//	OCTOP_EXTRACT_BENCH_ZIP=...zip OCTOP_EXTRACT_BENCH_DEST=... \
//	  go test -run TestExtractGreenSplit -v .
func TestExtractGreenSplit(t *testing.T) {
	zipPath := os.Getenv("OCTOP_EXTRACT_BENCH_ZIP")
	dest := os.Getenv("OCTOP_EXTRACT_BENCH_DEST")
	if zipPath == "" || dest == "" {
		t.Skip("set OCTOP_EXTRACT_BENCH_ZIP and OCTOP_EXTRACT_BENCH_DEST to run")
	}

	started := time.Now()
	if err := extractGreenSplit(zipPath, dest); err != nil {
		t.Fatalf("extractGreenSplit: %v", err)
	}
	t.Logf("split extraction finished in %s", time.Since(started).Round(time.Millisecond))

	for _, rel := range []string{
		filepath.Join("launch.py"),
		filepath.Join("runtime", "python.exe"),
		filepath.Join("packages", "octop", "__init__.py"),
		filepath.Join("packages", "octop", "dashboard", "index.html"),
	} {
		if _, err := os.Stat(filepath.Join(dest, rel)); err != nil {
			t.Fatalf("missing %s: %v", rel, err)
		}
	}
}
