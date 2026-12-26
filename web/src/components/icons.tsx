// Petites icônes au trait (style Hermes / Lucide), dessinées en SVG pour n'ajouter aucune dépendance.
const base = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }

export const IconGrid = () => <svg {...base}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>
export const IconShield = () => <svg {...base}><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" /><path d="m9 12 2 2 4-4" /></svg>
export const IconServer = () => <svg {...base}><rect x="3" y="4" width="18" height="7" rx="1.5" /><rect x="3" y="13" width="18" height="7" rx="1.5" /><path d="M7 7.5h.01M7 16.5h.01" /></svg>
export const IconTwitch = () => <svg {...base}><path d="M5 3h15v11l-4 4h-4l-3 3v-3H5V3Z" /><path d="M11 8v4M15 8v4" /></svg>
export const IconGamepad = () => <svg {...base}><path d="M7 9v4M5 11h4M15 10h.01M18 12h.01" /><path d="M17.3 6H6.7A4 4 0 0 0 3 9.6l-.7 6A2.5 2.5 0 0 0 6.8 17l2-2h6.4l2 2a2.5 2.5 0 0 0 4.5-1.4l-.7-6A4 4 0 0 0 17.3 6Z" /></svg>
export const IconSun = () => <svg {...base}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
export const IconMoon = () => <svg {...base}><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></svg>
export const IconHome = () => <svg {...base}><path d="m3 11 9-7 9 7" /><path d="M5 10v10h14V10" /></svg>
export const IconSliders = () => <svg {...base}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></svg>
export const IconLock = () => <svg {...base}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
export const IconDownload = () => <svg {...base}><path d="M12 3v12M7 10l5 5 5-5M4 21h16" /></svg>
export const IconGithub = () => <svg {...base}><path d="M9 19c-4 1.5-4-2-6-2.5M15 21v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1-.3-3.4 1.3a11.6 11.6 0 0 0-6 0C6.8 2.8 5.8 3.1 5.8 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4.4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21" /></svg>
export const IconPencil = () => <svg {...base}><path d="M4 20h4L19 9l-4-4L4 16v4Z" /><path d="m13.5 6.5 4 4" /></svg>
export const IconArrowUp = () => <svg {...base}><path d="M12 19V5M6 11l6-6 6 6" /></svg>
export const IconArrowDown = () => <svg {...base}><path d="M12 5v14M6 13l6 6 6-6" /></svg>
export const IconMenuHide = () => <svg {...base}><path d="M19 12H8M13 7l-5 5 5 5M4 5v14" /></svg>
export const IconMenuShow = () => <svg {...base}><path d="M4 12h11M10 7l5 5-5 5M20 5v14" /></svg>
export const IconChevron = () => <svg {...base}><path d="m6 9 6 6 6-6" /></svg>
export const IconDisk = () => <svg {...base}><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6" /><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" /></svg>
export const IconBolt = () => <svg {...base}><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
export const IconArchive = () => <svg {...base}><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10h14V9M10 13h4" /></svg>
export const IconHelp = () => <svg {...base}><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01" /></svg>
/** La hune du logo, au trait */
export const IconBell = () => <svg {...base}><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7Z" /><path d="M10 20.5h4" /></svg>
export const IconLink = () => <svg {...base}><path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7" /><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17" /></svg>
export const IconKeyboard = () => <svg {...base}><rect x="2.5" y="6" width="19" height="12" rx="2" /><path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M8 14h8" /></svg>
export const IconLookout = () => <svg {...base}><path d="M12 3v3.5M3.5 8h17l-3.2 6H6.7L3.5 8ZM12 16v5" /></svg>
export const IconSearch = () => <svg {...base}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
export const IconGear = () => <svg {...base}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" /></svg>
export const IconWrench = () => <svg {...base}><path d="M14.7 6.3a4.5 4.5 0 0 1 5.6-1.6l-3 3 .3 2.7 2.7.3 .9-.9a4.5 4.5 0 0 1-6.1 4.9L8 21.8a2.1 2.1 0 0 1-3-3l7-7.1a4.5 4.5 0 0 1 2.7-5.4Z" /></svg>
export const IconBroom = () => <svg {...base}><path d="M20 3 12.5 11M9 9.5l5.5 5.5M9 9.5C6 10 4 12.5 3 18c4 2 7 2.5 9 2 1.5-1.5 2.5-3 2.5-5M7 15.5 5.5 18.8M10.5 16.5 9 20.2" /></svg>
export const IconBriefcase = () => <svg {...base}><rect x="3" y="7" width="18" height="13" rx="2" /><path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M3 12.5h18M12 11.5v2" /></svg>
export const IconScissors = () => <svg {...base}><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M8.1 8.1 20 20M8.1 15.9 20 4" /></svg>
export const IconGrip = () => <svg {...base} strokeWidth={2.6}><path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" /></svg>
export const IconClose = () => <svg {...base}><path d="M6 6l12 12M18 6 6 18" /></svg>
export const IconSend = () => <svg {...base}><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" /></svg>
export const IconPlus = () => <svg {...base}><path d="M12 5v14M5 12h14" /></svg>
// Icônes au choix dans « Personnaliser le menu »
export const IconStar = () => <svg {...base}><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9L12 3Z" /></svg>
export const IconHeart = () => <svg {...base}><path d="M12 20s-8-4.7-8-10.6A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.4C20 15.3 12 20 12 20Z" /></svg>
export const IconFolder = () => <svg {...base}><path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2.5 3h8A1.5 1.5 0 0 1 21 9.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-11Z" /></svg>
export const IconMusic = () => <svg {...base}><path d="M9 18V5l11-2v13" /><circle cx="6.5" cy="18" r="2.5" /><circle cx="17.5" cy="16" r="2.5" /></svg>
export const IconCamera = () => <svg {...base}><rect x="3" y="7" width="13" height="11" rx="2" /><path d="m16 11 5-3v9l-5-3" /></svg>
export const IconChat = () => <svg {...base}><path d="M4 5h16v11H11l-4 4v-4H4V5Z" /><path d="M8 9h8M8 12.5h5" /></svg>
export const IconRocket = () => <svg {...base}><path d="M9 15c0-6 4-11 11-11 0 7-5 11-11 11Zm0 0-3-3 2.5-3.5M9 15l3 3 3.5-2.5M7 17l-3 3" /><circle cx="14.5" cy="9.5" r="1.4" /></svg>
export const IconCup = () => <svg {...base}><path d="M5 9h12v6a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5V9ZM17 10h1.5a2.5 2.5 0 0 1 0 5H17M9 3v2.5M13 3v2.5" /></svg>
export const IconEye = () => <svg {...base}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>
export const IconEyeOff = () => <svg {...base}><path d="M9.5 5.8A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.4M6 7.5A16 16 0 0 0 2.5 12S6 18.5 12 18.5a9 9 0 0 0 4.200-1M4 4l16 16" /></svg>
