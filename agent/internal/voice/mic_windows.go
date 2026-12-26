package voice

// Le micro par waveIn (winmm.dll), l'interface son la plus simple de Windows : elle convertit
// toute seule vers 16 kHz mono et partage le micro avec OBS ou Discord.

import (
	"errors"
	"math"
	"os/exec"
	"runtime"
	"sync"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	winmm            = windows.NewLazySystemDLL("winmm.dll")
	procInGetNumDevs = winmm.NewProc("waveInGetNumDevs")
	procInGetDevCaps = winmm.NewProc("waveInGetDevCapsW")
	procInOpen       = winmm.NewProc("waveInOpen")
	procInPrepare    = winmm.NewProc("waveInPrepareHeader")
	procInUnprepare  = winmm.NewProc("waveInUnprepareHeader")
	procInAddBuffer  = winmm.NewProc("waveInAddBuffer")
	procInStart      = winmm.NewProc("waveInStart")
	procInReset      = winmm.NewProc("waveInReset")
	procInClose      = winmm.NewProc("waveInClose")
	procPlaySound    = winmm.NewProc("PlaySoundW")
	errUnplugged     = errors.New("Le micro a été débranché.")
	openMic          = open
	tones            [2]struct {
		once sync.Once
		wav  []byte
	}
)

const (
	waveMapper    = ^uint32(0) // le micro choisi dans Windows
	waveMapped    = 0x4        // convertir aussi pour un micro choisi par son nom
	callbackEvent = 0x50000
	headerDone    = 0x1

	noDevice, noDriver = 2, 6 // MMSYSERR_BADDEVICEID, MMSYSERR_NODRIVER

	parts = 8 // 400 ms d'avance : un PC chargé par un jeu peut nous réveiller en retard
)

type waveFormat struct {
	Tag, Channels       uint16
	Rate, BytesPerSec   uint32
	Align, Bits, CbSize uint16
}

type waveHeader struct {
	Data           *int16
	Length, Got    uint32
	User           uintptr
	Flags, Loops   uint32
	Next, Reserved uintptr
}

type inCaps struct {
	Mid, Pid uint16
	Version  uint32
	Name     [32]uint16
	Formats  uint32
	Channels uint16
	_        uint16
}

type winMic struct {
	handle  uintptr
	event   windows.Handle
	headers [parts]waveHeader
	sound   [parts][frameSize]int16
	next    int
	pin     runtime.Pinner // Windows garde l'adresse des tampons : ils ne doivent pas bouger
}

// micNames : les micros, dans l'ordre de leurs numéros. Windows coupe les noms à 31 lettres.
func micNames() []string {
	n, _, _ := procInGetNumDevs.Call()
	names := make([]string, n)
	for i := range names {
		var c inCaps
		if r, _, _ := procInGetDevCaps.Call(uintptr(i), uintptr(unsafe.Pointer(&c)), unsafe.Sizeof(c)); r == 0 {
			names[i] = windows.UTF16ToString(c.Name[:])
		}
	}
	return names
}

func listMics() []string {
	var out []string
	for _, n := range micNames() {
		if n != "" {
			out = append(out, n)
		}
	}
	return out
}

func open(device string) (mic, error) {
	id, flags := waveMapper, uintptr(callbackEvent)
	if device != "" {
		for i, n := range micNames() {
			if n == device { // absent (débranché) : celui de Windows
				id, flags = uint32(i), callbackEvent|waveMapped
				break
			}
		}
	}
	event, err := windows.CreateEvent(nil, 0, 0, nil)
	if err != nil {
		return nil, err
	}
	m := &winMic{event: event}
	format := waveFormat{Tag: 1, Channels: 1, Rate: rate, BytesPerSec: rate * 2, Align: 2, Bits: 16}
	if r, _, _ := procInOpen.Call(uintptr(unsafe.Pointer(&m.handle)), uintptr(id), uintptr(unsafe.Pointer(&format)), uintptr(event), 0, flags); r != 0 {
		_ = windows.CloseHandle(event)
		if r == noDevice || r == noDriver {
			return nil, errors.New("Aucun micro trouvé. Branche-le, puis réessaie.")
		}
		return nil, errors.New("Windows ne laisse pas Hune utiliser ton micro. Autorise les applis à s’en servir dans les paramètres de Windows, puis réessaie.")
	}
	m.pin.Pin(m)
	for i := range m.headers {
		h := &m.headers[i]
		h.Data, h.Length = &m.sound[i][0], frameSize*2
		procInPrepare.Call(m.handle, uintptr(unsafe.Pointer(h)), unsafe.Sizeof(*h))
		procInAddBuffer.Call(m.handle, uintptr(unsafe.Pointer(h)), unsafe.Sizeof(*h))
	}
	if r, _, _ := procInStart.Call(m.handle); r != 0 {
		m.Close()
		return nil, errUnplugged
	}
	return m, nil
}

func (m *winMic) Read() ([]int16, error) {
	h := &m.headers[m.next]
	for tries := 0; ; tries++ {
		// Windows écrit Flags depuis un autre thread ; l'attente de l'événement les synchronise.
		if h.Flags&headerDone != 0 {
			break
		}
		if tries > 40 {
			return nil, errUnplugged
		}
		_, _ = windows.WaitForSingleObject(m.event, 50)
	}
	out := append([]int16(nil), m.sound[m.next][:h.Got/2]...)
	h.Got = 0
	if r, _, _ := procInAddBuffer.Call(m.handle, uintptr(unsafe.Pointer(h)), unsafe.Sizeof(*h)); r != 0 {
		return nil, errUnplugged
	}
	m.next = (m.next + 1) % parts
	return out, nil
}

func (m *winMic) Close() {
	procInReset.Call(m.handle) // rend tous les tampons
	for i := range m.headers {
		procInUnprepare.Call(m.handle, uintptr(unsafe.Pointer(&m.headers[i])), unsafe.Sizeof(m.headers[i]))
	}
	procInClose.Call(m.handle)
	_ = windows.CloseHandle(m.event)
	m.pin.Unpin()
}

// playTone : deux notes qui montent quand le micro s'allume, qui descendent quand il se coupe.
// En jeu, on sait ainsi que Hune écoute sans regarder l'écran.
func playTone(on bool) {
	i, notes := 0, []float64{880, 587}
	if on {
		i, notes = 1, []float64{587, 880}
	}
	t := &tones[i]
	t.once.Do(func() {
		const each = rate * 7 / 100
		var s []int16
		for _, hz := range notes {
			for n := range each {
				fade := math.Sin(math.Pi * float64(n) / each) // pas de « clic » au début ni à la fin
				s = append(s, int16(3200*fade*math.Sin(2*math.Pi*hz*float64(n)/rate)))
			}
		}
		t.wav = wav(s)
	})
	const async, noDefault, memory = 0x1, 0x2, 0x4
	procPlaySound.Call(uintptr(unsafe.Pointer(&t.wav[0])), 0, async|noDefault|memory) // t.wav reste en mémoire : Windows le lit après
}

// quiet : pas de fenêtre noire, et le jeu ou OBS passe avant.
func quiet(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: windows.CREATE_NO_WINDOW | windows.BELOW_NORMAL_PRIORITY_CLASS}
}
