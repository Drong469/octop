//go:build production && windows

package main

import _ "embed"

// Windows production installers place Octop-windows-<arch>.zip beside the
// executable in $INSTDIR so first launch avoids spilling ~350 MB into %TEMP%
// and keeps the shell binary ~15 MB. Only the ~100-byte VERSION.txt is
// embedded so warm starts still skip scanning the zip central directory.
var embeddedPortable []byte

//go:embed bundled/VERSION.txt
var embeddedPortableMetaText string
