import { useEffect, useState, type ReactNode } from 'react'
import { formatRange } from '../domain/time'
import type { Recipe, Step } from '../domain/types'
import { toJpeg } from '../lib/image'
import { loadPhoto } from '../lib/offline'
import { artFor } from './art'
import { useApp } from './context'

export function BlobImage({ blob, alt, className }: { blob: Blob; alt: string; className?: string }) {
  const [src, set] = useState('')
  useEffect(() => { const u = URL.createObjectURL(blob); set(u); return () => URL.revokeObjectURL(u) }, [blob])
  return src ? <img src={src} alt={alt} className={className} /> : null
}

/** A stored photo. Shows `fallback` while loading and when it cannot be loaded. */
export function Photo({ path, alt, fallback = null, className }: { path?: string; alt: string; fallback?: ReactNode; className?: string }) {
  const { api } = useApp()
  const [got, set] = useState<{ path: string; blob: Blob }>()
  useEffect(() => { let live = true; if (path) loadPhoto(api, path).then(blob => { if (live) set({ path, blob }) }, () => undefined); return () => { live = false } }, [api, path])
  return got && got.path === path ? <BlobImage blob={got.blob} alt={alt} className={className} /> : <>{fallback}</>
}

export const RecipeImage = ({ recipe }: { recipe: Recipe }) =>
  <Photo path={recipe.photoPath} alt="" className="art" fallback={<div className="artbox" dangerouslySetInnerHTML={{ __html: artFor(recipe) }} />} />

export function Facts({ step, times = true }: { step: Step; times?: boolean }) {
  const out: [string, string][] = []
  const add = (k: string, v: string | number | undefined, unit = '') => { if (v !== undefined && v !== '') out.push([k, `${v}${unit}`]) }
  add({ sous_vide: 'אמבט', smoke: 'מעשנה', bake: 'תנור', grill: 'טמפרטורה', cook: 'טמפרטורה', prep: 'טמפרטורה' }[step.method], step.tempC, '°')
  add('יעד פנימי', step.targetC, '°'); add('עובי', step.thicknessCm, ' ס"מ'); add(step.method === 'cook' ? 'להבה' : 'חום', step.heat); add('כלי', step.vessel)
  add('לכל צד', step.sideMinutes, ' דק׳'); add('עץ', step.wood); add('מצב', step.ovenMode); add('תבנית', step.pan)
  if (step.wrap) add('עטיפה', 'כן'); if (step.sear) add('צריבה בסיום', 'כן')
  if (times) for (const t of step.timers) add(t.label || 'זמן', formatRange(t))
  return out.length ? <div className="facts">{out.map(([k, v], i) => <span key={i}>{k}<b>{v}</b></span>)}</div> : null
}

export const Warnings = ({ list }: { list: string[] }) => <>{list.map(t => <p className="warn" key={t}>שימו לב: {t}</p>)}</>

/** A destructive button that asks once more before acting. */
export function Confirm({ label, question, yes = 'כן, למחוק', onYes, className = 'btn' }: { label: string; question: string; yes?: string; onYes(): Promise<void>; className?: string }) {
  const [asking, ask] = useState(false), [busy, setBusy] = useState(false)
  if (!asking) return <button type="button" className={className} onClick={() => ask(true)}>{label}</button>
  return <div className="step" role="group" aria-label={question}><p><b>{question}</b></p><div className="two">
    <button type="button" className="btn p" disabled={busy} onClick={async () => { setBusy(true); await onYes(); setBusy(false); ask(false) }}>{yes}</button>
    <button type="button" className="btn" disabled={busy} onClick={() => ask(false)}>ביטול</button></div></div>
}

export function PhotoInput({ label, onPick, multiple = false, camera = false, primary = false, disabled }: { label: string; onPick(b: Blob[]): void; multiple?: boolean; camera?: boolean; primary?: boolean; disabled?: boolean }) {
  const { toast } = useApp()
  return <label className={`btn file${primary ? ' p' : ''}${disabled ? ' off' : ''}`}>{label}
    <input type="file" accept="image/*" multiple={multiple} disabled={disabled} {...(camera && { capture: 'environment' as const })} onChange={async e => {
      const files = [...(e.target.files ?? [])]; e.target.value = ''
      const done = await Promise.allSettled(files.map(f => toJpeg(f)))
      const good = done.filter(d => d.status === 'fulfilled').map(d => d.value)
      if (good.length < files.length) toast('לא הצלחנו לפתוח את התמונה. נסו צילום מסך שלה או קובץ JPG.')
      if (good.length) onPick(good)
    }} /></label>
}
