// Les petites scènes de la visite de l'Assistant : à gauche la hune, en haut la demande, dessous ce
// qu'elle fait. Mêmes règles que `scenes.tsx` (SVG 300 × 116, une image par instant).
import type { AssistantStopId } from './assistantTour'
import { Asked, Bell, Box, Check, Cursor, Glass, Hune, Mic, Pad, Play, Win } from './sceneParts'
import type { Scene } from './scenes'
import { at, seen } from './sceneStyle'

const blue = 'oklch(.5 .16 262)'
const violet = 'oklch(.5 .17 305)'

export const assistantScenes: Record<AssistantStopId, Scene> = {
  'ask-apps': {
    steps: 4,
    draw: (s) => (
      <>
        <Asked s={s} happy={s >= 3} w={176}>Ouvre Spotify, ferme Discord</Asked>
        <g style={{ ...at(92, s >= 2 ? 52 : 46), ...seen(s === 1), transitionDelay: s === 1 ? '.35s' : '0s' }}><Win w={92} h={58} /><text x={12} y={48}>Discord</text></g>
        <g style={{ ...at(196, s >= 3 ? 46 : 56), ...seen(s >= 3) }}><Win w={92} h={58} /><g style={at(68, 37, .8)}><Play /></g><text x={12} y={48}>Spotify</text></g>
      </>
    ),
  },
  'ask-web': {
    steps: 4,
    draw: (s) => (
      <>
        <Asked s={s} happy={s >= 3} w={152}>Cherche des crêpes</Asked>
        <g style={{ ...at(92, s >= 2 ? 42 : 52), ...seen(s >= 2) }}>
          <Box x={0} y={0} w={196} h={64} r={8} />
          <Box x={10} y={8} w={176} h={18} r={9} c="s-soft" />
          <g style={at(18, 11, .8)}><Glass /></g>
          <text x={36} y={21}>crêpes</text>
        </g>
        {[0, 1].map((i) => (
          <g key={i} style={{ ...at(104, 76 + i * 14), ...seen(s >= 3), transitionDelay: `${i * .25}s` }}><Box x={0} y={0} w={14} h={9} r={2} c="s-on" /><Box x={20} y={2} w={130 - i * 34} h={5} r={2.5} c="s-soft" /></g>
        ))}
      </>
    ),
  },
  'ask-tuto': {
    steps: 5,
    draw: (s) => (
      <>
        <Asked s={s} happy={s >= 4} w={140}>Aide-moi sur ce boss</Asked>
        {[0, 1, 2].map((i) => (
          <g key={i} style={{ ...at(s >= 3 ? 92 : 92 + i * 67, 46), ...seen(s === 2) }}><Box x={0} y={0} w={60} h={40} r={6} /><g style={at(25, 13)}><Play /></g></g>
        ))}
        <g style={{ ...at(92, 42), ...seen(s >= 3) }}>
          <Box x={0} y={0} w={196} h={64} r={8} />
          {[0, 1, 2].map((i) => (
            <g key={i} style={{ ...at(12, 12 + i * 17), ...seen(s >= 4 || i === 0, .25) }}><text x={0} y={9}>{i + 1}</text><Box x={16} y={2} w={150 - i * 26} h={6} r={3} c="s-soft" /></g>
          ))}
        </g>
      </>
    ),
  },
  'ask-evening': {
    steps: 5,
    draw: (s) => (
      <>
        <Asked s={s} happy={s >= 4} w={134}>Organise ma soirée</Asked>
        {[0, 1, 2].map((i) => (
          <g key={i} style={{ ...at(s >= i + 2 ? 92 : 104, 40 + i * 23), ...seen(s >= i + 2) }}>
            <Box x={0} y={0} w={196} h={20} r={6} c={i === 0 ? 's-on' : 's-box'} />
            <text className={i === 0 ? 's-on-text' : 's-dim'} x={11} y={14}>{i === 0 ? '20:00' : i === 1 ? '21:45' : '22:00'}</text>
            <text className={i === 0 ? 's-on-text' : ''} x={56} y={14}>{i === 0 ? 'Mon jeu' : i === 1 ? 'Pause' : 'Un film'}</text>
          </g>
        ))}
      </>
    ),
  },
  'ask-remind': {
    steps: 5,
    draw: (s) => (
      <>
        <Asked s={s} happy={s >= 4} w={134}>Rappelle-moi à 20 h</Asked>
        <g style={{ ...at(92, 42), ...seen(s >= 1), transitionDelay: s === 1 ? '.35s' : '0s' }}>
          <Box x={0} y={0} w={196} h={64} r={8} />
          <g style={{ ...at(18, 20), ...seen(s < 4, .35) }}><Pad /></g>
          <text className="s-mid" x={171} y={16}>{s >= 3 ? '20:00' : s === 2 ? '19:59' : '18:30'}</text>
        </g>
        <g style={{ ...at(168, s >= 4 ? 66 : 80), ...seen(s >= 4) }}>
          <Box x={0} y={0} w={114} h={34} r={7} c="s-on" />
          <g style={at(10, 9)}><Bell /></g>
          <text className="s-on-text" x={32} y={21}>Lancer le live</text>
        </g>
      </>
    ),
  },
  'ask-live': {
    steps: 5,
    draw: (s) => (
      <>
        <Asked s={s} happy={s >= 4} w={124}>Prépare mon live</Asked>
        {[0, 1, 2].map((i) => (
          <g key={i} style={{ ...at(92, 40 + i * 23), ...seen(s >= 1), transitionDelay: s === 1 ? '.35s' : '0s' }}>
            <Box x={0} y={0} w={196} h={20} r={6} />
            <text x={11} y={14}>{i === 0 ? 'Titre' : i === 1 ? 'Jeu' : 'Première scène'}</text>
            <g style={{ ...at(174, 6), ...seen(s >= i + 2) }}><Check /></g>
          </g>
        ))}
      </>
    ),
  },
  'ask-look': {
    steps: 4,
    draw: (s) => (
      <>
        <Asked s={s} happy={s >= 3} w={150}>Un fond bleu et violet</Asked>
        <g style={{ ...at(92, 42), ...seen(s >= 1), transitionDelay: s === 1 ? '.35s' : '0s' }}>
          <Box x={0} y={0} w={196} h={64} r={8} />
          <defs><linearGradient id="s-look"><stop offset="0" stopColor={blue} /><stop offset="1" stopColor={violet} /></linearGradient></defs>
          <g style={seen(s >= 2)}><rect x={0} y={0} width={196} height={64} rx={8} style={{ fill: 'url(#s-look)' }} /></g>
          <Box x={10} y={10} w={34} h={44} r={5} c="s-soft" />
          {[0, 1, 2].map((i) => <Box key={i} x={54 + i * 46} y={10} w={38} h={44} r={5} />)}
        </g>
      </>
    ),
  },
  'ask-voice': {
    steps: 5,
    draw: (s) => (
      <>
        <g style={at(14, 26, .95)}><Hune happy={s >= 4} /></g>
        <path className="s-dash" d="M8 95H80" />
        <Box x={92} y={40} w={196} h={36} r={11} />
        <Box x={256} y={45} w={26} h={26} r={8} c={s === 2 ? 's-on' : 's-soft'} />
        <g style={{ ...at(262, 50), ...seen(s !== 2) }}><Mic /></g>
        <g style={{ ...at(262, 50), ...seen(s === 2) }}><Mic off /></g>
        {[10, 18, 26, 14, 22, 12, 20, 9].map((h, i) => (
          <g key={i} style={{ ...seen(s === 2), transitionDelay: s === 2 ? `${i * .08}s` : '0s' }}><Box x={108 + i * 11} y={58 - h / 2} w={5} h={h} r={2.5} c="s-on" /></g>
        ))}
        <g style={seen(s >= 3)}><text x={106} y={62}>Range tout</text></g>
        <g style={seen(s < 3)}><Cursor x={s >= 1 ? 270 : 214} y={s >= 1 ? 62 : 90} click={s === 2 && 1} /></g>
      </>
    ),
  },
  'ask-more': {
    steps: 5,
    draw: (s) => (
      <>
        <g style={at(14, 26, .95)}><Hune happy={s >= 4} /></g>
        <path className="s-dash" d="M8 95H80" />
        {[0, 1, 2, 3].map((i) => {
          const on = s >= i + 1
          return (
            <g key={i} style={at(92 + (i % 2) * 100, 14 + Math.floor(i / 2) * 47)}>
              <Box x={0} y={0} w={94} h={40} r={9} c={on ? 's-on' : 's-box'} />
              <text className={`s-mid ${on ? 's-on-text' : ''}`} x={47} y={24}>{i === 0 ? 'Ranger' : i === 1 ? 'Noter' : i === 2 ? 'Le son' : 'Nettoyer'}</text>
            </g>
          )
        })}
      </>
    ),
  },
}
