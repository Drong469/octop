package main

import (
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
)

type Locale string

const (
	LocaleZH Locale = "zh"
	LocaleEN Locale = "en"
)

// settingsSchemaVersion bumps when a default changes in a way that must also
// apply to settings files written by older builds. v2: minimise-to-tray is off
// by default (it used to be on).
const settingsSchemaVersion = 2

// desktopSingleInstanceID identifies the desktop shell for the single-instance
// lock. Keep it stable: changing it lets an old build run alongside a new one.
const desktopSingleInstanceID = "com.yuankong.octop.desktop"

// Settings is persisted at ~/.metactl/desktop-settings.json
type Settings struct {
	SchemaVersion  int    `json:"schemaVersion,omitempty"`
	Locale         Locale `json:"locale"`
	Autostart      bool   `json:"autostart"`
	MinimizeToTray bool   `json:"minimizeToTray"`
	PreventSleep   bool   `json:"preventSleep"`
	Port           int    `json:"port,omitempty"`
}

func defaultSettings() Settings {
	return Settings{
		SchemaVersion: settingsSchemaVersion,
		// Product default: Chinese first-run experience (P1). Users can still
		// switch to English in the settings window; the choice persists.
		Locale: LocaleZH,
		// Product default: keep the window in the taskbar when minimised. Hiding
		// to the tray surprised users who had not opted in, so it is now off
		// unless the user turns it on explicitly.
		Autostart:      false,
		MinimizeToTray: false,
		PreventSleep:   false,
		Port:           8088,
	}
}

func octopHome() string {
	if v := os.Getenv("OCTOP_HOME"); v != "" {
		return v
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ".metactl"
	}
	return filepath.Join(home, ".metactl")
}

func portableDir() string {
	return filepath.Join(octopHome(), "portable")
}

// desktopSecretPath is the file the desktop shell regenerates each launch and
// the backend re-reads on every /api/auth/desktop-token request.
func desktopSecretPath() string {
	return filepath.Join(octopHome(), "desktop-secret")
}

// desktopUserName returns the account name used as the desktop identity
// (already sanitized by the backend before user creation). Windows sets
// USERNAME; POSIX login sessions normally set USER or LOGNAME instead.
func desktopUserName() string {
	for _, key := range []string{"USERNAME", "USER", "LOGNAME"} {
		if name := strings.TrimSpace(os.Getenv(key)); name != "" {
			return name
		}
	}
	return ""
}

// ensureDesktopSecret regenerates the desktop auto-login secret and returns the
// file path. ok is false when desktop mode is unavailable (no Windows user or
// the file cannot be written), in which case the backend stays in server mode.
func ensureDesktopSecret() (string, bool) {
	if desktopUserName() == "" {
		return "", false
	}
	buf := make([]byte, 32)
	if _, err := rand.Read(buf); err != nil {
		return "", false
	}
	path := desktopSecretPath()
	if err := os.WriteFile(path, []byte(hex.EncodeToString(buf)), 0o600); err != nil {
		return "", false
	}
	return path, true
}

func settingsPath() string {
	return filepath.Join(octopHome(), "desktop-settings.json")
}

type settingsStore struct {
	mu  sync.Mutex
	cur Settings
}

func loadSettings() Settings {
	s := defaultSettings()
	data, err := os.ReadFile(settingsPath())
	if err != nil {
		return s
	}
	_ = json.Unmarshal(data, &s)
	var legacy struct {
		PreventSleepMac bool `json:"preventSleepMac"`
		// Read from the file itself: the struct already carries the current
		// default version, so checking s.SchemaVersion would always look fresh.
		SchemaVersion int `json:"schemaVersion"`
	}
	_ = json.Unmarshal(data, &legacy)
	if !s.PreventSleep {
		s.PreventSleep = legacy.PreventSleepMac
	}
	if s.Port == 0 {
		s.Port = 8088
	}
	if s.Locale != LocaleZH {
		s.Locale = LocaleEN
	}
	// One-time migration: files written before v2 carry an explicit "true" for
	// minimise-to-tray (it used to be the default), so changing the default
	// alone would leave existing installs unchanged. Force it off once; the
	// user's later choice is persisted together with the new schema version.
	if legacy.SchemaVersion < settingsSchemaVersion {
		s.MinimizeToTray = false
		s.SchemaVersion = settingsSchemaVersion
	}
	return s
}

func (st *settingsStore) get() Settings {
	st.mu.Lock()
	defer st.mu.Unlock()
	return st.cur
}

func (st *settingsStore) save(next Settings) error {
	st.mu.Lock()
	defer st.mu.Unlock()
	if next.Port == 0 {
		next.Port = 8088
	}
	// Always stamp the current schema so a UI save cannot resurrect the old
	// default on the next load.
	next.SchemaVersion = settingsSchemaVersion
	if err := os.MkdirAll(octopHome(), 0o755); err != nil {
		return err
	}
	data, err := json.MarshalIndent(next, "", "  ")
	if err != nil {
		return err
	}
	if err := os.WriteFile(settingsPath(), data, 0o644); err != nil {
		return err
	}
	st.cur = next
	return nil
}

func greenPlat() string {
	osName := runtime.GOOS
	arch := runtime.GOARCH
	switch osName {
	case "darwin":
		osName = "darwin"
	case "windows":
		osName = "windows"
	default:
		osName = "linux"
	}
	switch arch {
	case "arm64":
		arch = "arm64"
	default:
		arch = "amd64"
	}
	return osName + "-" + arch
}
