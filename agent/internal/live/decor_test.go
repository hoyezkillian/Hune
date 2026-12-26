package live

import (
	"image/color"
	"testing"
)

func TestDecorShapes(t *testing.T) {
	alpha := func(d Decor, f frame, x, y int) uint8 {
		_, _, shape := d.shapes(f)
		return shape.At(x, y).(color.NRGBA).A
	}
	f := transform{SourceWidth: 1920, SourceHeight: 1080, ScaleX: 1, ScaleY: 1}.frame(1920, 1080)
	plain := noDecor
	if !plain.plain() || !plain.valid() || alpha(plain, f, 0, 0) != 255 || alpha(plain, f, 1919, 1079) != 255 {
		t.Error("sans habillage, rien ne change")
	}
	round := Decor{Color: "#ffffff", Radius: 50, Opacity: 60}
	if a, b := alpha(round, f, 0, 0), alpha(round, f, 960, 540); a != 0 || b != 153 {
		t.Errorf("coins et transparence : %d %d", a, b)
	}
	fade := Decor{Color: "#ffffff", Fade: 20, Opacity: 100}
	if a, b, c := alpha(fade, f, 1, 540), alpha(fade, f, 108, 540), alpha(fade, f, 400, 540); a > 5 || b < 110 || b > 145 || c != 255 {
		t.Errorf("fondu : %d %d %d", a, b, c)
	}
	// Coupée à gauche et à droite en carré, puis arrondie à fond : un rond, au milieu de la source.
	sq := transform{SourceWidth: 1920, SourceHeight: 1080, ScaleX: 1, ScaleY: 1, CropLeft: 420, CropRight: 420}.frame(1920, 1080)
	disc := Decor{Color: "#ff0000", Radius: 50, Border: 40, Opacity: 100}
	cut, ring, shape := disc.shapes(sq)
	at := func(x, y int) (c, r, a uint8) {
		cr, _, _, _ := cut.At(x, y).RGBA()
		rr, _, _, _ := ring.At(x, y).RGBA()
		return uint8(cr >> 8), uint8(rr >> 8), shape.At(x, y).(color.NRGBA).A
	}
	if c, r, a := at(960, 20); c != 0 || r != 255 || a != 255 { // sur le contour
		t.Errorf("contour : %d %d %d", c, r, a)
	}
	if c, r, a := at(960, 60); c != 255 || r != 0 || a != 255 { // juste après
		t.Errorf("dedans : %d %d %d", c, r, a)
	}
	if _, _, a := at(400, 540); a != 0 {
		t.Error("ce qui est coupé reste caché")
	}
	// Étirée en bande : le contour garde la même épaisseur vue à l'écran sur chaque côté.
	wide := transform{SourceWidth: 1000, SourceHeight: 1000, BoundsType: "OBS_BOUNDS_STRETCH", BoundsWidth: 1000, BoundsHeight: 250, Alignment: 5}.frame(1920, 1080)
	_, ring, _ = Decor{Color: "#ffffff", Border: 100, Opacity: 100}.shapes(wide)
	on := func(x, y int) bool { r, _, _, _ := ring.At(x, y).RGBA(); return r > 0x8000 }
	if !on(20, 500) || on(30, 500) || !on(500, 95) || on(500, 105) {
		t.Error("contour déformé par l'étirement")
	}
}
