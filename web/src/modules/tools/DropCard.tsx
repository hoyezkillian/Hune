// « Dépose un fichier » : Hune regarde ce que c'est et propose seulement ce qui va avec.
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { IconArrowDown, IconArrowUp, IconClose } from '../../components/icons'
import { Card } from '../../components/ui'
import { convertFile, isLive, makePdf, saveToolImage, sendToolFile } from '../../core/api'
import { accept, acceptAll, fileSize, fitsAlready, kindOf, limits, moveItem, stem, toolLabel, toolsFor, type ToolId } from './files'
import { convertImage, download, shrinkImage, type ImageFormat } from './images'

interface Item { key: number; file: File }
let nextKey = 0

const ideas: { tool: ToolId; label: string; accept: string }[] = [
  { tool: 'discord', label: 'Alléger une vidéo pour Discord', accept: accept('video') },
  { tool: 'mp4', label: 'Convertir une vidéo', accept: accept('video') },
  { tool: 'mp3', label: 'Garder le son d’une vidéo', accept: accept('video', 'audio') },
  { tool: 'jpg', label: 'Convertir des photos d’iPhone', accept: accept('heic', 'image') },
  { tool: 'pdf', label: 'Assembler des PDF ou des images', accept: accept('pdf', 'image', 'heic') },
  { tool: 'pages', label: 'Garder des pages d’un PDF', accept: accept('pdf') },
]

const limitKey = 'hune-discord-limit'
const savedLimit = () => {
  try { return limits.find((l) => String(l.mb) === localStorage.getItem(limitKey))?.mb ?? 20 } catch { return 20 }
}

