package editor

// Format de la vidéo finale et nettoyage de la voix.
//
// Formats : "landscape" (16:9, comme la source, pour YouTube), "vertical" (9:16 en
// 1080 × 1920, pour TikTok, Shorts, Reels), "square" (1:1) ou "portrait" (4:5 en
// 1080 × 1350, pour Instagram). Pour passer d'une image
// large à une image haute, plusieurs cadrages :
//   - "center" : on garde le milieu ;
//   - "blur"   : toute l'image au milieu, et la même image floutée pour remplir le haut et le bas ;
//   - "facecam": la caméra du streamer en haut (cadre choisi dans la page), le jeu en bas ;
//   - "manual" : le cadre placé et agrandi à la main sur l'aperçu (Crop), aussi en 16:9 pour zoomer ;
//   - "auto"   : le cadre suit l'action. Hune regarde où l'image bouge (analyse rapide en
//     petite taille, voir reframe.go) et déplace le cadre en douceur.
//
// Voix : "Isoler la voix" passe le son de la vidéo dans RNNoise (filtre arnndn de ffmpeg,
// un petit réseau de neurones entraîné à garder la voix et à enlever le reste), avec un
// modèle « voix humaine / bruit d'enregistrement » livré avec Hune (models/voice.rnnn, du
// projet rnnoise-models, non soumis au droit d'auteur), puis égalise le volume.

import (
	_ "embed"
	"errors"
	"fmt"
	"math"
)

//go:embed models/voice.rnnn
var voiceModel []byte

const voiceFile = "voice.rnnn"

// Rect : un cadre dans l'image d'origine, en fractions (0 à 1) de sa largeur et de sa hauteur.
type Rect struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
	W float64 `json:"w"`
	H float64 `json:"h"`
}

func (r Rect) valid() bool {
	return r.X >= 0 && r.Y >= 0 && r.W >= 0.03 && r.H >= 0.03 && r.X+r.W <= 1.0001 && r.Y+r.H <= 1.0001
}

// canvas : la taille de l'image du fichier ASS (et de la vidéo finale hors format paysage).
func (p ExportPlan) canvas() (w, h float64) {
	switch p.Format {
	case "vertical":
		return 1080, 1920
	case "square":
		return 1080, 1080
	case "portrait":
		return 1080, 1350
	}
	return 1920, 1080
}

func (p ExportPlan) validateFormat() error {
	switch p.Format {
	case "", "landscape":
		if p.Reframe != "manual" {
			return nil
		}
	case "vertical", "square", "portrait":
	default:
		return errors.New("format inconnu")
	}
	switch p.Reframe {
	case "center", "blur", "auto":
	case "manual":
		if p.Crop == nil || !p.Crop.valid() {
			return errors.New("place le cadre sur la vidéo")
		}
	case "facecam":
		if p.Cam == nil || !p.Cam.valid() {
			return errors.New("dessine le cadre de ta caméra sur la vidéo")
		}
	default:
		return errors.New("cadrage inconnu")
	}
	return nil
}

// framed : la vidéo finale n'a pas la forme de la source (vertical, carré, 4:5).
func (p ExportPlan) framed() bool {
	return p.Format == "vertical" || p.Format == "square" || p.Format == "portrait"
}

func even(x float64) int { return int(math.Round(x/2)) * 2 }

// formatFilter : la chaîne de filtres qui transforme [in] en [out] au bon format.
// Elle est posée avant les textes, pour que ceux-ci soient placés dans l'image finale.
func (p ExportPlan) formatFilter(in, out string) string {
	cw, ch := p.canvas()
	W, H := int(cw), int(ch)
	if p.Reframe == "manual" && p.Crop != nil {
		// Cadre placé à la main : on découpe ce morceau de l'image, puis on le met à la taille finale.
		c := *p.Crop
		return fmt.Sprintf("%scrop=iw*%s:ih*%s:iw*%s:ih*%s,scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,setsar=1%s",
			in, num(c.W), num(c.H), num(c.X), num(c.Y), W, H, W, H, out)
	}
	if !p.framed() {
		return fmt.Sprintf("%snull%s", in, out)
	}
	// « increase » remplit toujours le cadre, même avec une vidéo de téléphone déjà en hauteur.
	switch p.Reframe {
	case "blur":
		return fmt.Sprintf("%ssplit[fbg][ffg];[fbg]scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d,scale=%d:%d,gblur=sigma=10,scale=%d:%d,eq=brightness=-0.08[fbgb];"+
			"[ffg]scale=%d:%d:force_original_aspect_ratio=decrease:force_divisible_by=2[ffgs];[fbgb][ffgs]overlay=(W-w)/2:(H-h)/2,setsar=1%s",
			in, W, H, W, H, W/4, H/4, W, H, W, H, out)
	case "facecam":
		c := *p.Cam
		// Hauteur de la caméra en haut : selon sa forme, entre 25 % et 45 % de l'image.
		camH := even(min(max(float64(W)*c.H*9/(c.W*16), ch*0.25), ch*0.45))
		gameH := H - camH
		return fmt.Sprintf("%ssplit[fcam][fgame];[fcam]crop=iw*%s:ih*%s:iw*%s:ih*%s,scale=%d:%d:force_original_aspect_ratio=increase,crop=%d:%d[fcamt];"+
			"[fgame]scale=%d:%d:force_original_aspect_ratio=increase:force_divisible_by=2,crop=%d:%d[fgameb];[fcamt][fgameb]vstack,setsar=1%s",
			in, num(c.W), num(c.H), num(c.X), num(c.Y), W, camH, W, camH, W, gameH, W, gameH, out)
	case "auto":
		// Le cadre se déplace selon les commandes de reframe.cmd (voir reframe.go).
		return fmt.Sprintf("%sscale=%d:%d:force_original_aspect_ratio=increase:force_divisible_by=2,sendcmd=f=%s,crop@rf=%d:%d:x=(iw-ow)/2:y=(ih-oh)/2,setsar=1%s", in, W, H, reframeFile, W, H, out)
	}
	return fmt.Sprintf("%sscale=%d:%d:force_original_aspect_ratio=increase:force_divisible_by=2,crop=%d:%d,setsar=1%s", in, W, H, W, H, out)
}

// voiceFilter : les filtres du son de la vidéo pour « Isoler la voix ».
func (p ExportPlan) voiceFilter() []string {
	if !p.Voice {
		return nil
	}
	return []string{"highpass=f=70", "arnndn=m=" + voiceFile + ":mix=0.95", "lowpass=f=14000", "dynaudnorm=f=250:g=15:p=0.9"}
}
