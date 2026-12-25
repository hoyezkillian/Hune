// Commande winres : fabrique le fichier .syso qui donne au .exe Windows son icône et ses
// informations (nom, description, version), visibles dans l'Explorateur et le Gestionnaire
// des tâches. « go build » ajoute tout seul les fichiers .syso d'un dossier au binaire.
//
// Écrit avec la seule bibliothèque standard, pour ne dépendre d'aucun outil extérieur.
//
//	go run ./tools/winres -icons cmd/hune/winres -version v0.8.5 -out cmd/hune/rsrc_windows_amd64.syso
//
// Un .syso est un fichier objet COFF avec une section « .rsrc » : un arbre
// type → identifiant → langue, dont les feuilles pointent vers les données (icônes, version).
package main

import (
	"bytes"
	"encoding/binary"
	"flag"
	"fmt"
	"image/png"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf16"
)

const (
	rtIcon      = 3
	rtGroupIcon = 14
	rtVersion   = 16
	langFR      = 0x040C
)

// Resource : une ressource à mettre dans le .exe.
type Resource struct {
	Type, ID, Lang uint16
	Data           []byte
}

func main() {
	icons := flag.String("icons", "", "dossier des icônes ico-<taille>.png")
	version := flag.String("version", "dev", "version (ex. v0.8.5)")
	out := flag.String("out", "", "fichier .syso à écrire")
	flag.Parse()
	res, err := Build(*icons, *version)
	if err == nil {
		err = os.WriteFile(*out, COFF(res), 0o644)
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, "winres:", err)
		os.Exit(1)
	}
}

// Build lit les icônes PNG (une par taille) et prépare icônes + infos de version.
func Build(dir, version string) ([]Resource, error) {
	files, _ := filepath.Glob(filepath.Join(dir, "ico-*.png"))
	if len(files) == 0 {
		return nil, fmt.Errorf("aucune icône ico-<taille>.png dans %s", dir)
	}
	type icon struct {
		size int
		data []byte
	}
	var list []icon
	for _, f := range files {
		data, err := os.ReadFile(f)
		if err != nil {
			return nil, err
		}
		cfg, err := png.DecodeConfig(bytes.NewReader(data))
		if err != nil || cfg.Width != cfg.Height || cfg.Width > 256 {
			return nil, fmt.Errorf("%s : PNG carré de 256 px au plus attendu", f)
		}
		list = append(list, icon{cfg.Width, data})
	}
	slices.SortFunc(list, func(a, b icon) int { return b.size - a.size }) // la plus grande d'abord

	var res []Resource
	// Groupe d'icônes : l'en-tête d'un .ico, mais chaque image est désignée par son identifiant.
	var grp bytes.Buffer
	le(&grp, uint16(0), uint16(1), uint16(len(list)))
	for i, ic := range list {
		id := uint16(i + 1)
		res = append(res, Resource{rtIcon, id, langFR, ic.data}) // PNG accepté depuis Windows Vista
		w := uint8(ic.size)
		if ic.size == 256 {
			w = 0 // 0 veut dire 256
		}
		le(&grp, w, w, uint8(0), uint8(0), uint16(1), uint16(32), uint32(len(ic.data)), id)
	}
	res = append(res, Resource{rtGroupIcon, 1, langFR, grp.Bytes()})
	res = append(res, Resource{rtVersion, 1, langFR, VersionInfo(version)})
	return res, nil
}

var semver = regexp.MustCompile(`^v?(\d+)\.(\d+)\.(\d+)$`)

// VersionInfo construit la structure VS_VERSIONINFO (onglet « Détails » des propriétés).
func VersionInfo(version string) []byte {
	nums := [4]uint16{}
	if m := semver.FindStringSubmatch(version); m != nil {
		for i := range 3 {
			n, _ := strconv.Atoi(m[i+1])
			nums[i] = uint16(n)
		}
	}
	ms := uint32(nums[0])<<16 | uint32(nums[1])
	ls := uint32(nums[2])<<16 | uint32(nums[3])
	var fixed bytes.Buffer
	// VS_FIXEDFILEINFO : signature, version de la structure, versions, OS = Windows NT 32, type = application
	le(&fixed, uint32(0xFEEF04BD), uint32(0x00010000), ms, ls, ms, ls, uint32(0x3F), uint32(0), uint32(0x00040004), uint32(1), uint32(0), uint32(0), uint32(0))

	display := strings.TrimPrefix(version, "v")
	strs := [][2]string{
		{"CompanyName", "Hune"},
		{"FileDescription", "Hune"},
		{"FileVersion", display},
		{"InternalName", "hune"},
		{"LegalCopyright", "Hune, open source : github.com/hoyezkillian/hune"},
		{"OriginalFilename", "Hune.exe"},
		{"ProductName", "Hune"},
		{"ProductVersion", display},
	}
	var table [][]byte
	for _, kv := range strs {
		v := utf16z(kv[1])
		table = append(table, node(kv[0], v, uint16(len(v)/2), 1, nil))
	}
	stringFileInfo := node("StringFileInfo", nil, 0, 1, [][]byte{node("040c04b0", nil, 0, 1, table)})
	var tr bytes.Buffer
	le(&tr, uint16(langFR), uint16(1200)) // français, Unicode
	varFileInfo := node("VarFileInfo", nil, 0, 1, [][]byte{node("Translation", tr.Bytes(), 4, 0, nil)})
	return node("VS_VERSION_INFO", fixed.Bytes(), uint16(fixed.Len()), 0, [][]byte{stringFileInfo, varFileInfo})
}

