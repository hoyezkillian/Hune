import { useCallback, useEffect, useRef, useState } from 'react'
import { isLive, watchObsVideo } from '../../core/api'
import { onScreen } from './useShots'

const key = 'hune-obs-video'
const isObs = (label: string) => /obs.*virtual/i.test(label)
// Le navigateur n'ouvre une caméra que sur ce PC (localhost), et OBS doit y être aussi.
const possible = isLive && !!navigator.mediaDevices && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

export interface ObsVideo {
  /** À poser sur la balise <video> */
  attach: (el: HTMLVideoElement | null) => void
  playing: boolean
}

/** Le cadre de l'aperçu est à l'écran : page ouverte, bon onglet, et pas plus haut ou plus bas. */
function watched(v: HTMLVideoElement | null) {
  const frame = v?.parentElement ?? null
  const box = frame?.getBoundingClientRect()
  return onScreen(frame) && !!box && box.bottom > 0 && box.top < window.innerHeight
}

const quality = (streaming: boolean): MediaTrackConstraints =>
  // En live, 30 images par seconde suffisent : le reste du PC est pour le jeu.
  ({ width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: streaming ? 30 : 60 } })

/** Ouvre la caméra virtuelle d'OBS, jamais une autre. */
async function openCamera(streaming: boolean): Promise<MediaStream> {
  const find = async () => (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'videoinput' && isObs(d.label))
  let camera = await find()
  if (!camera) {
    // Le nom des caméras reste caché tant que l'accès n'est pas donné : on le demande, puis on choisit.
    const any = await navigator.mediaDevices.getUserMedia({ video: quality(streaming) })
    if (isObs(any.getVideoTracks()[0].label)) return any
    any.getTracks().forEach((t) => t.stop())
    camera = await find()
  }
  if (!camera) throw new DOMException('', 'NotFoundError')
  return navigator.mediaDevices.getUserMedia({ video: { ...quality(streaming), deviceId: { exact: camera.deviceId } } })
}

const reasons: Record<string, string> = {
  NotAllowedError: 'L’accès à la caméra est bloqué. Autorise-le avec l’icône à gauche de l’adresse, ou dans Windows : Paramètres › Confidentialité › Caméra.',
  NotFoundError: 'La caméra virtuelle d’OBS est introuvable. Réinstalle OBS en gardant l’option « Caméra virtuelle ».',
  NotReadableError: 'La caméra virtuelle d’OBS ne répond pas. Ferme OBS, relance-le, puis réessaie.',
}

/** La vraie vidéo d'OBS, une fois l'accès donné. Coupée dès qu'on ne la regarde plus. */
export function useObsVideo(available: boolean, streaming: boolean) {
  const [on, setOn] = useState(false)
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const el = useRef<HTMLVideoElement | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const usable = possible && available

  const attach = useCallback((v: HTMLVideoElement | null) => {
    el.current = v
    if (v && stream.current) {
      v.srcObject = stream.current
      v.play().catch(() => {})
    }
  }, [])

  // Déjà acceptée une autre fois : elle repart toute seule, sans rien redemander.
  useEffect(() => {
    if (!usable || localStorage.getItem(key) !== 'on') return
    let cancelled = false
    navigator.permissions?.query({ name: 'camera' as PermissionName })
      .then((p) => { if (!cancelled && p.state === 'granted') setOn(true) }).catch(() => {})
    return () => { cancelled = true }
  }, [usable])

  useEffect(() => {
    if (!on || !usable) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    let asked = 0 // dernier « je regarde » envoyé à Hune
    const close = () => {
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = null
      if (el.current) el.current.srcObject = null
      setPlaying(false)
    }
    async function tick() {
      let wait = 500
      try {
        if (!watched(el.current)) close()
        else if (Date.now() - asked > 10_000 || !stream.current) {
          const { busy } = await watchObsVideo()
          asked = Date.now()
          if (busy) { // OBS peine en live : retour aux images, plus légères
            close()
            wait = 15_000
          } else if (!cancelled && !stream.current?.active) {
            const s = await openCamera(streaming)
            if (cancelled) return s.getTracks().forEach((t) => t.stop())
            stream.current = s
            if (el.current) {
              el.current.srcObject = s
              await el.current.play().catch(() => {})
            }
            localStorage.setItem(key, 'on')
            setError('')
            setPlaying(true)
          }
        }
      } catch (e) {
        if (cancelled) return
        close()
        setError(reasons[(e as Error).name] ?? (e as Error).message)
        setOn(false)
        return
      }
      if (!cancelled) timer = setTimeout(tick, wait)
    }
    tick()
    return () => { cancelled = true; clearTimeout(timer); close() }
  }, [on, usable, streaming])

  return {
    attach, playing, error, on,
    offered: usable && !on,
    turnOn: () => { setError(''); setOn(true) },
    turnOff: () => { localStorage.setItem(key, 'off'); setOn(false) },
  }
}
