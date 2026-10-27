//go:build windows

package main

import (
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// systemTar returns the bsdtar shipped with Windows 10 1803+ / Windows 11.
//
// Why tar instead of 7z or our own extractor: realtime AV charges per written
// file, and the unit price depends on how much it trusts the writer. Measured on
// the same 29k-file package with protection running:
//
//	our Go + python extractor   82s
//	7z.exe 21.06 (long-known)   35s
//	7za.exe 24.09 (fresh binary) 112s   <- newly seen unsigned binary
//	Windows tar.exe (signed)    23-26s
//
// So the win comes from using a Microsoft-signed writer, not from the archive
// format. tar.exe needs no redistribution and no extra licensing.
func systemTar() string {
	root := os.Getenv("SystemRoot")
	if root == "" {
		root = `C:\Windows`
	}
	path := filepath.Join(root, "System32", "tar.exe")
	if info, err := os.Stat(path); err == nil && !info.IsDir() {
		return path
	}
	return ""
}

// extractGreenWithTar unpacks the green package into dest, stripping the single
// top-level directory so dest looks exactly like the split extractor's output.
func extractGreenWithTar(zipPath, dest string) error {
	tarPath := systemTar()
	if tarPath == "" {
		return fmt.Errorf("tar.exe not available")
	}
	if err := os.RemoveAll(dest); err != nil {
		return err
	}
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return err
	}

	cmd := exec.Command(tarPath, "-xf", zipPath, "-C", dest, "--strip-components=1")
	cmd.SysProcAttr = hiddenProcAttr()
	if out, err := cmd.CombinedOutput(); err != nil {
		// Leave nothing half-written for the fallback to trip over.
		_ = os.RemoveAll(dest)
		return fmt.Errorf("tar extraction failed: %w: %s", err, strings.TrimSpace(string(out)))
	}

	// tar exits 0 even when it silently skipped entries on some Windows builds;
	// treat a missing entry point as failure so the caller falls back.
	if _, err := os.Stat(filepath.Join(dest, "launch.py")); err != nil {
		_ = os.RemoveAll(dest)
		return fmt.Errorf("tar extraction incomplete: %w", err)
	}
	return nil
}
