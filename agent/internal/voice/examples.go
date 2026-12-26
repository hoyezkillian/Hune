package voice

import "github.com/hoyezkillian/hune/agent/internal/i18n"

// examples : des phrases typiques, données à Whisper avant la vraie. Il s'attend alors à ces
// mots-là : sans elles, « mets un fond bleu » devient « mais un fond bleu ».
var examples = map[string]string{
	i18n.French: "Hune, ouvre Spotify et ferme Chrome. Mets un fond bleu et violet. Baisse Spotify. Mets Discord à 30 %. Prépare mon live War Thunder. " +
		"Montre la scène Pause. Range tout. Lance l’enregistrement. Coupe mon micro. Annule. Oui, vas-y.",
	i18n.English: "Hune, open Spotify and close Chrome. Set a blue and purple background. Turn Spotify down. Set Discord to 30%. Get my War Thunder stream ready. " +
		"Show the Pause scene. Tidy everything up. Start recording. Mute my mic. Cancel. Yes, go ahead.",
}
