package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func isolateHome(t *testing.T) string {
	t.Helper()
	home := t.TempDir()
	t.Setenv("HOME", home)
	t.Setenv("USERPROFILE", home)
	t.Setenv("OCTOP_HOME", "")
	return home
}

func seedLegacyRoot(t *testing.T, home string) string {
	t.Helper()
	legacy := filepath.Join(home, legacyHomeDirName)
	writeFile(t, filepath.Join(legacy, "agents", "main", "SOUL.md"), "soul")
	writeFile(t, filepath.Join(legacy, legacyDBName), "db")
	writeFile(t, filepath.Join(legacy, legacyDBName+"-wal"), "wal")
	writeFile(t, filepath.Join(legacy, "config.json"),
		`{"bind_host":"127.0.0.1","database":{"driver":"sqlite","sqlite_path":"octop.db"}}`)
	writeFile(t, filepath.Join(legacy, runtimeDirName, "runtime", "python.exe"), "py")
	return legacy
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
}

func readFile(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	return string(data)
}

func pathExists(path string) bool {
	_, err := os.Stat(path)
	return err == nil
}

func TestMigrateHomeRenamesLegacyRoot(t *testing.T) {
	home := isolateHome(t)
	legacy := seedLegacyRoot(t, home)
	var statuses []string

	if err := migrateHome(LocaleZH, func(s string) { statuses = append(statuses, s) }); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	root := filepath.Join(home, homeDirName)
	if got := readFile(t, filepath.Join(root, "agents", "main", "SOUL.md")); got != "soul" {
		t.Fatalf("workspace file = %q", got)
	}
	if !pathExists(filepath.Join(root, dbName)) {
		t.Fatal("database was not renamed")
	}
	if pathExists(filepath.Join(root, legacyDBName)) {
		t.Fatal("legacy database name survived the migration")
	}
	if pathExists(filepath.Join(root, legacyDBName+"-wal")) {
		t.Fatal("legacy wal file survived the migration")
	}
	if !pathExists(filepath.Join(root, dbName+"-wal")) {
		t.Fatal("wal sidecar was not renamed")
	}
	config := readFile(t, filepath.Join(root, "config.json"))
	if !strings.Contains(config, dbName) || strings.Contains(config, legacyDBName) {
		t.Fatalf("config.json not rewritten: %s", config)
	}
	if pathExists(legacy) {
		t.Fatal("legacy root still present after rename migration")
	}
	if pathExists(root + migratingSuffix) {
		t.Fatal("temporary directory left behind")
	}
	if len(statuses) == 0 {
		t.Fatal("expected a migration status message")
	}
}

func TestMigrateHomeCopiesWhenRenameFails(t *testing.T) {
	home := isolateHome(t)
	legacy := seedLegacyRoot(t, home)
	previous := renamePath
	renamePath = func(oldpath, newpath string) error {
		if oldpath == legacy {
			return errors.New("sharing violation")
		}
		return previous(oldpath, newpath)
	}
	t.Cleanup(func() { renamePath = previous })

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	root := filepath.Join(home, homeDirName)
	if got := readFile(t, filepath.Join(root, "agents", "main", "SOUL.md")); got != "soul" {
		t.Fatalf("workspace file = %q", got)
	}
	if !pathExists(filepath.Join(root, dbName)) {
		t.Fatal("database was not copied under the new name")
	}
	if pathExists(filepath.Join(root, runtimeDirName)) {
		t.Fatal("runtime directory must not be copied")
	}
	if !pathExists(filepath.Join(legacy, legacyDBName)) {
		t.Fatal("legacy root must be preserved when the copy path is used")
	}
	if pathExists(root + migratingSuffix) {
		t.Fatal("temporary directory left behind")
	}
}

func TestMigrateHomeSkipsWhenNewRootExists(t *testing.T) {
	home := isolateHome(t)
	legacy := seedLegacyRoot(t, home)
	root := filepath.Join(home, homeDirName)
	writeFile(t, filepath.Join(root, dbName), "current")

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	if got := readFile(t, filepath.Join(root, dbName)); got != "current" {
		t.Fatalf("new root was modified: %q", got)
	}
	if !pathExists(filepath.Join(legacy, legacyDBName)) {
		t.Fatal("legacy root was touched even though the new root exists")
	}
}

func TestMigrateHomeSkipsWhenOCTOPHOMEIsSet(t *testing.T) {
	home := isolateHome(t)
	legacy := seedLegacyRoot(t, home)
	t.Setenv("OCTOP_HOME", filepath.Join(home, "custom-home"))

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	if pathExists(filepath.Join(home, homeDirName)) {
		t.Fatal("migration ran despite an explicit OCTOP_HOME")
	}
	if !pathExists(filepath.Join(legacy, legacyDBName)) {
		t.Fatal("legacy root was touched despite an explicit OCTOP_HOME")
	}
}

