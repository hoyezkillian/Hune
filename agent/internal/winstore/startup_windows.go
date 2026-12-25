package winstore

// Lancement avec Windows, version Store. La clé de registre « Run » n'est pas lue pour un paquet :
// c'est le paquet qui déclare une tâche de démarrage (store/AppxManifest.xml), coupée au départ,
// et Hune l'allume ou l'éteint par l'API Windows.ApplicationModel.StartupTask.
//
// Cette API est du WinRT : comme pour le son (package mixer), chaque objet est un pointeur vers
// une table de fonctions, appelées par leur place. Places et identifiants : windows.applicationmodel.idl.

import (
	"errors"
	"fmt"
	"runtime"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// startupTask : le même nom que dans store/AppxManifest.xml.
const startupTask = "HuneStartup"

// TaskState : l'état de la tâche de démarrage, tel que Windows le numérote.
type TaskState int32

const (
	TaskOff         TaskState = 0
	TaskOffByUser   TaskState = 1 // coupée dans les Paramètres de Windows : lui seul peut la remettre
	TaskOn          TaskState = 2
	TaskOffByPolicy TaskState = 3
	TaskOnByPolicy  TaskState = 4
)

var (
	combase           = windows.NewLazySystemDLL("combase.dll")
	procRoInit        = combase.NewProc("RoInitialize")
	procRoUninit      = combase.NewProc("RoUninitialize")
	procFactory       = combase.NewProc("RoGetActivationFactory")
	procCreateString  = combase.NewProc("WindowsCreateString")
	procDeleteString  = combase.NewProc("WindowsDeleteString")
	iidTaskStatics    = guid("{EE5B60BD-A148-41A7-B26E-E8B88A1E62F8}") // IStartupTaskStatics
	iidAsyncInfo      = guid("{00000036-0000-0000-C000-000000000046}") // IAsyncInfo
	iidAppInstance    = guid("{9D11E77F-9EA6-47AF-A6EC-46784C5BA254}") // IAppInstanceStatics
	errNoAnswer       = errors.New("empty answer from Windows")
	errAsyncTimeout   = errors.New("Windows did not answer")
	kindStartupTask   = int32(1020) // ActivationKind.StartupTask
	asyncRunning      = int32(0)
	asyncCompleted    = int32(1)
	roMultithreaded   = uintptr(1)
	startupTaskClass  = "Windows.ApplicationModel.StartupTask"
	appInstanceClass  = "Windows.ApplicationModel.AppInstance"
	asyncPollInterval = 10 * time.Millisecond
)

func guid(s string) *windows.GUID {
	g, err := windows.GUIDFromString(s)
	if err != nil {
		panic(err)
	}
	return &g
}

// object : un objet WinRT. Places 0 à 5 : QueryInterface, AddRef, Release, puis trois fonctions
// communes ; les siennes commencent à la place 6.
type object struct{ vtbl *[16]uintptr }

//go:uintptrescapes
func (o *object) call(method int, args ...uintptr) error {
	hr, _, _ := syscall.SyscallN(o.vtbl[method], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return result(hr)
}

//go:uintptrescapes
func (o *object) get(method int, args ...uintptr) (*object, error) {
	var out *object
	if err := o.call(method, append(args, uintptr(unsafe.Pointer(&out)))...); err != nil {
		return nil, err
	}
	if out == nil {
		return nil, errNoAnswer
	}
	return out, nil
}

func (o *object) release() { _, _, _ = syscall.SyscallN(o.vtbl[2], uintptr(unsafe.Pointer(o))) }

func result(hr uintptr) error {
	if int32(hr) < 0 {
		return fmt.Errorf("windows: 0x%08x", uint32(hr))
	}
	return nil
}

// withRT prépare WinRT sur ce thread, le temps de f.
func withRT(f func() error) error {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if hr, _, _ := procRoInit.Call(roMultithreaded); int32(hr) >= 0 {
		defer procRoUninit.Call()
	} else if uint32(hr) != 0x80010106 { // RPC_E_CHANGED_MODE : déjà prêt, d'une autre façon
		return result(hr)
	}
	return f()
}

// withString donne à f une chaîne de caractères au format WinRT.
func withString(s string, f func(h uintptr) error) error {
	u, err := windows.UTF16FromString(s)
	if err != nil {
		return err
	}
	var h uintptr
	if hr, _, _ := procCreateString.Call(uintptr(unsafe.Pointer(&u[0])), uintptr(len(u)-1), uintptr(unsafe.Pointer(&h))); int32(hr) < 0 {
		return result(hr)
	}
	defer procDeleteString.Call(h)
	return f(h)
}

func factory(class string, iid *windows.GUID) (*object, error) {
	var out *object
	err := withString(class, func(h uintptr) error {
		hr, _, _ := procFactory.Call(h, uintptr(unsafe.Pointer(iid)), uintptr(unsafe.Pointer(&out)))
		return result(hr)
	})
	if err == nil && out == nil {
		err = errNoAnswer
	}
	return out, err
}

// wait attend la fin d'une opération de Windows (IAsyncOperation).
func wait(op *object) error {
	info, err := op.get(0, uintptr(unsafe.Pointer(iidAsyncInfo)))
	if err != nil {
		return err
	}
	defer info.release()
	for end := time.Now().Add(10 * time.Second); time.Now().Before(end); time.Sleep(asyncPollInterval) {
		var status int32
		if err := info.call(7, uintptr(unsafe.Pointer(&status))); err != nil {
			return err
		}
		switch status {
		case asyncRunning:
			continue
		case asyncCompleted:
			return nil
		}
		return fmt.Errorf("windows: operation stopped (%d)", status)
	}
	return errAsyncTimeout
}

// withTask donne à f la tâche de démarrage du paquet.
func withTask(f func(task *object) error) error {
	return withRT(func() error {
		statics, err := factory(startupTaskClass, iidTaskStatics)
		if err != nil {
			return err
		}
		defer statics.release()
		return withString(startupTask, func(name uintptr) error {
			op, err := statics.get(7, name) // GetAsync
			if err != nil {
				return err
			}
			defer op.release()
			if err := wait(op); err != nil {
				return err
			}
			task, err := op.get(8) // GetResults
			if err != nil {
				return err
			}
			defer task.release()
			return f(task)
		})
	})
}

// StartupState lit l'état de la tâche de démarrage.
func StartupState() (TaskState, error) {
	var s TaskState
	err := withTask(func(t *object) error { return t.call(8, uintptr(unsafe.Pointer(&s))) })
	return s, err
}

// SetStartup allume ou éteint la tâche, et rend l'état où Windows l'a laissée.
func SetStartup(on bool) (TaskState, error) {
	var s TaskState
	err := withTask(func(t *object) error {
		if !on {
			if err := t.call(7); err != nil { // Disable
				return err
			}
			return t.call(8, uintptr(unsafe.Pointer(&s)))
		}
		op, err := t.get(6) // RequestEnableAsync : sans question pour une appli de bureau
		if err != nil {
			return err
		}
		defer op.release()
		if err := wait(op); err != nil {
			return err
		}
		return op.call(8, uintptr(unsafe.Pointer(&s)))
	})
	return s, err
}

// StartedByWindows dit si Windows vient de lancer Hune par sa tâche de démarrage. Une tâche ne
// peut pas donner d'option au programme (« -background ») : on demande donc à Windows pourquoi
// il nous a lancés.
func StartedByWindows() bool {
	if packageFamily() == "" {
		return false
	}
	var kind int32
	err := withRT(func() error {
		app, err := factory(appInstanceClass, iidAppInstance)
		if err != nil {
			return err
		}
		defer app.release()
		args, err := app.get(7) // GetActivatedEventArgs
		if err != nil {
			return err
		}
		defer args.release()
		return args.call(6, uintptr(unsafe.Pointer(&kind)))
	})
	return err == nil && kind == kindStartupTask
}
