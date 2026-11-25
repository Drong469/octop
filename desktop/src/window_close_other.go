//go:build !linux

package main

// windowCloseHidesToTray reports whether closing the main window should only
// hide it. Platforms with a reliable tray icon keep the app running there;
// behaviour is unchanged from before this build tag existed.
func windowCloseHidesToTray() bool { return true }
