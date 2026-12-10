package main

import (
	"archive/zip"
	"bytes"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
)

func launchReady(root string) bool {
	if _, err := os.Stat(filepath.Join(root, "launch.py")); err != nil {
		return false
	}
	info, err := os.Stat(pythonExe(root))
	if err != nil || !info.Mode().IsRegular() || info.Size() < 1024 {
		return false
	}
	return runtime.GOOS == "windows" || info.Mode().Perm()&0o111 != 0
}

func pythonExe(root string) string {
	if runtime.GOOS == "windows" {
		return filepath.Join(root, "runtime", "python.exe")
	}
	return filepath.Join(root, "runtime", "bin", "python3")
}

func ensurePortable(locale Locale, status func(string)) error {
	root := portableDir()
	forceReplace := false
	var bundled portableMeta
	if launchReady(root) {
		currentVersion := portableVersion(root)
		currentBuildID := portableBuildID(root)
		var err error
		bundled, err = bundledPortableMeta()
		if err != nil || bundled.version == "" {
			status(desktopText(locale, copyStatusUsingRuntime))
			return nil
		}
		// A version-only comparison cannot distinguish a rebuilt package from
		// the one already on disk. build_id is the second key: a legacy runtime
		// has no build_id, so the first package that ships one replaces it.
		forceReplace = bundled.buildID != "" && bundled.buildID != currentBuildID
		if currentVersion != "" && isDateBuildVersion(currentVersion) {
			if !isDateBuildVersion(bundled.version) {
				return fmt.Errorf("refusing to replace date-build runtime %s with legacy package %s", currentVersion, bundled.version)
			}
			if compareVersions(bundled.version, currentVersion) < 0 {
				return fmt.Errorf("refusing to downgrade portable runtime from %s to %s", currentVersion, bundled.version)
			}
			if currentBuildID != "" && bundled.buildID == "" {
				return fmt.Errorf("refusing package without build_id over %s", currentVersion)
			}
		}
		if forceReplace && currentBuildID != "" && currentVersion != "" &&
			compareVersions(bundled.version, currentVersion) < 0 {
			return fmt.Errorf("refusing to downgrade portable runtime from %s to %s", currentVersion, bundled.version)
		}
		if !forceReplace && currentVersion != "" &&
			compareVersions(bundled.version, currentVersion) <= 0 {
			status(desktopText(locale, copyStatusUsingRuntime))
			return nil
		}
		status(desktopText(locale, copyStatusBackupDatabase, bundled.version))
		if _, err := backupSQLiteBeforeUpgrade(root, currentVersion, bundled.version); err != nil {
			return fmt.Errorf("%s: %w", desktopText(locale, copyErrorBackupFailed), err)
		}
		status(desktopText(locale, copyStatusUpdatingRuntime))
	} else {
		status(desktopText(locale, copyStatusFirstExtract))
	}
	if err := replacePortable(root); err != nil {
		if launchReady(root) {
			// Never report success when a forced replacement failed: the app
			// would keep running the old runtime and the upgrade would be fake.
			if forceReplace {
				return fmt.Errorf("%s: %w", desktopText(locale, copyErrorUpgradeFailed), err)
			}
			status(desktopText(locale, copyStatusUpdateFailedKeep))
			return nil
		}
		return err
	}
	if runtime.GOOS == "darwin" {
		_ = exec.Command("xattr", "-dr", "com.apple.quarantine", root).Run()
	}
	if !launchReady(root) {
		return fmt.Errorf("portable extract missing launch.py or python under %s", root)
	}
	if forceReplace {
		if got := portableBuildID(root); got != bundled.buildID {
			return fmt.Errorf("portable runtime build mismatch: got %q, want %q", got, bundled.buildID)
		}
	}
	return nil
}