export function DropCard({ onStarted }: { onStarted: () => void }) {
  const [items, setItems] = useState<Item[]>([])
  const [over, setOver] = useState(false)
  const [wish, setWish] = useState<ToolId | null>(null) // outil choisi avant le fichier : mis en avant
  const [limit, setLimit] = useState<number>(savedLimit)
  const [pages, setPages] = useState('')
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [dragged, setDragged] = useState<number | null>(null) // fichier déplacé dans la liste
  const picker = useRef<HTMLInputElement>(null)

  const add = (files: FileList | File[]) => {
    const list = [...files]
    const known = list.filter((f) => kindOf(f.name))
    setMsg(known.length < list.length ? { ok: false, text: `Hune ne sait pas lire « ${list.find((f) => !kindOf(f.name))!.name} ».` } : null)
    setItems((old) => [...old, ...known.map((file) => ({ key: nextKey++, file }))])
  }

  const locked = busy !== ''
  // Ctrl+V : une image copiée (capture d'écran…) se dépose comme un fichier.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (locked || !e.clipboardData?.files.length) return
      e.preventDefault()
      add(e.clipboardData.files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [locked])

  // Fichier lâché à côté de la zone : sans ça, le navigateur quitterait Hune pour l'ouvrir.
  useEffect(() => {
    const stop = (e: globalThis.DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault() }
    window.addEventListener('dragover', stop)
    window.addEventListener('drop', stop)
    return () => { window.removeEventListener('dragover', stop); window.removeEventListener('drop', stop) }
  }, [])

  const pick = (types: string, tool: ToolId | null) => {
    setWish(tool)
    if (!picker.current) return
    picker.current.accept = types
    picker.current.click()
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    if (!locked && dragged === null) add(e.dataTransfer.files)
  }

  const tools = toolsFor(items.map((i) => i.file.name))
  const main = wish && tools.includes(wish) ? wish : tools[0]
  const needsPages = tools.includes('pages')
  const showLimit = tools.includes('discord')

  const send = (file: Blob, name: string, n: number, total: number) =>
    sendToolFile(file, name, (p) => setBusy(`Lecture du fichier${total > 1 ? ` ${n + 1} sur ${total}` : ''}… ${Math.round(p * 100)} %`))

  async function run(tool: ToolId) {
    setMsg(null)
    setBusy('Un instant…')
    const total = items.length
    const light: string[] = []
    const failed: { item: Item; why: string }[] = []
    let started = 0
    try {
      if (tool === 'pdf' || tool === 'pages') {
        if (!isLive) throw new Error('Les PDF demandent l’application (.exe). Ici, essaie avec une image.')
        const ids: string[] = []
        for (const [n, { file }] of items.entries()) {
          // Une photo JPG est redessinée à l'endroit ; les formats rares deviennent du JPG.
          const image = kindOf(file.name) === 'image' && !/\.png$/i.test(file.name) ? await convertImage(file, 'jpg') : { blob: file as Blob, name: file.name }
          ids.push(await send(image.blob, image.name, n, total))
        }
        await makePdf(ids, tool === 'pages' ? pages : '')
        started = total
      } else {
        for (const [n, item] of items.entries()) {
          const { file } = item
          try {
            if (tool === 'discord' && fitsAlready(file.size, limit)) {
              light.push(file.name)
              continue
            }
            if (kindOf(file.name) === 'image') {
              const { blob, name } = tool === 'discord' ? await shrinkImage(file, limit) : await convertImage(file, tool as ImageFormat)
              if (isLive) await saveToolImage(blob, name, tool === 'discord' ? 'discord' : 'image')
              else download(blob, name)
            } else {
              if (!isLive) throw new Error('Demande l’application (.exe). Ici, essaie avec une image.')
              await convertFile(await send(file, file.name, n, total), tool, limit)
            }
            started++
          } catch (e) {
            failed.push({ item, why: (e as Error).message })
          }
        }
      }
      setItems(failed.map((f) => f.item)) // ce qui n'est pas passé reste là, pour réessayer
      const parts: string[] = []
      if (failed.length > 0) parts.push(`« ${failed[0].item.file.name} » : ${failed[0].why}`)
      if (light.length > 0) parts.push(`${light.length > 1 ? `${light.length} fichiers font` : `« ${light[0]} » fait`} déjà moins de ${limit} Mo : envoie-${light.length > 1 ? 'les' : 'le'} directement sur Discord.`)
      if (started > 0) parts.push(isLive ? 'C’est parti : suis l’avancement juste en dessous.' : 'Terminé : ton navigateur l’a enregistré.')
      setMsg({ ok: failed.length === 0, text: parts.join(' ') })
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message })
    } finally {
      setBusy('')
      setWish(null)
      onStarted()
    }
  }

  const swap = (from: number, to: number) => setItems((l) => moveItem(l, from, to))
  const ordered = items.length > 1 && tools.includes('pdf')

  return (
    <Card title="Dépose un fichier" anchor="drop">
      <input ref={picker} type="file" multiple hidden onChange={(e) => { add(e.target.files ?? []); e.target.value = '' }} />
      <div className={`drop-zone${over ? ' is-over' : ''}${items.length ? ' is-small' : ''}`}
        onDragOver={(e) => { e.preventDefault(); if (dragged === null) setOver(true) }} onDragLeave={() => setOver(false)} onDrop={onDrop}>
        {items.length === 0 && <pre aria-hidden>{String.raw`   ___
  |   |\
  |  \|/|
  |___v_|`}</pre>}
        <p>{items.length ? 'Glisse d’autres fichiers ici si tu veux.' : <><b>Glisse une vidéo, une image ou un PDF ici</b><span className="muted small">Hune te propose quoi en faire. Rien ne part sur Internet.</span></>}</p>
        <button type="button" className={`button ${items.length ? 'button-sm' : 'button-primary'}`} disabled={locked} onClick={() => pick(acceptAll, wish)}>{items.length ? 'Ajouter' : 'Choisir un fichier'}</button>
      </div>

      {items.length === 0 && (
        <div className="chip-row drop-ideas">
          {ideas.map((i) => <button key={i.tool} type="button" className="chip" onClick={() => pick(i.accept, i.tool)}>{i.label}</button>)}
        </div>
      )}

      {items.length > 0 && (
        <>
          {ordered && <p className="muted small drop-order">Les pages suivront cet ordre. Glisse une ligne pour la déplacer.</p>}
          <ul className="drop-list">
            {items.map(({ key, file }, i) => (
              <li key={key} draggable={ordered && !locked} className={dragged === i ? 'is-dragged' : ''}
                onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDragged(i) }}
                onDragEnter={() => { if (dragged !== null && dragged !== i) { swap(dragged, i); setDragged(i) } }}
                onDragEnd={() => setDragged(null)}>
                {ordered && <span className="muted mono small">{i + 1}</span>}
                <span className="drop-name" title={file.name}>{file.name}</span>
                <span className="muted small">{fileSize(file.size)}</span>
                {ordered && (
                  <>
                    <button type="button" className="icon-button" disabled={locked || i === 0} aria-label={`Monter ${file.name}`} onClick={() => swap(i, i - 1)}><IconArrowUp /></button>
                    <button type="button" className="icon-button" disabled={locked || i === items.length - 1} aria-label={`Descendre ${file.name}`} onClick={() => swap(i, i + 1)}><IconArrowDown /></button>
                  </>
                )}
                <button type="button" className="icon-button" disabled={locked} aria-label={`Retirer ${file.name}`} onClick={() => setItems((l) => l.filter((x) => x.key !== key))}><IconClose /></button>
              </li>
            ))}
          </ul>
          {tools.length === 0 && <p className="muted">Ces fichiers ne vont pas ensemble. Fais-les un type à la fois.</p>}
          {showLimit && (
            <div className="drop-option">
              <span className="small">Ton compte Discord</span>
              <span className="segmented" role="group" aria-label="Limite de Discord">
                {limits.map((l) => (
                  <button key={l.mb} type="button" className={limit === l.mb ? 'is-active' : ''} aria-pressed={limit === l.mb} disabled={locked}
                    onClick={() => { setLimit(l.mb); try { localStorage.setItem(limitKey, String(l.mb)) } catch { /* navigation privée */ } }}>
                    {l.label} <span className="muted">{l.hint}</span>
                  </button>
                ))}
              </span>
            </div>
          )}
          {needsPages && (
            <label className="drop-option">
              <span className="small">Pages à garder</span>
              <input className="input input-sm" value={pages} placeholder="1-3, 5" disabled={locked} onChange={(e) => setPages(e.target.value)} />
              <span className="muted small">Pour assembler plusieurs PDF, ajoute les autres.</span>
            </label>
          )}
          <div className="row-buttons drop-actions">
            {[...tools].sort((a, b) => Number(b === main) - Number(a === main)).map((t) => (
              <button key={t} type="button" className={`button${t === main ? ' button-primary' : ''}`} disabled={locked || (t === 'pages' && !pages.trim())} onClick={() => run(t)}>{t === 'pdf' && items.length > 1 ? 'Assembler en un PDF' : toolLabel[t]}</button>
            ))}
          </div>
          {items.length === 1 && tools.includes('mp4') && <p className="muted small drop-order">Pour garder seulement un passage de « {stem(items[0].file.name)} », passe par <a href="#/editor">HUNE Editor</a>.</p>}
        </>
      )}
      {busy && <p className="small drop-msg" role="status">{busy}</p>}
      {msg && msg.text && <p className={`small drop-msg${msg.ok ? '' : ' accent-text-warn'}`} role="status">{msg.text}</p>}
    </Card>
  )
}
