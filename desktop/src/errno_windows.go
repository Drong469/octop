//go:build windows

package main

import (
	"errors"
	"syscall"

	"golang.org/x/sys/windows"
)

// isAddrInUse reports "port already bound" on Windows.
//
// A failed bind returns the raw WSA error (10048 / WSAEADDRINUSE), while
// syscall.EADDRINUSE carries the generic value 0x20000064 — so
// errors.Is(err, syscall.EADDRINUSE) is false here and every probe looked like
// a free port.
func isAddrInUse(err error) bool {
	var errno syscall.Errno
	if !errors.As(err, &errno) {
		return false
	}
	return uintptr(errno) == uintptr(windows.WSAEADDRINUSE)
}
