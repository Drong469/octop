//go:build !windows

package main

import "errors"

// The Windows bsdtar fast path does not exist on this platform. Returning an
// error keeps extractPortable's existing fallback chain: it retries with the
// split extractor and finally the pure-Go unzip.
func extractGreenWithTar(zipPath, dest string) error {
	return errors.New("system tar extraction is only available on Windows")
}