func replacePortable(root string) error {
	// Fresh install: unpack straight into place. Windows refuses to rename a
	// directory while scanners/indexers still hold handles on the ~40k files we
	// just wrote ("Access is denied"), so the ".new + rename" dance only pays
	// off when there is an existing tree to swap out.
	if _, err := os.Stat(root); err != nil {
		if err := extractPortable(root); err != nil {
			_ = os.RemoveAll(root)
			return err
		}
		if !launchReady(root) {
			return fmt.Errorf("portable extract missing launch.py or python under %s", root)
		}
		return nil
	}

	next := root + ".new"
	previous := root + ".previous"
	_ = os.RemoveAll(next)
	if err := extractPortable(next); err != nil {
		_ = os.RemoveAll(next)
		return err
	}
	if !launchReady(next) {
		_ = os.RemoveAll(next)
		return fmt.Errorf("portable extract missing launch.py or python under %s", next)
	}

	_ = os.RemoveAll(previous)
	if err := os.Rename(root, previous); err != nil {
		_ = os.RemoveAll(next)
		return err
	}
	if err := os.Rename(next, root); err != nil {
		// A freshly extracted 40k-file tree races realtime scanners
		// (Defender, indexing, third-party AV): the rename can hit a sharing
		// violation that outlives a short backoff. Retry for a minute, then
		// fall back to a plain copy — copy only needs read access and always
		// works, at the cost of writing the tree twice.
		var retryErr error
		deadline := time.Now().Add(time.Minute)
		for delay := 750 * time.Millisecond; time.Now().Before(deadline); delay *= 2 {
			time.Sleep(delay)
			if retryErr = os.Rename(next, root); retryErr == nil {
				break
			}
			if delay > 15*time.Second {
				delay = 15 * time.Second
			}
		}
		if retryErr != nil {
			retryErr = copyTree(next, root)
		}
		if retryErr != nil {
			_ = os.Rename(previous, root)
			return retryErr
		}
		_ = os.RemoveAll(next)
	}
	_ = os.RemoveAll(previous)
	return nil
}

// copyTree duplicates src into dst tree-wise. Used when the portable tree
// cannot be renamed because the freshly written files are still held open.
// Top-level entries named in skip are ignored (the data-root migration leaves
// the bundled runtime behind on purpose).
func copyTree(src, dst string, skip ...string) error {
	skipTop := make(map[string]bool, len(skip))
	for _, name := range skip {
		skipTop[name] = true
	}
	return filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		if skipTop[rel] {
			if info.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		target := filepath.Join(dst, rel)
		if info.IsDir() {
			return os.MkdirAll(target, info.Mode().Perm())
		}
		if info.Mode()&os.ModeSymlink != 0 {
			link, err := os.Readlink(path)
			if err != nil {
				return err
			}
			return os.Symlink(link, target)
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		in, err := os.Open(path)
		if err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, info.Mode().Perm())
		if err != nil {
			in.Close()
			return err
		}
		_, copyErr := io.Copy(out, in)
		in.Close()
		if closeErr := out.Close(); copyErr == nil {
			copyErr = closeErr
		}
		return copyErr
	})
}

type portableMeta struct {
	version string
	buildID string
}

func portableMetaFromText(text string) portableMeta {
	return portableMeta{
		version: versionFromText(text),
		buildID: buildIDFromText(text),
	}
}

func portableVersion(root string) string {
	data, err := os.ReadFile(filepath.Join(root, "VERSION.txt"))
	if err == nil {
		if meta := portableMetaFromText(string(data)); meta.version != "" {
			// The date-build scheme is the artifact identity: a green tree may
			// still hold an older dist-info after an in-app upgrade, and its
			// version is numerically larger than 0.MM.DDNN. Legacy versions
			// keep the old max(metadata, VERSION.txt) behavior.
			if isDateBuildVersion(meta.version) {
				return meta.version
			}
			if installed := installedPackageVersion(root); installed != "" &&
				compareVersions(installed, meta.version) > 0 {
				return installed
			}
			return meta.version
		}
	}
	return installedPackageVersion(root)
}

func isDateBuildVersion(value string) bool {
	parts := strings.Split(value, ".")
	if len(parts) != 3 || parts[0] != "0" || len(parts[1]) != 2 || len(parts[2]) != 4 {
		return false
	}
	for _, part := range parts[1:] {
		for _, ch := range part {
			if ch < '0' || ch > '9' {
				return false
			}
		}
	}
	return true
}

func portableBuildID(root string) string {
	data, err := os.ReadFile(filepath.Join(root, "VERSION.txt"))
	if err != nil {
		return ""
	}
	return buildIDFromText(string(data))
}

func installedPackageVersion(root string) string {
	matches, _ := filepath.Glob(filepath.Join(root, "packages", "octop-*.dist-info", "METADATA"))
	version := ""
	for _, metadata := range matches {
		data, err := os.ReadFile(metadata)
		if err != nil {
			continue
		}
		value := metadataVersion(string(data))
		if value == "" {
			continue
		}
		if version == "" || compareVersions(value, version) > 0 {
			version = value
		}
	}
	return version
}

