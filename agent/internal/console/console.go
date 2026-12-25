// Package console gère la fenêtre noire sous Windows. Le .exe est compilé sans console
// (-H windowsgui) : rien ne s'ouvre au double-clic. Lancé depuis un terminal (PowerShell,
// cmd), il réutilise ce terminal pour afficher ses messages ; les erreurs graves
// s'affichent sinon dans une boîte de dialogue.
package console

// Buttons : les deux boutons d'une question (valeurs de MessageBox).
type Buttons uintptr

const (
	YesNo       Buttons = 0x04 | 0x20 // MB_YESNO, point d'interrogation
	RetryCancel Buttons = 0x05 | 0x30 // MB_RETRYCANCEL, attention
)
