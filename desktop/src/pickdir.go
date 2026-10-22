package main

import (
	"fmt"
	"log"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// pickDirEventPrefix carries the request token: the dashboard calls
// window._wails.invoke("wails:event:emit:desktop:pick-dir:<token>") and gets the
// answer back through window.__octopPickDir(<token>, <path>) — the remote page
// never loads /wails/runtime.js, so ExecJS is the only way back.
const pickDirEventPrefix = "desktop:pick-dir:"

type pickDirListener struct {
	owner *App
}

func (l *pickDirListener) DispatchWailsEvent(event *application.CustomEvent) {
	if event == nil {
		return
	}
	token, ok := parsePickDirEvent(event.Name)
	if !ok {
		return
	}
	go l.pick(token)
}

func (l *pickDirListener) pick(token string) {
	owner := l.owner
	if owner == nil || owner.app == nil || owner.window == nil {
		return
	}
	path := ""
	chosen, err := owner.app.Dialog.OpenFile().
		CanChooseDirectories(true).
		CanChooseFiles(false).
		SetTitle("选择文件夹").
		AttachToWindow(owner.window).
		PromptForSingleSelection()
	if err != nil {
		// Cancelling surfaces as an error ("cancelled by user").
		log.Printf("pick dir: %v", err)
	} else {
		path = chosen
	}
	owner.window.ExecJS(pickDirResultJS(token, path))
}

func parsePickDirEvent(name string) (string, bool) {
	if !strings.HasPrefix(name, pickDirEventPrefix) {
		return "", false
	}
	token := strings.TrimSpace(strings.TrimPrefix(name, pickDirEventPrefix))
	if token == "" {
		return "", false
	}
	return token, true
}

func pickDirResultJS(token, path string) string {
	return fmt.Sprintf("window.__octopPickDir && window.__octopPickDir(%q,%q);", token, path)
}

func attachPickDirListener(app *application.App, owner *App) {
	if app == nil || owner == nil {
		return
	}
	appendWailsEventListener(app, &pickDirListener{owner: owner})
}