func bundledPortableMeta() (portableMeta, error) {
	if os.Getenv("OCTOP_DESKTOP_PORTABLE_ZIP") == "" {
		if text := strings.TrimSpace(embeddedPortableMetaText); text != "" {
			if meta := portableMetaFromText(text); meta.version != "" {
				return meta, nil
			}
		}
		if len(embeddedPortable) > 0 {
			reader, err := zip.NewReader(bytes.NewReader(embeddedPortable), int64(len(embeddedPortable)))
			if err != nil {
				return portableMeta{}, err
			}
			return metaFromZip(reader.File)
		}
	}
	zipPath, err := bundledPortableZip()
	if err != nil {
		return portableMeta{}, err
	}
	reader, err := zip.OpenReader(zipPath)
	if err != nil {
		return portableMeta{}, err
	}
	defer reader.Close()
	return metaFromZip(reader.File)
}

func bundledPortableVersion() (string, error) {
	meta, err := bundledPortableMeta()
	return meta.version, err
}

func versionFromZip(files []*zip.File) (string, error) {
	meta, err := metaFromZip(files)
	return meta.version, err
}

func metaFromZip(files []*zip.File) (portableMeta, error) {
	text, err := zipEntryText(files, func(name string) bool {
		return filepath.Base(filepath.FromSlash(name)) == "VERSION.txt"
	})
	if err != nil {
		return portableMeta{}, err
	}
	meta := portableMetaFromText(text)
	if meta.version != "" {
		return meta, nil
	}
	version, err := zipEntryVersion(files, func(name string) bool {
		rel := filepath.ToSlash(name)
		return strings.Contains(rel, "/octop-") && strings.HasSuffix(rel, ".dist-info/METADATA")
	}, metadataVersion)
	if err != nil {
		return portableMeta{}, err
	}
	meta.version = version
	return meta, nil
}

func zipEntryText(files []*zip.File, match func(string) bool) (string, error) {
	for _, file := range files {
		if !match(file.Name) {
			continue
		}
		reader, err := file.Open()
		if err != nil {
			return "", err
		}
		data, readErr := io.ReadAll(reader)
		closeErr := reader.Close()
		if readErr != nil {
			return "", readErr
		}
		if closeErr != nil {
			return "", closeErr
		}
		return string(data), nil
	}
	return "", nil
}

func zipEntryVersion(files []*zip.File, match func(string) bool, parse func(string) string) (string, error) {
	version := ""
	for _, file := range files {
		if !match(file.Name) {
			continue
		}
		reader, err := file.Open()
		if err != nil {
			return "", err
		}
		data, readErr := io.ReadAll(reader)
		closeErr := reader.Close()
		if readErr != nil {
			return "", readErr
		}
		if closeErr != nil {
			return "", closeErr
		}
		value := parse(string(data))
		if value == "" {
			continue
		}
		if version == "" || compareVersions(value, version) > 0 {
			version = value
		}
	}
	return version, nil
}

