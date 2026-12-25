//go:build !windows

package mixer

const Supported = false

func Read() (State, error) { return State{Apps: []App{}}, ErrUnsupported }
func Set(Change) error     { return ErrUnsupported }
