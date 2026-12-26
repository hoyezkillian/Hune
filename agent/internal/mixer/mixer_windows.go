package mixer

// L'interface audio de Windows (Core Audio) passe par COM : chaque objet est un pointeur vers
// une table de fonctions, qu'on appelle par leur place dans la table (mmdeviceapi.h, audiopolicy.h).

import (
	"errors"
	"fmt"
	"math"
	"runtime"
	"sync"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"

	"github.com/hoyezkillian/hune/agent/internal/i18n"
)

const Supported = true

var (
	ole32         = windows.NewLazySystemDLL("ole32.dll")
	procCoCreate  = ole32.NewProc("CoCreateInstance")
	clsEnumerator = guid("{BCDE0395-E52F-467C-8E3D-C4579291692E}")
	iidEnumerator = guid("{A95664D2-9614-4F35-A746-DE8DB63617E6}")
	iidSessions   = guid("{77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F}") // IAudioSessionManager2
	iidControl2   = guid("{BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D}") // IAudioSessionControl2
	iidVolume     = guid("{87CE5498-68D6-44E5-9215-6DA47EF883D8}") // ISimpleAudioVolume
	iidEndpoint   = guid("{5CDF2C82-841E-4546-9722-0CF74078229A}") // IAudioEndpointVolume
)

const (
	clsctxAll    = 0x17
	eRender      = 0 // les sorties : casque, enceintes
	eConsole     = 0
	deviceActive = 1
	stateActive  = 1
	stateExpired = 2
	noDevice     = 0x80070490 // E_NOTFOUND : aucune sortie audio
)

func guid(s string) *windows.GUID {
	g, err := windows.GUIDFromString(s)
	if err != nil {
		panic(err)
	}
	return &g
}

// object : un objet COM. Les trois premières fonctions sont toujours QueryInterface, AddRef, Release.
type object struct{ vtbl *[32]uintptr }

// call appelle la fonction rangée à cette place. « uintptrescapes » garde en place les variables
// dont on passe l'adresse : sans ça, Go pourrait les déplacer pendant l'appel.
//
//go:uintptrescapes
func (o *object) call(method int, args ...uintptr) error {
	hr, _, _ := syscall.SyscallN(o.vtbl[method], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	if int32(hr) < 0 {
		return windows.Errno(uint32(hr))
	}
	return nil
}

// get appelle une fonction dont le dernier paramètre reçoit un nouvel objet.
//
//go:uintptrescapes
func (o *object) get(method int, args ...uintptr) (*object, error) {
	out := newSlot()
	err := o.call(method, append(args, uintptr(unsafe.Pointer(out)))...)
	runtime.KeepAlive(out)
	if err != nil {
		return nil, err
	}
	if *out == nil {
		return nil, errors.New("réponse vide de Windows")
	}
	return *out, nil
}

// newSlot : la case où Windows écrit l'adresse du nouvel objet. « noinline » l'oblige à être sur
// le tas : une variable locale serait sur la pile, que Go peut déplacer pendant l'appel (l'adresse
// passe ici par append, où « uintptrescapes » ne la voit plus), et Windows écrirait à côté.
//
//go:noinline
func newSlot() **object { return new(*object) }

func (o *object) as(iid *windows.GUID) (*object, error) {
	return o.get(0, uintptr(unsafe.Pointer(iid)))
}

func (o *object) release() { _, _, _ = syscall.SyscallN(o.vtbl[2], uintptr(unsafe.Pointer(o))) }

// withDevices prépare COM sur ce thread, puis donne l'objet qui connaît les sorties audio.
func withDevices(f func(devices *object) error) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_MULTITHREADED); err == nil || errors.Is(err, syscall.Errno(1)) { // 1 : déjà prêt
		defer windows.CoUninitialize()
	}
	var devices *object
	hr, _, _ := procCoCreate.Call(uintptr(unsafe.Pointer(clsEnumerator)), 0, clsctxAll, uintptr(unsafe.Pointer(iidEnumerator)), uintptr(unsafe.Pointer(&devices)))
	if int32(hr) < 0 || devices == nil {
		return fmt.Errorf("Windows ne donne pas accès au son (%08x)", uint32(hr))
	}
	defer devices.release()
	return f(devices)
}

// endpoint : le volume général de la sortie par défaut. nil s'il n'y en a pas.
func endpoint(devices *object) (*object, error) {
	dev, err := devices.get(4, eRender, eConsole)
	if errors.Is(err, windows.Errno(noDevice)) {
		return nil, nil
	} else if err != nil {
		return nil, err
	}
	defer dev.release()
	return dev.get(3, uintptr(unsafe.Pointer(iidEndpoint)), clsctxAll, 0)
}

// eachTrack passe sur les pistes de toutes les sorties : le chat vocal est souvent dans le
// casque pendant que le jeu sort sur les enceintes.
func eachTrack(devices *object, f func(id, name string, active bool, volume *object)) error {
	list, err := devices.get(3, eRender, deviceActive)
	if err != nil {
		return err
	}
	defer list.release()
	var n uint32
	if err := list.call(3, uintptr(unsafe.Pointer(&n))); err != nil {
		return err
	}
	for i := range n {
		if dev, err := list.get(4, uintptr(i)); err == nil {
			tracksOf(dev, f)
			dev.release()
		}
	}
	return nil
}

func tracksOf(dev *object, f func(id, name string, active bool, volume *object)) {
	manager, err := dev.get(3, uintptr(unsafe.Pointer(iidSessions)), clsctxAll, 0)
	if err != nil {
		return
	}
	defer manager.release()
	sessions, err := manager.get(5)
	if err != nil {
		return
	}
	defer sessions.release()
	var n int32
	if sessions.call(3, uintptr(unsafe.Pointer(&n))) != nil {
		return
	}
	for i := range n {
		if s, err := sessions.get(4, uintptr(i)); err == nil {
			oneTrack(s, f)
			s.release()
		}
	}
}

