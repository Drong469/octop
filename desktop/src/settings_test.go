package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLoadSettingsMigratesLegacyPreventSleepMac(t *testing.T) {
	temp := t.TempDir()
	t.Setenv("OCTOP_HOME", temp)
	if err := os.WriteFile(
		filepath.Join(temp, "desktop-settings.json"),
		[]byte(`{"preventSleepMac":true}`),
		0o644,
	); err != nil {
		t.Fatal(err)
	}

	if !loadSettings().PreventSleep {
		t.Fatal("legacy preventSleepMac should migrate to preventSleep")
	}
}

// The product default for minimise-to-tray flipped to "off". Settings files
// from older builds stored an explicit "true", so the default alone is not
// enough — the loader must reset it once.
func TestLoadSettingsTurnsOffLegacyMinimizeToTray(t *testing.T) {
	temp := t.TempDir()
	t.Setenv("OCTOP_HOME", temp)
	if err := os.WriteFile(
		filepath.Join(temp, "desktop-settings.json"),
		[]byte(`{"minimizeToTray":true}`),
		0o644,
	); err != nil {
		t.Fatal(err)
	}

	s := loadSettings()
	if s.MinimizeToTray {
		t.Fatal("legacy settings must be migrated to minimise-to-tray = false")
	}
	if s.SchemaVersion != settingsSchemaVersion {
		t.Fatalf("schema version = %d, want %d", s.SchemaVersion, settingsSchemaVersion)
	}
}

func TestLoadSettingsKeepsExplicitChoiceAfterMigration(t *testing.T) {
	temp := t.TempDir()
	t.Setenv("OCTOP_HOME", temp)
	// A v2 file means the user already saw the new default and turned it on.
	if err := os.WriteFile(
		filepath.Join(temp, "desktop-settings.json"),
		[]byte(`{"schemaVersion":2,"minimizeToTray":true}`),
		0o644,
	); err != nil {
		t.Fatal(err)
	}

	if !loadSettings().MinimizeToTray {
		t.Fatal("explicit user choice must survive the migration")
	}
}

func TestDefaultSettingsKeepWindowInTaskbar(t *testing.T) {
	if defaultSettings().MinimizeToTray {
		t.Fatal("minimise-to-tray must default to off")
	}
}
