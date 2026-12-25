//go:build !windows

package tidy

func openFolder(string) error { return nil }