func TestMigrateHomeDropsStaleTemporaryDir(t *testing.T) {
	home := isolateHome(t)
	seedLegacyRoot(t, home)
	stale := filepath.Join(home, homeDirName+migratingSuffix)
	writeFile(t, filepath.Join(stale, "leftover.txt"), "junk")

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	if pathExists(filepath.Join(home, homeDirName, "leftover.txt")) {
		t.Fatal("stale temporary content leaked into the new root")
	}
	if pathExists(stale) {
		t.Fatal("stale temporary directory was not cleaned up")
	}
	if !pathExists(filepath.Join(home, homeDirName, dbName)) {
		t.Fatal("migration did not run after cleaning the stale directory")
	}
}

func TestMigrateHomeResumesInterruptedStaging(t *testing.T) {
	home := isolateHome(t)
	staging := filepath.Join(home, ".metactl.migrating")
	// A previous launch moved the old root into staging and died before landing,
	// leaving no ~/.octop behind.
	writeFile(t, filepath.Join(staging, "agents", "main", "SOUL.md"), "soul")
	writeFile(t, filepath.Join(staging, "octop.db"), "db")
	writeFile(t, filepath.Join(staging, "config.json"),
		`{"database":{"driver":"sqlite","sqlite_path":"octop.db"}}`)

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	root := filepath.Join(home, homeDirName)
	if got := readFile(t, filepath.Join(root, "agents", "main", "SOUL.md")); got != "soul" {
		t.Fatalf("workspace content lost: %q", got)
	}
	if !pathExists(filepath.Join(root, dbName)) {
		t.Fatal("database was not renamed while resuming")
	}
	if pathExists(staging) {
		t.Fatal("staging directory survived the resume")
	}
}

func TestMigrateHomeRollsBackWhenLandingFails(t *testing.T) {
	home := isolateHome(t)
	legacy := seedLegacyRoot(t, home)
	root := filepath.Join(home, homeDirName)
	previous := renamePath
	renamePath = func(oldpath, newpath string) error {
		if newpath == root {
			return errors.New("access denied")
		}
		return previous(oldpath, newpath)
	}
	t.Cleanup(func() { renamePath = previous })

	if err := migrateHome(LocaleEN, func(string) {}); err == nil {
		t.Fatal("expected an error when the migration cannot land")
	}

	if pathExists(root) {
		t.Fatal("half-migrated root must not exist")
	}
	if pathExists(root + migratingSuffix) {
		t.Fatal("temporary directory left behind after rollback")
	}
	if !pathExists(filepath.Join(legacy, legacyDBName)) {
		t.Fatal("legacy database name was not restored on rollback")
	}
	if got := readFile(t, filepath.Join(legacy, "config.json")); strings.Contains(got, dbName) {
		t.Fatalf("config.json was not restored on rollback: %s", got)
	}
	if got := readFile(t, filepath.Join(legacy, "agents", "main", "SOUL.md")); got != "soul" {
		t.Fatalf("workspace content lost on rollback: %q", got)
	}
}

func TestMigrateHomeDropsEmptyBrowserDir(t *testing.T) {
	home := isolateHome(t)
	seedLegacyRoot(t, home)
	browser := filepath.Join(home, ".octop-browser")
	if err := os.MkdirAll(filepath.Join(browser, "record-replay", "recordings"), 0o755); err != nil {
		t.Fatal(err)
	}

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	if pathExists(browser) {
		t.Fatal("an empty legacy browser directory must be removed")
	}
	if pathExists(filepath.Join(home, ".metactl", "browser")) {
		t.Fatal("no browser data should appear when the legacy directory held none")
	}
}

func TestMigrateHomeMovesBrowserContent(t *testing.T) {
	home := isolateHome(t)
	seedLegacyRoot(t, home)
	browser := filepath.Join(home, ".octop-browser")
	writeFile(t, filepath.Join(browser, "record-replay", "recordings", "demo.webm"), "recording")

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	moved := filepath.Join(home, ".metactl", "browser", "record-replay", "recordings", "demo.webm")
	if got := readFile(t, moved); got != "recording" {
		t.Fatalf("recording content = %q", got)
	}
	if pathExists(browser) {
		t.Fatal("legacy browser directory must be gone once its content moved")
	}
}

