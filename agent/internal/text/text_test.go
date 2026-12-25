package text

import "testing"

func TestCount(t *testing.T) {
	const format = "%d nouveau(x) port(s) ouvert(s)"
	for n, want := range map[int]string{0: "0 nouveau port ouvert", 1: "1 nouveau port ouvert", 3: "3 nouveaux ports ouverts"} {
		if got := Count(n, format); got != want {
			t.Errorf("Count(%d) = %q, attendu %q", n, got, want)
		}
	}
}
