package clips

// Lecture d'un message : fait-il partie d'un emballement, et de quel genre ?
// Le texte n'est jamais gardé, seulement ces comptes.

import (
	"regexp"
	"strings"
)

// bots : leurs messages automatiques ne disent rien de l'ambiance.
var bots = map[string]bool{"nightbot": true, "streamelements": true, "streamlabs": true, "moobot": true, "fossabot": true,
	"wizebot": true, "sery_bot": true, "soundalerts": true, "botrixofficial": true, "kofistreambot": true, "own3d": true}

// IsBot : ce compte est un robot de chat connu.
func IsBot(login string) bool { return bots[strings.ToLower(login)] }

var (
	laughRe    = regexp.MustCompile(`^(m+d+r+|p+t+d+r+|l+o+l+|lmf?ao+|x+d+|h?(ah|eh){2,}a?|(ha|he|hi){2,}h?|je?suismort|😂+|🤣+|:joy:)$`)
	hypeRe     = regexp.MustCompile(`^(gg+|w+o+w+|le+t'?s+|go{2,}|hy+pe+|bravo+|incroyable|insane|[ée]norme|masterclass|clean|propre|🔥+|👏+)$`)
	surpriseRe = regexp.MustCompile(`^(wtf+|omg+|oh?m+y+g+o+d+|quo+i+|he+i+n+|no{2,}n*|non{2,}|monkas|😱+|😮+|[?!]{2,}|jumpscare)$`)
	clipRe     = regexp.MustCompile(`^!?clip(p?ez|p?er|pe|s|ped|it|ça)?$`)
	greetRe    = regexp.MustCompile(`^(salut+|slt|bonjour|bjr|bonsoir|bsr|cou+cou+|cc|hello+|hey+|yo+|hi|bye+|ciao|a\+|bonne)$`)
)

type mood struct{ laugh, hype, surprise, clip bool }

// read classe un message. ok = false s'il ne compte pas (robot, commande, bonjour).
func read(user, text string) (md mood, ok bool) {
	words := strings.Fields(strings.ToLower(text))
	if len(words) == 0 || IsBot(user) {
		return md, false
	}
	first := strings.Trim(words[0], ".,!;:")
	if strings.HasPrefix(words[0], "!") && !clipRe.MatchString(first) && strings.Trim(words[0], "!") != "" {
		return md, false // commande de robot (!uptime…)
	}
	if greetRe.MatchString(first) && len(words) <= 4 {
		return md, false
	}
	for _, w := range words {
		t := strings.Trim(w, ".,;:!")
		if t == "" {
			t = w // « !!! » : que de la ponctuation
		}
		switch {
		case clipRe.MatchString(t):
			md.clip = true
		case laughRe.MatchString(t) || strings.Contains(t, "lul") || strings.Contains(t, "kekw"): // emotes de chaîne : keywozLUL
			md.laugh = true
		case hypeRe.MatchString(t) || strings.HasPrefix(t, "pog") || strings.HasSuffix(t, "pog") || strings.HasSuffix(t, "hype"):
			md.hype = true
		case len(words) <= 3 && surpriseRe.MatchString(t): // « quoi » au milieu d'une phrase n'a rien d'une surprise
			md.surprise = true
		}
	}
	return md, true
}
