package mixer

import (
	"os"
	"testing"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// beep joue deux secondes de silence en boucle, pour que ce test ait sa piste.
func beep(t *testing.T) {
	const rate = 8000
	wav := []byte("RIFF\x00\x00\x00\x00WAVEfmt \x10\x00\x00\x00\x01\x00\x01\x00\x40\x1f\x00\x00\x40\x1f\x00\x00\x01\x00\x08\x00data")
	n := uint32(2 * rate)
	wav = append(wav, byte(n), byte(n>>8), byte(n>>16), 0)
	for range n {
		wav = append(wav, 0x80)
	}
	size := uint32(len(wav) - 8)
	copy(wav[4:], []byte{byte(size), byte(size >> 8), byte(size >> 16), 0})
	play := windows.NewLazySystemDLL("winmm.dll").NewProc("PlaySoundW")
	const memory, async, loop = 0x4, 0x1, 0x8
	play.Call(uintptr(unsafe.Pointer(&wav[0])), 0, memory|async|loop)
	t.Cleanup(func() { play.Call(0, 0, 0); _ = wav[0] })
}

// Sans carte son (le Windows de la CI), la lecture doit rester propre : c'est déjà un essai.
// Avec HUNE_TEST_SOUND=1, on règle pour de vrai le son de ce programme.
func TestRealMixer(t *testing.T) {
	st, err := Read()
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("%+v %+v", st.Master, st.Apps)
	if st.Master == nil {
		if os.Getenv("HUNE_TEST_SOUND") != "" {
			t.Fatal("aucune sortie audio")
		}
		if v := 10; Set(Change{Volume: &v}) == nil {
			t.Fatal("volume réglé sans sortie audio")
		}
		t.Skip("aucune sortie audio")
	}

	beep(t)
	exe, _ := os.Executable()
	me := programOf(exe)
	find := func() *App {
		st, err := Read()
		if err != nil {
			t.Fatal(err)
		}
		for _, a := range st.Apps {
			if a.ID == me {
				return &a
			}
		}
		return nil
	}
	for i := 0; find() == nil && i < 30; i++ {
		time.Sleep(100 * time.Millisecond)
	}
	if a := find(); a == nil || a.Muted {
		t.Fatalf("piste absente ou coupée : %+v", a)
	}
	vol, yes, no := 37, true, false
	if err := Set(Change{ID: me, Volume: &vol, Muted: &yes}); err != nil {
		t.Fatal(err)
	}
	if a := find(); a.Volume != 37 || !a.Muted {
		t.Fatalf("%+v", a)
	}
	if err := Set(Change{ID: me, Muted: &no}); err != nil {
		t.Fatal(err)
	}
	if a := find(); a.Volume != 37 || a.Muted {
		t.Fatalf("%+v", a)
	}
	if err := Set(Change{ID: "inconnu", Volume: &vol}); err == nil {
		t.Fatal("appli inconnue acceptée")
	}

	before := *st.Master
	defer func() { _ = Set(Change{Volume: &before.Volume, Muted: &before.Muted}) }()
	if err := Set(Change{Volume: &vol, Muted: &yes}); err != nil {
		t.Fatal(err)
	}
	if st, _ = Read(); st.Master.Volume != 37 || !st.Master.Muted {
		t.Fatalf("%+v", st.Master)
	}
}
