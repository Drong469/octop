//go:build production && !darwin && !windows

package main

import _ "embed"

// Linux and other non-Darwin/non-Windows production builds embed their matching
// portable runtime, so their release archive contains only the desktop binary.
// Windows production installers place the zip beside the executable instead
// (see embed_portable_windows.go).
//
//go:embed bundled/portable.zip
var embeddedPortable []byte

//go:embed bundled/VERSION.txt
var embeddedPortableMetaText string
