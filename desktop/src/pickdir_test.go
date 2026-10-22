package main

import (
	"strings"
	"testing"
)

func TestParsePickDirEvent(t *testing.T) {
	token, ok := parsePickDirEvent(pickDirEventPrefix + "tok-1")
	if !ok || token != "tok-1" {
		t.Fatalf("parsed %q ok=%v", token, ok)
	}

	for _, name := range []string{"desktop:close", pickDirEventPrefix, pickDirEventPrefix + "   "} {
		if _, ok := parsePickDirEvent(name); ok {
			t.Fatalf("%q must be ignored", name)
		}
	}
}

func TestPickDirResultJSEscapesPaths(t *testing.T) {
	js := pickDirResultJS("tok-1", `E:\DEMO`)

	for _, needle := range []string{
		"window.__octopPickDir",
		`"tok-1"`,
		`"E:\\DEMO"`,
	} {
		if !strings.Contains(js, needle) {
			t.Fatalf("result JS missing %q: %s", needle, js)
		}
	}
}

func TestPickDirResultJSCancelSendsEmptyPath(t *testing.T) {
	js := pickDirResultJS("tok-2", "")

	if !strings.Contains(js, `window.__octopPickDir("tok-2","")`) {
		t.Fatalf("cancel JS unexpected: %s", js)
	}
}
