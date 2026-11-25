//go:build !windows

package main

import "errors"

// extractGreenWithTar is unsupported outside Windows: the bsdtar fast path
// only exists there, so extractPortable falls back to the split extractor.
func extractGreenWithTar(zipPath, dest string) error {
	return errors.New("system tar extraction is only available on Windows")
}
