import type { ObsKind } from '../../core/types'

const base = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

const paths: Record<ObsKind, string> = {
  screen: 'M3 4h18v12H3zM9 20h6M12 16v4',
  game: 'M7 9v4M5 11h4M15 10h.01M18 12h.01M17.3 6H6.7A4 4 0 0 0 3 9.6l-.7 6A2.5 2.5 0 0 0 6.8 17l2-2h6.4l2 2a2.5 2.5 0 0 0 4.5-1.4l-.7-6A4 4 0 0 0 17.3 6Z',
  window: 'M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01',
  webcam: 'M12 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM8 21h8M12 17v4',
  chat: 'M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5',
  challenge: 'M7 4h10v5a5 5 0 0 1-10 0zM7 5H4c0 3 1 5 3.5 5.5M17 5h3c0 3-1 5-3.5 5.5M12 14v6M8 20h8',
  text: 'M5 6V4h14v2M12 4v16M9 20h6',
  image: 'M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 5M15.5 9h.01',
  web: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  color: 'M4 4h16v16H4z',
  media: 'M4 5h16v14H4zM10 9l5 3-5 3z',
  audio: 'M4 10v4h4l5 4V6L8 10zM17 9a4 4 0 0 1 0 6',
  scene: 'M3 7h14v12H3zM7 7V3h14v12h-4',
  group: 'M3 3h8v8H3zM13 13h8v8h-8zM13 3h8v8h-8zM3 13h8v8H3z',
  other: 'M4 4h16v16H4zM12 8v5M12 16h.01',
}

export const KindIcon = ({ kind }: { kind: ObsKind }) => <svg {...base}><path d={paths[kind] ?? paths.other} /></svg>
export const IconCross = () => <svg {...base}><path d="M6 6l12 12M18 6 6 18" /></svg>
export const IconChat = () => <svg {...base}><path d="M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5" /></svg>
export const IconExpand = () => <svg {...base}><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7" /></svg>
export const IconEye = ({ off }: { off?: boolean }) => (
  <svg {...base}><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{off && <path d="M4 20 20 4" />}</svg>
)
export const IconMic = ({ off }: { off?: boolean }) => (
  <svg {...base}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />{off && <path d="M4 20 20 4" />}</svg>
)
export const IconSpeaker = ({ off }: { off?: boolean }) => (
  <svg {...base}><path d="M4 10v4h4l5 4V6L8 10z" />{off ? <path d="m17 9 5 6M22 9l-5 6" /> : <path d="M17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11" />}</svg>
)