func oneTrack(s *object, f func(id, name string, active bool, volume *object)) {
	var state uint32
	if s.call(3, uintptr(unsafe.Pointer(&state))) != nil || state == stateExpired {
		return
	}
	ctl, err := s.as(iidControl2)
	if err != nil {
		return
	}
	defer ctl.release()
	id, name := owner(ctl)
	if id == "" {
		return
	}
	if volume, err := s.as(iidVolume); err == nil {
		f(id, name, state == stateActive, volume)
		volume.release()
	}
}

// owner : à quelle appli est cette piste ?
func owner(ctl *object) (id, name string) {
	if hr, _, _ := syscall.SyscallN(ctl.vtbl[15], uintptr(unsafe.Pointer(ctl))); hr == 0 {
		return SystemID, i18n.T("Sons de Windows")
	}
	var pid uint32
	_ = ctl.call(14, uintptr(unsafe.Pointer(&pid)))
	path := programPath(pid)
	if path == "" {
		var text *uint16
		if ctl.call(12, uintptr(unsafe.Pointer(&text))) == nil && text != nil {
			path = pathInSession(windows.UTF16PtrToString(text))
			windows.CoTaskMemFree(unsafe.Pointer(text))
		}
	}
	if path == "" {
		return "", ""
	}
	return programOf(path), label(path)
}

func programPath(pid uint32) string {
	if pid == 0 {
		return ""
	}
	p, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid)
	if err != nil {
		return ""
	}
	defer windows.CloseHandle(p)
	buf := make([]uint16, 1024)
	n := uint32(len(buf))
	if windows.QueryFullProcessImageName(p, 0, &buf[0], &n) != nil {
		return ""
	}
	return windows.UTF16ToString(buf[:n])
}

var labels sync.Map // chemin → nom affiché : le lire dans le fichier à chaque seconde serait du gâchis

// label : la « description » du programme, le nom que montre le Gestionnaire des tâches.
func label(path string) string {
	if v, ok := labels.Load(path); ok {
		return v.(string)
	}
	name := description(path)
	if name == "" {
		name = programOf(path)
	}
	labels.Store(path, name)
	return name
}

func description(path string) string {
	size, err := windows.GetFileVersionInfoSize(path, nil)
	if err != nil || size == 0 {
		return ""
	}
	info := make([]byte, size)
	if windows.GetFileVersionInfo(path, 0, size, unsafe.Pointer(&info[0])) != nil {
		return ""
	}
	var lang *[2]uint16
	var n uint32
	if windows.VerQueryValue(unsafe.Pointer(&info[0]), `\VarFileInfo\Translation`, unsafe.Pointer(&lang), &n) != nil || n < 4 {
		return ""
	}
	var text *uint16
	key := fmt.Sprintf(`\StringFileInfo\%04x%04x\FileDescription`, lang[0], lang[1])
	if windows.VerQueryValue(unsafe.Pointer(&info[0]), key, unsafe.Pointer(&text), &n) != nil || n == 0 {
		return ""
	}
	return windows.UTF16PtrToString(text)
}

// Read : le volume général et celui de chaque appli.
func Read() (State, error) {
	st := State{Apps: []App{}}
	err := withDevices(func(devices *object) error {
		ep, err := endpoint(devices)
		if err != nil || ep == nil {
			return err
		}
		defer ep.release()
		var v float32
		var muted int32
		if err := ep.call(9, uintptr(unsafe.Pointer(&v))); err != nil {
			return err
		}
		_ = ep.call(15, uintptr(unsafe.Pointer(&muted)))
		st.Master = &Level{Volume: percent(v), Muted: muted != 0}

		var tracks []track
		err = eachTrack(devices, func(id, name string, active bool, volume *object) {
			t := track{id: id, name: name, active: active}
			var muted int32
			_ = volume.call(4, uintptr(unsafe.Pointer(&t.volume)))
			_ = volume.call(6, uintptr(unsafe.Pointer(&muted)))
			t.muted = muted != 0
			tracks = append(tracks, t)
		})
		st.Apps = group(tracks)
		return err
	})
	return st, err
}

// Set règle le volume général (ID vide) ou celui d'une appli.
func Set(c Change) error {
	return withDevices(func(devices *object) error {
		if c.ID == "" {
			ep, err := endpoint(devices)
			if err != nil {
				return err
			}
			if ep == nil {
				return errors.New("aucune sortie audio branchée")
			}
			defer ep.release()
			return apply(ep, 7, 14, c)
		}
		found := false
		var failed error
		err := eachTrack(devices, func(id, _ string, _ bool, volume *object) {
			if id == c.ID {
				found = true
				if err := apply(volume, 3, 5, c); err != nil {
					failed = err
				}
			}
		})
		switch {
		case err != nil:
			return err
		case !found:
			return errGone
		}
		return failed
	})
}

// apply : setVolume et setMute sont les places de ces fonctions dans la table de l'objet.
func apply(o *object, setVolume, setMute int, c Change) error {
	if c.Volume != nil {
		// Un nombre à virgule passe par ses bits : Go les recopie dans le bon registre.
		if err := o.call(setVolume, uintptr(math.Float32bits(scalar(*c.Volume))), 0); err != nil {
			return err
		}
	}
	if c.Muted != nil {
		on := uintptr(0)
		if *c.Muted {
			on = 1
		}
		return o.call(setMute, on, 0)
	}
	return nil
}
