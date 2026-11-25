//go:build linux

package main

import "os"

// webkitDisableSandbox names WebKit's own escape hatch for hosts where the
// WebContent process sandbox cannot start. WebKitGTK needs unprivileged user
// namespaces for bubblewrap, and Ubuntu 24.04 blocks them by default
// (kernel.apparmor_restrict_unprivileged_userns=1); without this the shell dies
// with "bwrap: setting up uid map: Permission denied". The UI this process
// renders is served from loopback only, so the sandbox buys little here.
const webkitDisableSandbox = "WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS"

func init() {
	// Leave an explicit value from the environment alone; operators may have a
	// reason to keep the sandbox on and accept the startup failure.
	if _, ok := os.LookupEnv(webkitDisableSandbox); !ok {
		_ = os.Setenv(webkitDisableSandbox, "1")
	}
}
