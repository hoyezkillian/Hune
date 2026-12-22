//go:build !windows && !linux

package actions

import (
	"context"
	"errors"
	"net/netip"
	"os"
)

const blocksForgotten = false

func isDenied(err error) bool { return errors.Is(err, os.ErrPermission) }

func blockIP(context.Context, netip.Addr) error   { return ErrUnsupported }
func unblockIP(context.Context, netip.Addr) error { return ErrUnsupported }
func startService(context.Context, string) error  { return ErrUnsupported }
func stopService(context.Context, string) error   { return ErrUnsupported }
func firewallOn(context.Context, string) error    { return ErrUnsupported }
func openDefender() error                         { return ErrUnsupported }
func gatewaysAndDNS() []string                    { return nil }
