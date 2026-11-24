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

// desktopUserName feeds the backend the desktop identity. Windows sets USERNAME;
// POSIX login sessions normally set USER or LOGNAME instead, so the lookup has to
// fall back rather than silently disabling desktop mode.
func TestDesktopUserNamePrefersWindowsThenFallsBack(t *testing.T) {
	cases := []struct {
		name                    string
		username, user, logname string
		want                    string
	}{
		{"windows account wins", "alice", "bob", "carol", "alice"},
		{"falls back to USER", "", "bob", "carol", "bob"},
		{"falls back to LOGNAME", "", "", "carol", "carol"},
		{"nothing set disables desktop mode", "", "", "", ""},
		{"trims surrounding whitespace", "  alice  ", "", "", "alice"},
		{"blank value counts as unset", "   ", "bob", "", "bob"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			t.Setenv("USERNAME", tc.username)
			t.Setenv("USER", tc.user)
			t.Setenv("LOGNAME", tc.logname)
			if got := desktopUserName(); got != tc.want {
				t.Fatalf("desktopUserName() = %q, want %q", got, tc.want)
			}
		})
	}
}
