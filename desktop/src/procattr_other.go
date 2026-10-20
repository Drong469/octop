//go:build !windows

package main

import "syscall"

// hiddenProcAttr is a no-op outside Windows: there is no console window to hide.
func hiddenProcAttr() *syscall.SysProcAttr {
	return nil
}
