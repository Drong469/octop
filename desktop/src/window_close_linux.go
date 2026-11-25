//go:build linux

package main

// windowCloseHidesToTray reports whether closing the main window should only
// hide it. Linux tray icons go through D-Bus StatusNotifierItem and need a host
// in the desktop environment; a stock Ubuntu 24.04 reports no AppIndicator
// extension, so the icon never appears and a hidden window cannot be brought
// back. Closing therefore quits.
func windowCloseHidesToTray() bool { return false }
