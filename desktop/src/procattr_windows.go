//go:build windows

package main

import "syscall"

// hiddenProcAttr keeps console helpers (the portable interpreter used for
// package extraction) from flashing a console window in the GUI build.
const createNoWindow = 0x08000000

func hiddenProcAttr() *syscall.SysProcAttr {
	return &syscall.SysProcAttr{
		HideWindow:    true,
		CreationFlags: createNoWindow,
	}
}
