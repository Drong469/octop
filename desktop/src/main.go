package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"os"
	"os/exec"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed assets/*
var assets embed.FS

const trayDoubleClick = 400 * time.Millisecond

// BootStatus is the latest desktop startup stage snapshot for the splash UI.
type BootStatus struct {
	Message string `json:"message"`
	Hint    string `json:"hint"`
	Slow    bool   `json:"slow"`
	IsError bool   `json:"isError"`
}

// App is the Wails service bound to the shell UI.
type App struct {
	app            *application.App
	window         *application.WebviewWindow
	settingsWindow *application.WebviewWindow
	store          *settingsStore
	sleep          *sleepGuard
	cmd            *exec.Cmd
	mu             sync.Mutex
	quitting       bool

	statusMu         sync.RWMutex
	bootStatus       BootStatus
	webviewReady     chan struct{}
	webviewReadyOnce sync.Once

	trayClickMu    sync.Mutex
	lastTrayClick  time.Time
	trayClickTimer *time.Timer
	drops          dropServer
	ownsListenPort bool
}

func (a *App) ServiceName() string { return "desktop" }

func (a *App) ServiceStartup(context.Context, application.ServiceOptions) error { return nil }

func (a *App) ServiceShutdown() error {
	a.sleep.stop()
	a.mu.Lock()
	cmd := a.cmd
	a.cmd = nil
	ownsPort := a.ownsListenPort
	a.ownsListenPort = false
	a.mu.Unlock()
	stopOctop(cmd)
	if ownsPort {
		clearDesktopPort()
	}
	return nil
}

func (a *App) GetSettings() Settings {
	return a.store.get()
}

func (a *App) GetSettingsStatus() (Settings, error) {
	s := a.store.get()
	if a.app == nil {
		return s, nil
	}
	status, err := a.app.Autostart.Status()
	if err != nil {
		return s, fmt.Errorf("read autostart status: %w", err)
	}
	if s.Autostart != status.Enabled {
		s.Autostart = status.Enabled
		if err := a.store.save(s); err != nil {
			return s, err
		}
	}
	return s, nil
}

func (a *App) SaveSettings(next Settings) (Settings, error) {
	cur, err := a.GetSettingsStatus()
	if err != nil {
		return cur, err
	}
	autostart, err := a.setAutostart(next.Autostart)
	if err != nil {
		return cur, err
	}
	if err := a.sleep.set(next.PreventSleep); err != nil {
		if _, rollbackErr := a.setAutostart(cur.Autostart); rollbackErr != nil {
			log.Printf("rollback autostart after sleep prevention failure: %v", rollbackErr)
		}
		return cur, err
	}
	next.Autostart = autostart
	if err := a.store.save(next); err != nil {
		return cur, err
	}
	saved := a.store.get()
	a.applyDashboardPrefs(saved)
	return saved, nil
}

func (a *App) ShowMain() {
	a.showWindow()
}

func (a *App) HideSettings() {
	if a.settingsWindow == nil {
		return
	}
	a.settingsWindow.Hide()
}

func (a *App) Quit() {
	a.requestQuit()
}

func (a *App) setAutostart(on bool) (bool, error) {
	if a.app == nil {
		return false, fmt.Errorf("autostart is unavailable before the application starts")
	}
	if on {
		if err := a.app.Autostart.Enable(); err != nil {
			return false, fmt.Errorf("enable autostart: %w", err)
		}
	} else if err := a.app.Autostart.Disable(); err != nil {
		return false, fmt.Errorf("disable autostart: %w", err)
	}
	status, err := a.app.Autostart.Status()
	if err != nil {
		return false, fmt.Errorf("read autostart status: %w", err)
	}
	if status.Enabled != on {
		return status.Enabled, fmt.Errorf("autostart state did not update")
	}
	return status.Enabled, nil
}

func (a *App) applyDashboardPrefs(s Settings) {
	if a.window == nil {
		return
	}
	js := fmt.Sprintf(
		`(function(){try{localStorage.setItem('octop:ui-locale',%s);}catch(e){}})();`,
		jsonString(string(s.Locale)),
	)
	a.window.ExecJS(js)
}

func jsonString(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}

func (a *App) markWebviewReady() {
	if a.webviewReady == nil {
		return
	}
	a.webviewReadyOnce.Do(func() {
		close(a.webviewReady)
	})
}

func (a *App) waitWebviewReady(timeout time.Duration) bool {
	if a.webviewReady == nil {
		if timeout > 0 {
			time.Sleep(timeout)
		}
		return false
	}
	select {
	case <-a.webviewReady:
		return true
	case <-time.After(timeout):
		return false
	}
}

// GetBootStatus returns the latest startup status and signals that the main
// splash WebView has completed JS initialization.
func (a *App) GetBootStatus() BootStatus {
	a.markWebviewReady()
	a.statusMu.RLock()
	defer a.statusMu.RUnlock()
	return a.bootStatus
}

var slowBootCopyKeys = []string{
	copyStatusFirstExtract,
	copyStatusBackupDatabase,
	copyStatusUpdatingRuntime,
	copyStatusInstallingUpdate,
	copyStatusMigrating,
}

func (a *App) bootLocale() Locale {
	if a.store != nil {
		return a.store.get().Locale
	}
	return LocaleZH
}

func matchesCopyTemplate(msg string, tmpl string) bool {
	if !strings.Contains(tmpl, "%s") {
		return msg == tmpl
	}
	before, after, ok := strings.Cut(tmpl, "%s")
	if !ok {
		return msg == tmpl
	}
	return len(msg) >= len(before)+len(after) &&
		strings.HasPrefix(msg, before) &&
		strings.HasSuffix(msg, after)
}

func isSlowBootMessage(msg string) bool {
	for _, key := range slowBootCopyKeys {
		for _, loc := range []Locale{LocaleZH, LocaleEN} {
			if matchesCopyTemplate(msg, lookupDesktopCopy(loc, key)) {
				return true
			}
		}
	}
	return false
}

func (a *App) publishBootStatus(st BootStatus) {
	a.statusMu.Lock()
	a.bootStatus = st
	a.statusMu.Unlock()
	if a.app == nil {
		return
	}
	a.app.Event.Emit("desktop:boot-status", st)
}

func (a *App) setStatus(msg string) {
	slow := isSlowBootMessage(msg)
	hintKey := copyHintNormal
	if slow {
		hintKey = copyHintSlow
	}
	a.publishBootStatus(BootStatus{
		Message: msg,
		Hint:    desktopText(a.bootLocale(), hintKey),
		Slow:    slow,
	})
}

func (a *App) setErrorStatus(msg string) {
	a.publishBootStatus(BootStatus{
		Message: msg,
		IsError: true,
	})
}

func (a *App) boot() {
	locale := LocaleEN
	if a.store != nil {
		locale = a.store.get().Locale
	}
	if url := os.Getenv("OCTOP_DESKTOP_URL"); url != "" {
		a.setStatus(desktopText(locale, copyStatusConnecting))
		if err := waitHealth(locale, url, 60*time.Second); err != nil {
			a.setErrorStatus(err.Error())
			return
		}
		a.showDashboard(url)
		return
	}
	a.setStatus(desktopText(locale, copyStatusCheckingRuntime))
	if err := migrateHome(locale, a.setStatus); err != nil {
		a.setErrorStatus(err.Error())
		return
	}
	if err := ensurePortable(locale, a.setStatus); err != nil {
		a.setErrorStatus(err.Error())
		return
	}
	root := portableDir()
	a.mu.Lock()
	stopOctop(a.cmd)
	a.cmd = nil
	a.mu.Unlock()
	host, preferred := resolveListen()
	if existing := findRunningDashboard(host, preferred); existing != "" {
		a.setStatus(desktopText(locale, copyStatusUsingExisting))
		if err := waitHealth(locale, existing, 30*time.Second); err != nil {
			a.setErrorStatus(err.Error())
			return
		}
		a.showDashboard(existing)
		return
	}
	port, err := chooseFreePort(host, preferred)
	if err != nil {
		var busy noFreePortError
		var bind cannotBindError
		switch {
		case errors.As(err, &busy):
			a.setErrorStatus(desktopText(locale, copyErrorNoFreePort, busy.From, busy.To))
		case errors.As(err, &bind):
			a.setErrorStatus(desktopText(locale, copyErrorCannotBind, bind.Host, bind.Port, bind.Err.Error()))
		default:
			a.setErrorStatus(err.Error())
		}
		return
	}
	a.mu.Lock()
	cmd, err := startOctop(root, port)
	a.cmd = cmd
	a.mu.Unlock()
	if err != nil {
		a.setErrorStatus(err.Error())
		return
	}
	base := dashboardURL(host, port)
	a.setStatus(desktopText(locale, copyStatusStartingService))
	// First boot after install is the worst case: the just-extracted 36k-file
	// tree is still being scanned by realtime AV/indexers while Python
	// compiles its module cache, measured at 2m15s on a warm dev box. 2m was
	// too tight and surfaced as a false "service not ready" error right after
	// install; 5m leaves headroom for slower machines.
	if err := waitHealth(locale, base, 5*time.Minute); err != nil {
		a.setErrorStatus(err.Error())
		return
	}
	if err := writeDesktopPort(port); err != nil {
		log.Printf("desktop port: %v", err)
	} else {
		a.mu.Lock()
		a.ownsListenPort = true
		a.mu.Unlock()
	}
	a.showDashboard(base)
}

func (a *App) showDashboard(base string) {
	if a.window == nil {
		return
	}
	// A fast health probe (attaching to an already-running backend) can beat
	// Win32 window + WebView2 initialization; SetURL nil-panics inside Wails
	// Navigate until the webview is live, which flash-crashes the shell.
	// Wait for the main splash webview signal (capped at 2.5s as fallback)
	// instead of sleeping unconditionally on every launch.
	a.waitWebviewReady(2500 * time.Millisecond)
	a.window.SetURL(base)
	a.scheduleDragOverlay()
	s := a.store.get()
	go func() {
		time.Sleep(800 * time.Millisecond)
		a.applyDashboardPrefs(s)
		a.injectDesktopSecret()
	}()
	a.setStatus(desktopText(s.Locale, copyStatusReady))
}

// injectDesktopSecret hands the dashboard the desktop auto-login secret via
// localStorage (same channel as applyDashboardPrefs). ExecJS has no return
// value and the page may still be loading, so the write is retried; the
// frontend polls the key and removes it after exchanging it for a JWT.
// The secret is regenerated here — not only in startOctop — so the attach
// path (backend already running, startOctop skipped) still provisions it;
// the backend re-reads the file per request, so a rewritten value matches.
func (a *App) injectDesktopSecret() {
	if a.window == nil {
		return
	}
	secretPath, ok := ensureDesktopSecret()
	if !ok {
		return
	}
	data, err := os.ReadFile(secretPath)
	if err != nil {
		return
	}
	secret := jsonString(strings.TrimSpace(string(data)))
	js := fmt.Sprintf(
		`(function(){try{localStorage.setItem('octop:desktop-secret',%s);}catch(e){}})();`,
		secret,
	)
	for i := 0; i < 10; i++ {
		if a.window == nil {
			return
		}
		a.window.ExecJS(js)
		time.Sleep(800 * time.Millisecond)
	}
}

func (a *App) hideToTray() {
	if a.window == nil {
		return
	}
	a.window.Hide()
}

func (a *App) showWindow() {
	if a.window == nil {
		return
	}
	if a.window.IsMinimised() {
		a.window.UnMinimise()
	}
	a.window.Show()
	a.window.Focus()
}

func (a *App) toggleMainWindow() {
	if a.window == nil {
		return
	}
	if a.window.IsVisible() && !a.window.IsMinimised() {
		a.hideToTray()
		return
	}
	a.showWindow()
}

func (a *App) onTrayLeftClick() {
	a.trayClickMu.Lock()
	defer a.trayClickMu.Unlock()
	if a.trayClickTimer != nil {
		a.trayClickTimer.Stop()
		a.trayClickTimer = nil
	}
	now := time.Now()
	if !a.lastTrayClick.IsZero() && now.Sub(a.lastTrayClick) < trayDoubleClick {
		a.lastTrayClick = time.Time{}
		go a.toggleMainWindow()
		return
	}
	a.lastTrayClick = now
	a.trayClickTimer = time.AfterFunc(trayDoubleClick, func() {
		a.trayClickMu.Lock()
		a.trayClickTimer = nil
		a.trayClickMu.Unlock()
		a.showWindow()
	})
}

func (a *App) installDragOverlay() {
	if a.window == nil {
		return
	}
	a.window.ExecJS(dragOverlayJS())
	a.window.ExecJS(fileDropJS())
}

func (a *App) scheduleDragOverlay() {
	go func() {
		for range 40 {
			time.Sleep(250 * time.Millisecond)
			a.installDragOverlay()
			a.installExternalLinks()
		}
	}()
}

func (a *App) requestQuit() {
	a.mu.Lock()
	a.quitting = true
	a.mu.Unlock()
	if a.app != nil {
		a.app.Quit()
	}
}

func main() {
	// Migrate before the settings file is read: desktop-settings.json moves with
	// the data root, and loading first would fall back to defaults and later
	// overwrite the migrated values. boot() retries with a status line if this
	// best-effort pass fails.
	_ = migrateHome(LocaleEN, nil)

	store := &settingsStore{cur: loadSettings()}
	api := &App{
		store:        store,
		sleep:        &sleepGuard{},
		webviewReady: make(chan struct{}),
	}

	app := application.New(application.Options{
		Name:        "元控智能",
		Description: "元控智能桌面客户端",
		Services: []application.Service{
			application.NewService(api),
		},
		// One window, one tray icon, one boot. Clicking the shortcut again must
		// surface the running instance instead of starting a second client
		// (which used to produce two windows fighting over the same backend).
		SingleInstance: &application.SingleInstanceOptions{
			UniqueID: desktopSingleInstanceID,
			OnSecondInstanceLaunch: func(application.SecondInstanceData) {
				restoreMainAfterDockClick(api.window, api.settingsWindow)
			},
			ExitCode: 0,
		},
		Assets: application.AssetOptions{
			Handler: application.BundledAssetFileServer(assets),
		},
		Windows: application.WindowsOptions{
			DisableQuitOnLastWindowClosed: true,
		},
		Linux: application.LinuxOptions{
			DisableQuitOnLastWindowClosed: true,
		},
		Mac: application.MacOptions{
			ApplicationShouldTerminateAfterLastWindowClosed: false,
		},
	})
	api.app = app
	attachOpenURLEventListener(app, api.OpenExternal)
	attachPickDirListener(app, api)
	attachFileDropEventListener(app, api)
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(_ *application.ApplicationEvent) {
		applyAppIcon(app)
		// Boot after the event loop is live: attaching to an already-running
		// backend makes waitHealth return in milliseconds, and a SetURL racing
		// window/Chromium init nil-panics inside Wails Navigate (flash-crash).
		go api.boot()
	})

	win := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:                "元控智能",
		Width:                1200,
		Height:               800,
		URL:                  "/",
		Frameless:            true,
		AllowSimpleEventEmit: true,
		EnableFileDrop:       true,
		BackgroundColour:     application.NewRGB(247, 248, 250),
	})
	api.window = win
	// Frameless resize is driven by injected JS; it must know when the window is
	// maximised so the edge band stays inert there (same rule as Wails' own
	// hit-test, which skips maximised windows).
	publishMaximised := func(maximised bool) {
		if maximised {
			win.ExecJS("window.__octopMaximised=true;")
			return
		}
		win.ExecJS("window.__octopMaximised=false;")
	}
	win.OnWindowEvent(events.Windows.WindowMaximise, func(_ *application.WindowEvent) {
		publishMaximised(true)
	})
	win.OnWindowEvent(events.Windows.WindowRestore, func(_ *application.WindowEvent) {
		publishMaximised(false)
	})
	app.Event.On("desktop:toggle-maximise", func(_ *application.CustomEvent) {
		win.ToggleMaximise()
	})
	app.Event.On("desktop:minimise", func(_ *application.CustomEvent) {
		win.Minimise()
	})
	app.Event.On("desktop:close", func(_ *application.CustomEvent) {
		// The frameless title bar renders its own close button, so this event
		// (not the window-close hook) is what a click on it actually triggers.
		if !windowCloseHidesToTray() {
			go api.requestQuit()
			return
		}
		api.hideToTray()
	})
	installDragOverlay := func(_ *application.WindowEvent) {
		api.markWebviewReady()
		api.scheduleDragOverlay()
	}
	win.OnWindowEvent(events.Mac.WebViewDidFinishNavigation, installDragOverlay)
	win.OnWindowEvent(events.Windows.WebViewNavigationCompleted, installDragOverlay)
	win.OnWindowEvent(events.Linux.WindowLoadFinished, installDragOverlay)
	settingsWin := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:            "元控智能 设置",
		Width:            settingsWindowWidth,
		Height:           settingsWindowOuterHeight(),
		URL:              "/?settings=1",
		Hidden:           true,
		Frameless:        true,
		AlwaysOnTop:      true,
		DisableResize:    true,
		BackgroundColour: application.NewRGB(255, 255, 255),
		Windows: application.WindowsWindow{
			HiddenOnTaskbar: true,
		},
	})
	api.settingsWindow = settingsWin
	app.Event.RegisterApplicationEventHook(events.Mac.ApplicationShouldHandleReopen, func(event *application.ApplicationEvent) {
		event.Cancel()
		restoreMainAfterDockClick(api.window, api.settingsWindow)
	})

	win.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		api.mu.Lock()
		quit := api.quitting
		api.mu.Unlock()
		if quit {
			return
		}
		if !windowCloseHidesToTray() {
			// No reliable tray icon on this platform, so a hidden window would
			// be unreachable; let the window close and end the process (the
			// service shutdown hook stops the backend).
			go api.requestQuit()
			return
		}
		e.Cancel()
		api.hideToTray()
	})
	win.OnWindowEvent(events.Common.WindowMinimise, func(_ *application.WindowEvent) {
		if api.store.get().MinimizeToTray {
			api.hideToTray()
		}
	})
	settingsWin.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		e.Cancel()
		settingsWin.Hide()
	})
	settingsWin.OnWindowEvent(events.Common.WindowLostFocus, func(_ *application.WindowEvent) {
		settingsWin.Hide()
	})

	tray := app.SystemTray.New()
	applyTrayIcon(tray)
	tray.SetTooltip("元控智能")
	tray.AttachWindow(settingsWin).WindowOffset(6)
	showSettings := func() { tray.ShowWindow() }
	if trayLeftClickShowsSettings(runtime.GOOS) {
		tray.OnClick(showSettings)
	} else {
		tray.OnClick(func() { api.onTrayLeftClick() })
	}
	tray.OnRightClick(showSettings)

	if _, err := api.setAutostart(store.get().Autostart); err != nil {
		log.Printf("sync autostart: %v", err)
	}
	if err := api.sleep.set(store.get().PreventSleep); err != nil {
		log.Printf("enable sleep prevention: %v", err)
	}

	api.scheduleDragOverlay()

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
