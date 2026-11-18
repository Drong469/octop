package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"os"
	"path/filepath"
)

const (
	homeDirName          = ".metactl"
	legacyHomeDirName    = ".octop"
	migratingSuffix      = ".migrating"
	dbName               = "metactl.db"
	legacyDBName         = "octop.db"
	runtimeDirName       = "portable"
	legacyBrowserDirName = ".octop-browser"
	browserDirName       = "browser"
)

// renamePath is a variable so tests can simulate a rename that Windows refuses
// (sharing violation) without having to hold real handles on the directory.
var renamePath = os.Rename

// migrateHome moves a pre-rename data root (~/.octop) to ~/.metactl.
//
// Every destructive step runs inside ~/.metactl.migrating and only the final
// rename publishes ~/.metactl, so "the new root exists" is a trustworthy
// completion marker for later launches.
func migrateHome(locale Locale, status func(string)) error {
	if os.Getenv("OCTOP_HOME") != "" {
		return nil
	}
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return nil
	}
	newRoot := filepath.Join(home, homeDirName)
	staging := newRoot + migratingSuffix
	oldRoot := filepath.Join(home, legacyHomeDirName)

	if _, err := os.Stat(newRoot); err == nil {
		_ = os.RemoveAll(staging)
		migrateBrowserDir(home, newRoot)
		return nil
	}
	// An interrupted launch can leave staging behind with the old root already
	// consumed. Landing it is the only way back to the user's data.
	if _, err := os.Stat(staging); err == nil {
		if !looksLikeDataRoot(oldRoot) {
			return resumeMigration(home, staging, newRoot, oldRoot)
		}
		if err := os.RemoveAll(staging); err != nil {
			return fmt.Errorf("clean up %s: %w", staging, err)
		}
	}
	if !looksLikeDataRoot(oldRoot) {
		migrateBrowserDir(home, newRoot)
		return nil
	}
	if status != nil {
		status(desktopText(locale, copyStatusMigrating))
	}

	moved := renamePath(oldRoot, staging) == nil
	if !moved {
		if err := copyTree(oldRoot, staging, runtimeDirName); err != nil {
			_ = os.RemoveAll(staging)
			return fmt.Errorf("copy %s to %s: %w", oldRoot, staging, err)
		}
		// The copy path cannot remove the old root: say so instead of leaving the
		// user with two data directories and no explanation.
		log.Printf("migration copied %s to %s; the old directory was kept", oldRoot, newRoot)
		if status != nil {
			status(desktopText(locale, copyStatusMigratedKeepOld))
		}
	}

	configBackup, configChanged, err := migrateDatabaseFiles(staging, oldRoot, newRoot)
	if err != nil {
		return abortMigration(oldRoot, staging, moved, configBackup, configChanged, err)
	}
	if err := renamePath(staging, newRoot); err != nil {
		return abortMigration(oldRoot, staging, moved, configBackup, configChanged,
			fmt.Errorf("activate %s: %w", newRoot, err))
	}
	migrateBrowserDir(home, newRoot)
	return nil
}

// resumeMigration finishes an interrupted launch that already moved the old root
// into staging and died before publishing it. Without this the data would sit in
// a directory nothing points at, and the next launch would start empty.
func resumeMigration(home, staging, newRoot, oldRoot string) error {
	if _, _, err := migrateDatabaseFiles(staging, oldRoot, newRoot); err != nil {
		return fmt.Errorf("resume %s: %w", staging, err)
	}
	if err := renamePath(staging, newRoot); err != nil {
		return fmt.Errorf("activate %s: %w", newRoot, err)
	}
	migrateBrowserDir(home, newRoot)
	return nil
}

// migrateBrowserDir retires ~/.octop-browser. Best effort: a failure leaves the
// legacy directory in place for the next launch instead of blocking startup.
func migrateBrowserDir(home, root string) {
	legacy := filepath.Join(home, legacyBrowserDirName)
	info, err := os.Stat(legacy)
	if err != nil || !info.IsDir() {
		return
	}
	if !browserDirHasFiles(legacy) {
		_ = os.RemoveAll(legacy)
		return
	}
	target := filepath.Join(root, browserDirName)
	if err := copyTree(legacy, target); err != nil {
		return
	}
	_ = os.RemoveAll(legacy)
}