func versionFromText(text string) string {
	for _, line := range strings.Split(text, "\n") {
		if value, ok := strings.CutPrefix(strings.TrimSpace(line), "octop_version="); ok {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func buildIDFromText(text string) string {
	for _, line := range strings.Split(text, "\n") {
		if value, ok := strings.CutPrefix(strings.TrimSpace(line), "build_id="); ok {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func metadataVersion(text string) string {
	for _, line := range strings.Split(text, "\n") {
		value, ok := strings.CutPrefix(strings.TrimSpace(line), "Version:")
		if ok {
			return strings.TrimSpace(value)
		}
	}
	return ""
}

func extractPortable(root string) error {
	zipPath, cleanup, err := portableZipOnDisk()
	if err != nil {
		return err
	}
	defer cleanup()
	// tar.exe (Windows bsdtar, Microsoft-signed) first: measured 23-26s for the
	// whole tree versus 82s with the split extractor, because realtime AV charges
	// a signed system binary far less per written file. Falls back to the split
	// path on anything unexpected (older Windows without tar, corrupt archive).
	if err := extractGreenWithTar(zipPath, root); err != nil {
		if splitErr := extractGreenSplit(zipPath, root); splitErr != nil {
			// Never block an install on an interpreter quirk: redo with the Go path.
			return unzipGreen(zipPath, root)
		}
	}
	return nil
}

var executablePath = os.Executable

func bundledPortableZip() (string, error) {
	if override := os.Getenv("OCTOP_DESKTOP_PORTABLE_ZIP"); override != "" {
		if _, err := os.Stat(override); err != nil {
			return "", fmt.Errorf("bundled portable package: %w", err)
		}
		return override, nil
	}
	exe, err := executablePath()
	if err != nil {
		return "", err
	}
	dir := filepath.Dir(exe)
	plat := greenPlat()
	legacy := fmt.Sprintf("Octop-%s.zip", plat)
	searchDirs := []string{
		dir,
		filepath.Join(dir, "..", "Resources"),
	}
	for _, search := range searchDirs {
		search = filepath.Clean(search)
		legacyPath := filepath.Join(search, legacy)
		if _, err := os.Stat(legacyPath); err == nil {
			return legacyPath, nil
		}
		matches, _ := filepath.Glob(filepath.Join(search, "Octop-portable-"+plat+"-*.zip"))
		if len(matches) > 0 {
			sort.Strings(matches)
			return matches[len(matches)-1], nil
		}
	}
	return "", fmt.Errorf("bundled portable package %s not found beside application", legacy)
}

func unzipGreen(zipPath, dest string) error {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return err
	}
	defer r.Close()
	return unzipGreenFiles(r.File, dest)
}

func unzipGreenFiles(files []*zip.File, dest string) error {
	_ = os.RemoveAll(dest)
	if err := os.MkdirAll(dest, 0o755); err != nil {
		return err
	}
	// Zip root is Octop-<plat>/… — strip that prefix.
	for _, f := range files {
		parts := strings.SplitN(f.Name, "/", 2)
		if len(parts) < 2 || parts[1] == "" {
			continue
		}
		if err := writeZipEntry(f, dest, parts[1]); err != nil {
			return err
		}
	}
	return nil
}

// writeZipEntry materialises one archive entry under dest. rel is the path
// with the zip's root directory already stripped.
func writeZipEntry(f *zip.File, dest, rel string) error {
	target := filepath.Join(dest, filepath.FromSlash(rel))
	if !strings.HasPrefix(target, filepath.Clean(dest)+string(os.PathSeparator)) && target != filepath.Clean(dest) {
		return fmt.Errorf("illegal zip path %s", f.Name)
	}
	if f.FileInfo().IsDir() {
		return os.MkdirAll(target, 0o755)
	}
	if f.Mode()&os.ModeSymlink != 0 {
		rc, err := f.Open()
		if err != nil {
			return err
		}
		linkTarget, err := io.ReadAll(rc)
		rc.Close()
		if err != nil {
			return err
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		return os.Symlink(string(linkTarget), target)
	}
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		return err
	}
	rc, err := f.Open()
	if err != nil {
		return err
	}
	out, err := os.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, f.Mode())
	if err != nil {
		rc.Close()
		return err
	}
	_, err = io.Copy(out, rc)
	out.Close()
	rc.Close()
	return err
}

func waitHealth(locale Locale, base string, timeout time.Duration) error {
	deadline := time.Now().Add(timeout)
	url := strings.TrimRight(base, "/") + "/api/health"
	var lastErr error
	var lastStatus int
	for time.Now().Before(deadline) {
		resp, err := http.Get(url)
		if err == nil {
			lastStatus = resp.StatusCode
			lastErr = nil
			resp.Body.Close()
			if resp.StatusCode >= 200 && resp.StatusCode < 500 {
				return nil
			}
		} else {
			lastErr = err
			lastStatus = 0
		}
		time.Sleep(400 * time.Millisecond)
	}
	return formatHealthWaitError(locale, base, timeout, lastErr, lastStatus)
}

func formatWaitDuration(locale Locale, d time.Duration) string {
	sec := int(d.Round(time.Second) / time.Second)
	if sec < 1 {
		sec = 1
	}
	minutes := sec%60 == 0
	n := sec
	if minutes {
		n = sec / 60
	}
	switch {
	case minutes && n == 1:
		return desktopText(locale, copyWait1Minute)
	case minutes:
		return desktopText(locale, copyWaitNMinutes, n)
	case n == 1:
		return desktopText(locale, copyWait1Second)
	default:
		return desktopText(locale, copyWaitNSeconds, n)
	}
}

func formatHealthWaitError(locale Locale, base string, timeout time.Duration, lastErr error, lastStatus int) error {
	addr := strings.TrimRight(base, "/")
	wait := formatWaitDuration(locale, timeout)
	switch {
	case lastStatus >= 500:
		return fmt.Errorf("%s", desktopText(locale, copyHealthNotReady5xx, wait, addr))
	case lastErr != nil:
		return fmt.Errorf("%s", desktopText(locale, copyHealthNotReadyConnect, wait, addr))
	default:
		return fmt.Errorf("%s", desktopText(locale, copyHealthNotReady, wait, addr))
	}
}
