//go:build !windows

package main

// isAddrInUse is a no-op outside Windows: there syscall.EADDRINUSE matches the
// bind error directly, so the caller handles it.
func isAddrInUse(error) bool { return false }