func browserDirHasFiles(dir string) bool {
	found := false
	_ = filepath.WalkDir(dir, func(path string, entry os.DirEntry, err error) error {
		if err != nil || path == dir {
			return nil
		}
		if entry.IsDir() {
			return nil
		}
		found = true
		return fs.SkipAll
	})
	return found
}

// looksLikeDataRoot reports whether dir carries a data-root marker. Anything
// else (an unrelated ~/.octop-looking folder) is left alone.
func looksLikeDataRoot(dir string) bool {
	info, err := os.Stat(dir)
	if err != nil || !info.IsDir() {
		return false
	}
	for _, name := range []string{legacyDBName, dbName, "config.json"} {
		if _, err := os.Stat(filepath.Join(dir, name)); err == nil {
			return true
		}
	}
	return false
}

// mapSQLitePath rewrites the stored database file name. Returns the original
// config bytes and whether they changed, so a rollback can restore them.
func mapSQLitePath(root, oldRoot, newRoot string) ([]byte, bool, error) {
	path := filepath.Join(root, "config.json")
	data, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, false, nil
		}
		return nil, false, fmt.Errorf("read %s: %w", path, err)
	}

	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.UseNumber()
	var doc map[string]any
	if err := decoder.Decode(&doc); err != nil {
		// A corrupt config is not ours to repair; the backend reports it later.
		return nil, false, nil
	}
	database, ok := doc["database"].(map[string]any)
	if !ok {
		return nil, false, nil
	}
	raw, ok := database["sqlite_path"].(string)
	if !ok || raw == "" {
		return nil, false, nil
	}
	directory, base := filepath.Split(raw)
	if base != legacyDBName {
		return nil, false, nil
	}
	// An absolute path that pointed into the old root has to follow the move,
	// otherwise the backend would recreate ~/.octop for an empty database.
	if directory != "" && filepath.Clean(directory) == filepath.Clean(oldRoot) {
		directory = newRoot + string(os.PathSeparator)
	}

	database["sqlite_path"] = directory + dbName
	out, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return nil, false, fmt.Errorf("encode %s: %w", path, err)
	}
	out = append(out, '\n')
	if err := os.WriteFile(path, out, 0o600); err != nil {
		return nil, false, fmt.Errorf("write %s: %w", path, err)
	}
	return data, true, nil
}

// migrateDatabaseFiles renames octop.db and its sidecars, then points
// config.json at the new file name.
func migrateDatabaseFiles(root, oldRoot, newRoot string) ([]byte, bool, error) {
	for _, suffix := range []string{"", "-wal", "-shm"} {
		oldPath := filepath.Join(root, legacyDBName+suffix)
		newPath := filepath.Join(root, dbName+suffix)
		if _, err := os.Stat(oldPath); err != nil {
			continue
		}
		if err := os.Rename(oldPath, newPath); err != nil {
			return nil, false, fmt.Errorf("rename %s: %w", oldPath, err)
		}
	}
	return mapSQLitePath(root, oldRoot, newRoot)
}

func restoreDatabaseFiles(root string) {
	for _, suffix := range []string{"", "-wal", "-shm"} {
		newPath := filepath.Join(root, dbName+suffix)
		oldPath := filepath.Join(root, legacyDBName+suffix)
		if _, err := os.Stat(newPath); err != nil {
			continue
		}
		_ = os.Rename(newPath, oldPath)
	}
}

func abortMigration(
	oldRoot, staging string,
	moved bool,
	configBackup []byte,
	configChanged bool,
	cause error,
) error {
	restoreDatabaseFiles(staging)
	if configChanged && configBackup != nil {
		_ = os.WriteFile(filepath.Join(staging, "config.json"), configBackup, 0o600)
	}
	if !moved {
		_ = os.RemoveAll(staging)
		return cause
	}
	if err := renamePath(staging, oldRoot); err != nil {
		return fmt.Errorf(
			"%w; rollback failed, data may be split between %s and %s", cause, oldRoot, staging)
	}
	return cause
}


