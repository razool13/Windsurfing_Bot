import { useCallback, useEffect, useState } from 'react'
import type { Scan } from '../api/api'
import { errorText } from '../api/errors'
import { clearDraft } from '../lib/draft'
import { go, useApp } from './context'
import { BlobImage, Confirm, PhotoInput } from './parts'
import { RecipeForm } from './RecipeForm'

const MAX = 6, POLL_MS = 3000
const age = (s: Scan) => new Date(s.createdAt).toLocaleString('he-IL', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })

export function useScans() {
  const { api } = useApp()
  const [scans, set] = useState<Scan[]>([])
  const load = useCallback(() => { api.listScans().then(set, () => undefined) }, [api])
  const waiting = scans.some(s => s.status === 'pending')
  useEffect(load, [load])
  useEffect(() => { if (!waiting) return; const i = setInterval(load, POLL_MS); return () => clearInterval(i) }, [waiting, load])
  return scans
}
export const ScanLinks = () => <>{useScans().map(s => <a key={s.id} className="step link" href={`#/scan/${s.id}`}><b>{s.status === 'pending' ? 'סריקה בעבודה' : s.status === 'done' ? `סריקה מחכה לבדיקה: ${s.draft?.title ?? ''}` : 'סריקה שלא הצליחה'}</b><span>{age(s)}</span></a>)}</>

export function ScanStart() {
  const { api, me, toast } = useApp()
  const [pages, setPages] = useState<Blob[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const left = Math.max(0, me.scanQuota - me.scansUsed)
  const add = (b: Blob[]) => { if (pages.length + b.length > MAX) toast(`אפשר עד ${MAX} תמונות למתכון`); setPages([...pages, ...b].slice(0, MAX)) }
  const start = async () => { setBusy(true); setError(''); try { go(`scan/${await api.startScan(pages)}`, true) } catch (e) { setError(errorText(e)); setBusy(false) } }
  return <><header className="top"><h1>סריקת מתכון</h1><p>עד {MAX} תמונות של מתכון אחד, לפי סדר העמודים</p></header><div className="pad stack narrow">
    <ScanLinks />
    {pages.length > 0 && <div className="pages">{pages.map((b, i) => <div key={i}><BlobImage blob={b} alt={`עמוד ${i + 1}`} /><button className="quiet" aria-label={`הסרת עמוד ${i + 1}`} disabled={busy} onClick={() => setPages(pages.filter((_, j) => j !== i))}>הסרה</button></div>)}</div>}
    <div className="two"><PhotoInput label="צילום עמוד" camera primary={!pages.length} disabled={busy || pages.length >= MAX} onPick={add} /><PhotoInput label="בחירת תמונות" multiple disabled={busy || pages.length >= MAX} onPick={add} /></div>
    {error && <p className="warn" role="alert">{error}</p>}
    {pages.length > 0 && <button className="btn p" disabled={busy || !left} onClick={start}>{busy ? 'שולח את התמונות...' : 'קריאת המתכון'}</button>}
    <p className="note">התמונות נשלחות ל-Gemini של Google, שרשאית להשתמש בהן לשיפור המוצרים שלה. אל תצלמו מידע אישי.</p><p className="note">{left ? `נשארו לך ${left} סריקות החודש.` : 'נגמרו הסריקות שלך לחודש הזה. אפשר להקליד ידנית.'}</p>
    <a className="btn" href="#/new">הקלדה ידנית</a></div></>
}

const Pages = ({ images }: { images: Blob[] }) => <div className="stack">{images.map((b, i) => <BlobImage key={i} blob={b} alt={`עמוד ${i + 1}`} className="page-photo" />)}</div>

export function ScanReview({ id }: { id: string }) {
  const { api, toast } = useApp()
  const [scan, setScan] = useState<Scan>(), [images, setImages] = useState<Blob[]>([]), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  useEffect(() => {
    let live = true, timer = 0
    const poll = async () => {
      try {
        const s = await api.getScan(id); if (!live) return
        setScan(s); setError('')
        if (s.status === 'pending') timer = window.setTimeout(poll, POLL_MS)
        else { const b = await api.scanImages(s); if (live) setImages(b) }
      } catch (e) { if (live) { setError(errorText(e)); timer = window.setTimeout(poll, POLL_MS * 3) } }
    }
    void poll()
    return () => { live = false; clearTimeout(timer) }
  }, [api, id])
  const remove = async () => { try { await api.discardScan(scan!); clearDraft(`scan/${id}`); toast('הסריקה נמחקה'); go('scan', true) } catch (e) { toast(errorText(e)) } }
  const again = async () => { setBusy(true); try { const next = await api.startScan(images); await api.discardScan(scan!).catch(() => undefined); go(`scan/${next}`, true) } catch (e) { toast(errorText(e)); setBusy(false) } }

  if (!scan || scan.status === 'pending') return <div className="busy"><div className="spin" /><h2>{scan ? 'קורא את העמודים' : 'טוען'}</h2>{scan && <p>זה לוקח עד דקה או שתיים. אפשר לעבור למסך אחר, והסריקה תחכה לך במסך הראשי.</p>}{error && <p className="warn" role="alert">{error}</p>}</div>
  const discard = <Confirm label="מחיקת הסריקה" question="למחוק את הסריקה והתמונות שלה?" onYes={remove} />
  if (scan.status === 'failed' || !scan.draft) return <><header className="top"><h1>הסריקה לא הצליחה</h1></header><div className="pad stack narrow"><p className="warn" role="alert">{scan.error}</p><button className="btn p" disabled={busy || !images.length} onClick={again}>ניסיון נוסף עם אותן תמונות</button><a className="btn" href="#/new">הקלדה ידנית</a>{discard}<Pages images={images} /></div></>
  return <RecipeForm route={`scan/${id}`} heading="בדיקה לפני שמירה" init={scan.draft} id={scan.id} isNew cancelTo="scan"
    onSaved={async x => { await api.discardScan(scan).catch(() => undefined); go(`r/${x}`, true) }}
    review={<>{scan.uncertain.length > 0 && <div className="warn"><b>מה לא היה ברור בצילום</b><ul>{scan.uncertain.map((u, i) => <li key={i}>{u}</li>)}</ul></div>}
      <details open><summary>העמוד המקורי</summary><Pages images={images} /></details><details open><summary>הטקסט שנקרא מהצילום</summary><div className="source" dir="auto">{scan.sourceLines.map((l, i) => <p key={i} dir="auto">{l}</p>)}</div></details>{discard}</>} />
}