// node : un bloc de VS_VERSIONINFO (longueur, longueur de la valeur, type, clé, valeur, enfants),
// chaque partie alignée sur 4 octets.
func node(key string, value []byte, valueLen, typ uint16, children [][]byte) []byte {
	var b bytes.Buffer
	le(&b, uint16(0), valueLen, typ)
	b.Write(utf16z(key))
	pad4(&b)
	b.Write(value)
	for _, c := range children {
		pad4(&b)
		b.Write(c)
	}
	out := b.Bytes()
	binary.LittleEndian.PutUint16(out, uint16(len(out)))
	return out
}

// COFF assemble le fichier objet : en-tête, une section .rsrc, ses relocations et un symbole.
func COFF(res []Resource) []byte {
	slices.SortFunc(res, func(a, b Resource) int {
		if a.Type != b.Type {
			return int(a.Type) - int(b.Type)
		}
		return int(a.ID) - int(b.ID)
	})
	var types []uint16
	byType := map[uint16][]Resource{}
	for _, r := range res {
		if _, ok := byType[r.Type]; !ok {
			types = append(types, r.Type)
		}
		byType[r.Type] = append(byType[r.Type], r)
	}

	// Tailles de l'arbre : un répertoire par niveau, puis les fiches de données.
	dirSize := func(n int) int { return 16 + 8*n }
	size := dirSize(len(types))
	for _, t := range types {
		size += dirSize(len(byType[t])) + len(byType[t])*dirSize(1)
	}
	entriesAt := size
	dataAt := entriesAt + 16*len(res)

	sec := make([]byte, dataAt)
	put := func(off int, vals ...any) {
		var b bytes.Buffer
		le(&b, vals...)
		copy(sec[off:], b.Bytes())
	}
	dir := func(off, n int) { put(off, uint32(0), uint32(0), uint16(0), uint16(0), uint16(0), uint16(n)) }

	var relocs []uint32
	var blobs bytes.Buffer
	dir(0, len(types))
	next := dirSize(len(types))
	entry := entriesAt
	for i, t := range types {
		rs := byType[t]
		put(16+8*i, uint32(t), uint32(next)|0x80000000)
		idDir := next
		dir(idDir, len(rs))
		next += dirSize(len(rs))
		for j, r := range rs {
			put(idDir+16+8*j, uint32(r.ID), uint32(next)|0x80000000)
			dir(next, 1)
			put(next+16, uint32(r.Lang), uint32(entry))
			next += dirSize(1)
			// fiche de données : position (corrigée par la relocation), taille, page de code
			for blobs.Len()%8 != 0 {
				blobs.WriteByte(0)
			}
			put(entry, uint32(dataAt+blobs.Len()), uint32(len(r.Data)), uint32(0), uint32(0))
			relocs = append(relocs, uint32(entry))
			blobs.Write(r.Data)
			entry += 16
		}
	}
	sec = append(sec, blobs.Bytes()...)
	for len(sec)%4 != 0 {
		sec = append(sec, 0)
	}

	const fileHeader, sectionHeader = 20, 40
	rawAt := fileHeader + sectionHeader
	relocAt := rawAt + len(sec)
	symAt := relocAt + 10*len(relocs)

	var o bytes.Buffer
	// IMAGE_FILE_HEADER : AMD64, 1 section, table des symboles (1 symbole)
	le(&o, uint16(0x8664), uint16(1), uint32(0), uint32(symAt), uint32(1), uint16(0), uint16(0))
	// IMAGE_SECTION_HEADER : .rsrc, données initialisées en lecture seule
	o.WriteString(".rsrc\x00\x00\x00")
	le(&o, uint32(0), uint32(0), uint32(len(sec)), uint32(rawAt), uint32(relocAt), uint32(0), uint16(len(relocs)), uint16(0), uint32(0x40000040))
	o.Write(sec)
	for _, r := range relocs {
		le(&o, r, uint32(0), uint16(3)) // IMAGE_REL_AMD64_ADDR32NB : ajoute l'adresse de la section
	}
	// symbole « .rsrc » (section 1, classe statique), puis table de chaînes vide
	o.WriteString(".rsrc\x00\x00\x00")
	le(&o, uint32(0), uint16(1), uint16(0), uint8(3), uint8(0), uint32(4))
	return o.Bytes()
}

func le(b *bytes.Buffer, vals ...any) {
	for _, v := range vals {
		_ = binary.Write(b, binary.LittleEndian, v)
	}
}

func pad4(b *bytes.Buffer) {
	for b.Len()%4 != 0 {
		b.WriteByte(0)
	}
}

func utf16z(s string) []byte {
	var b bytes.Buffer
	for _, u := range utf16.Encode([]rune(s)) {
		le(&b, u)
	}
	le(&b, uint16(0))
	return b.Bytes()
}
