//go:build !windows

package tray

import "context"

// Run : pas de zone de notification gérée hors Windows, on attend la fin du programme.
func Run(ctx context.Context, _ Options) { <-ctx.Done() }

// Notify : pas de notification hors Windows.
func Notify(string, string, bool) {}
