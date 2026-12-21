package editor

// Recadrage automatique (format vertical, cadrage "auto"). Avant l'export, ffmpeg sort les
// morceaux gardés en toute petite taille (96 × 54, en gris, 4 images par seconde). Pour
// chaque image, on regarde quelles colonnes ont changé depuis la précédente : là où ça
// bouge, il y a l'action. Le centre du cadre suit ce point, lissé pour éviter les à-coups,
// et les positions sont écrites dans reframe.cmd, que le filtre sendcmd lit pendant l'export.

import (
	"bufio"
	"context"
	"fmt"
	"io"
	"math"
	"os/exec"
	"strings"
)

const (
	reframeFile = "reframe.cmd"
	rfW, rfH    = 96, 54
	rfFPS       = 4.0
)

// reframeArgs : la commande ffmpeg qui sort les petites images brutes sur la sortie standard.
func reframeArgs(src string, segs []Segment) []string {
	args := []string{"-hide_banner", "-nostats", "-loglevel", "error"}
	for _, s := range segs {
		args = append(args, "-ss", num(s.Start), "-t", num(s.End-s.Start), "-an", "-i", src)
	}
	var f strings.Builder
	for i := range segs {
		fmt.Fprintf(&f, "[%d:v:0]setpts=PTS-STARTPTS,fps=%g,scale=%d:%d,format=gray[r%d];", i, rfFPS, rfW, rfH, i)
	}
	for i := range segs {
		fmt.Fprintf(&f, "[r%d]", i)
	}
	fmt.Fprintf(&f, "concat=n=%d:v=1:a=0[r]", len(segs))
	return append(args, "-filter_complex", f.String(), "-map", "[r]", "-f", "rawvideo", "-pix_fmt", "gray", "pipe:1")
}

// motionTargets : pour chaque image, où est l'action (0 = bord gauche, 1 = bord droit).
// Quand presque rien ne bouge, on garde la position précédente.
func motionTargets(frames [][]byte) []float64 {
	out := make([]float64, len(frames))
	last := 0.5
	for i, fr := range frames {
		if i == 0 {
			out[i] = last
			continue
		}
		prev := frames[i-1]
		var sum, weighted float64
		for x := range rfW {
			col := 0.0
			for y := range rfH {
				d := math.Abs(float64(fr[y*rfW+x]) - float64(prev[y*rfW+x]))
				if d > 12 { // en dessous : bruit de compression
					col += d
				}
			}
			sum += col
			weighted += col * (float64(x) + 0.5) / rfW
		}
		if sum > 1500 {
			last = weighted / sum
		}
		out[i] = last
	}
	return out
}

// smoothPath lisse la trajectoire : moyenne glissante sur ~2 s puis vitesse limitée.
// Les changements de morceau (coupes) repartent de zéro, sans glissement.
func smoothPath(targets []float64, starts map[int]bool) []float64 {
	n := len(targets)
	avg := make([]float64, n)
	const half = 4 // 4 images de chaque côté = 2 s
	for i := range n {
		s, c := 0.0, 0.0
		for k := i - half; k <= i+half; k++ {
			if k < 0 || k >= n || crossesCut(i, k, starts) {
				continue
			}
			s += targets[k]
			c++
		}
		avg[i] = s / c
	}
	out := make([]float64, n)
	const maxStep = 0.05 // au plus 5 % de la largeur par quart de seconde
	for i := range n {
		if i == 0 || starts[i] {
			out[i] = avg[i]
			continue
		}
		out[i] = out[i-1] + math.Max(-maxStep, math.Min(maxStep, avg[i]-out[i-1]))
	}
	return out
}

func crossesCut(i, k int, starts map[int]bool) bool {
	lo, hi := min(i, k), max(i, k)
	for j := lo + 1; j <= hi; j++ {
		if starts[j] {
			return true
		}
	}
	return false
}

// reframeCmds écrit les commandes de sendcmd : à chaque instant du montage, la position du
// cadre, en part de la marge (iw-ow). Le calcul suppose une source 16:9 (Twitch, OBS).
func (p ExportPlan) reframeCmds(path []float64) string {
	cw, ch := p.canvas()
	iw := ch * 16 / 9 // largeur de la source mise à la hauteur de l'image finale
	offsets := p.offsets()
	var b strings.Builder
	frame := 0
	for k, s := range p.Segments {
		count := int(math.Ceil((s.End - s.Start) * rfFPS))
		for i := 0; i < count && frame < len(path); i, frame = i+1, frame+1 {
			f := (path[frame]*iw - cw/2) / (iw - cw)
			f = math.Max(0, math.Min(1, f))
			fmt.Fprintf(&b, "%s crop@rf x (iw-ow)*%.4f;\n", num(offsets[k]+float64(i)/rfFPS), f)
		}
	}
	return b.String()
}

// analyzeMotion lance ffmpeg et lit les petites images une par une.
func analyzeMotion(ctx context.Context, ffmpeg, src string, segs []Segment) ([][]byte, map[int]bool, error) {
	cmd := exec.CommandContext(ctx, ffmpeg, reframeArgs(src, segs)...)
	hideWindow(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, nil, err
	}
	var tail tailBuffer
	cmd.Stderr = &tail
	if err := cmd.Start(); err != nil {
		return nil, nil, err
	}
	r := bufio.NewReaderSize(stdout, 1<<16)
	var frames [][]byte
	for len(frames) < 4*3600*int(rfFPS) { // 4 h au plus
		fr := make([]byte, rfW*rfH)
		if _, err := io.ReadFull(r, fr); err != nil {
			break
		}
		frames = append(frames, fr)
	}
	_, _ = io.Copy(io.Discard, stdout)
	if err := cmd.Wait(); err != nil {
		if msg := tail.last(); msg != "" {
			return nil, nil, fmt.Errorf("analyse de l'image : %s", msg)
		}
		return nil, nil, err
	}
	// Début de chaque morceau, en numéro d'image.
	starts := map[int]bool{}
	at := 0
	for _, s := range segs {
		starts[at] = true
		at += int(math.Ceil((s.End - s.Start) * rfFPS))
	}
	return frames, starts, nil
}
