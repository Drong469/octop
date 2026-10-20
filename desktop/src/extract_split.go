package main

import (
	"archive/zip"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
)

// Writing ~64k small files from this process costs ~4ms each on Windows
// (real-time scanning of an unsigned image), while the bundled interpreter
// does the same work at ~0.7ms. Extraction therefore splits: Go unpacks
// runtime/ (a few thousand files, needed to run python), python unpacks the
// bulk packages/ tree.
const extractPythonHelper = `
import os, shutil, sys, zipfile
zip_path, dest, prefix, only = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
buf = 1024 * 1024
with zipfile.ZipFile(zip_path) as zf:
    for info in zf.infolist():
        name = info.filename
        if not name.startswith(prefix + only):
            continue
        rel = name[len(prefix):]
        target = os.path.join(dest, *rel.split('/'))
        if info.is_dir():
            os.makedirs(target, exist_ok=True)
            continue
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with zf.open(info) as src, open(target, 'wb') as dst:
            shutil.copyfileobj(src, dst, buf)
`

// portableZipOnDisk returns a filesystem path to the green package. Embedded
// bytes are spilled to a temp file once so the interpreter can read the archive.
func portableZipOnDisk() (string, func(), error) {
	noCleanup := func() {}
	if len(embeddedPortable) > 0 && os.Getenv("OCTOP_DESKTOP_PORTABLE_ZIP") == "" {
		f, err := os.CreateTemp("", "octop-portable-*.zip")
		if err != nil {
			return "", noCleanup, err
		}
		path := f.Name()
		if _, err := f.Write(embeddedPortable); err != nil {
			f.Close()
			os.Remove(path)
			return "", noCleanup, err
		}
		if err := f.Close(); err != nil {
			os.Remove(path)
			return "", noCleanup, err
		}
		return path, func() { os.Remove(path) }, nil
	}
	zipPath, err := bundledPortableZip()
	if err != nil {
		return "", noCleanup, err
	}
	return zipPath, noCleanup, nil
}

// greenRootPrefix returns the single top-level directory ("Octop-<plat>/").
func greenRootPrefix(files []*zip.File) (string, bool) {
	for _, f := range files {
		if idx := strings.Index(f.Name, "/"); idx > 0 {
			return f.Name[:idx+1], true
		}
	}
	return "", false
}

func stripZipRoot(name, prefix string) (string, bool) {
	if !strings.HasPrefix(name, prefix) {
		return "", false
	}
	rel := name[len(prefix):]
	if rel == "" {
		return "", false
	}
	return rel, true
}

// extractGreenSplit unpacks the portable tree, delegating packages/ to the
// bundled interpreter.
func extractGreenSplit(zipPath, dest string) error {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return err
	}
	defer r.Close()

	prefix, ok := greenRootPrefix(r.File)
	if !ok {
		return fmt.Errorf("portable zip has no root directory")
	}
	if err := os.RemoveAll(dest); err != nil {
		return err
	}
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return err
	}

	for _, f := range r.File {
		rel, ok := stripZipRoot(f.Name, prefix)
		if !ok || strings.HasPrefix(rel, "packages/") {
			continue
		}
		if err := writeZipEntry(f, dest, rel); err != nil {
			return err
		}
	}

	python := filepath.Join(dest, "runtime", "python.exe")
	if runtime.GOOS != "windows" {
		python = filepath.Join(dest, "runtime", "bin", "python3")
	}
	if _, err := os.Stat(python); err != nil {
		return fmt.Errorf("portable runtime missing after unpack: %w", err)
	}

	cmd := exec.Command(python, "-c", extractPythonHelper, zipPath, dest, prefix, "packages/")
	cmd.Env = append(os.Environ(), "PYTHONNOUSERSITE=1", "PYTHONPATH=")
	cmd.SysProcAttr = hiddenProcAttr()
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("packages extraction failed: %w: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}