func TestMigrateHomeRetiresBrowserDirWhenDataAlreadyMigrated(t *testing.T) {
	home := isolateHome(t)
	writeFile(t, filepath.Join(home, ".metactl", "metactl.db"), "current")
	writeFile(t, filepath.Join(home, ".octop-browser", "record-replay", "recordings", "old.webm"), "old")

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	moved := filepath.Join(home, ".metactl", "browser", "record-replay", "recordings", "old.webm")
	if got := readFile(t, moved); got != "old" {
		t.Fatalf("recording content = %q", got)
	}
	if pathExists(filepath.Join(home, ".octop-browser")) {
		t.Fatal("legacy browser directory survived even though the data root was already migrated")
	}
}

func TestMapSQLitePathKeepsOtherSettings(t *testing.T) {
	home := isolateHome(t)
	root := filepath.Join(home, legacyHomeDirName)
	writeFile(t, filepath.Join(root, "config.json"), `{
  "port": 8088,
  "access_token_ttl_seconds": 86400,
  "database": {"driver": "sqlite", "sqlite_path": "octop.db"},
  "capabilities": {"mobile": {"enabled": true}}
}`)

	if _, changed, err := mapSQLitePath(root, root, filepath.Join(home, homeDirName)); err != nil {
		t.Fatalf("mapSQLitePath: %v", err)
	} else if !changed {
		t.Fatal("expected the database path to be rewritten")
	}

	var doc map[string]any
	if err := json.Unmarshal([]byte(readFile(t, filepath.Join(root, "config.json"))), &doc); err != nil {
		t.Fatalf("config.json is no longer valid JSON: %v", err)
	}
	database := doc["database"].(map[string]any)
	if database["sqlite_path"] != dbName {
		t.Fatalf("sqlite_path = %v", database["sqlite_path"])
	}
	if doc["port"] != float64(8088) || doc["access_token_ttl_seconds"] != float64(86400) {
		t.Fatalf("numbers were mangled: %v %v", doc["port"], doc["access_token_ttl_seconds"])
	}
	mobile := doc["capabilities"].(map[string]any)["mobile"].(map[string]any)
	if mobile["enabled"] != true {
		t.Fatalf("nested settings were lost: %v", mobile)
	}
}

func TestMapSQLitePathFollowsAbsolutePath(t *testing.T) {
	home := isolateHome(t)
	oldRoot := filepath.Join(home, legacyHomeDirName)
	newRoot := filepath.Join(home, homeDirName)
	payload, err := json.Marshal(map[string]any{
		"database": map[string]any{
			"driver":      "sqlite",
			"sqlite_path": filepath.Join(oldRoot, legacyDBName),
		},
	})
	if err != nil {
		t.Fatal(err)
	}
	writeFile(t, filepath.Join(oldRoot, "config.json"), string(payload))

	if _, _, err := mapSQLitePath(oldRoot, oldRoot, newRoot); err != nil {
		t.Fatalf("mapSQLitePath: %v", err)
	}

	var doc map[string]any
	if err := json.Unmarshal([]byte(readFile(t, filepath.Join(oldRoot, "config.json"))), &doc); err != nil {
		t.Fatal(err)
	}
	got := doc["database"].(map[string]any)["sqlite_path"]
	if got != filepath.Join(newRoot, dbName) {
		t.Fatalf("sqlite_path = %v, want %v", got, filepath.Join(newRoot, dbName))
	}
}

func TestMapSQLitePathLeavesCustomNamesAlone(t *testing.T) {
	home := isolateHome(t)
	root := filepath.Join(home, legacyHomeDirName)
	original := `{"database": {"driver": "sqlite", "sqlite_path": "custom.db"}}`
	writeFile(t, filepath.Join(root, "config.json"), original)

	backup, changed, err := mapSQLitePath(root, root, filepath.Join(home, homeDirName))
	if err != nil {
		t.Fatalf("mapSQLitePath: %v", err)
	}
	if changed || backup != nil {
		t.Fatal("custom database file names must be left untouched")
	}
	if got := readFile(t, filepath.Join(root, "config.json")); got != original {
		t.Fatalf("config.json was rewritten: %q", got)
	}
}

func TestMigrateHomeIgnoresDirectoryWithoutMarker(t *testing.T) {
	home := isolateHome(t)
	legacy := filepath.Join(home, legacyHomeDirName)
	writeFile(t, filepath.Join(legacy, "notes.txt"), "keep")

	if err := migrateHome(LocaleEN, func(string) {}); err != nil {
		t.Fatalf("migrateHome: %v", err)
	}

	if pathExists(filepath.Join(home, homeDirName)) {
		t.Fatal("a marker-less directory must not be treated as a data root")
	}
	if got := readFile(t, filepath.Join(legacy, "notes.txt")); got != "keep" {
		t.Fatalf("unrelated directory was modified: %q", got)
	}
}
