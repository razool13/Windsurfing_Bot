import { useEffect, useRef, useState } from 'react'
import { errorText } from '../api/errors'
import { warnings } from '../domain/safety'
import { formatMinutes, totalMinutes } from '../domain/time'
import { METHODS, type Recipe } from '../domain/types'
import { average } from './Home'
import { go, useApp } from './context'
import { BlobImage, Confirm, Facts, Photo, PhotoInput, RecipeImage, Warnings } from './parts'

export const Missing = () => <><header className="top"><h1>המתכון לא נמצא</h1><p>ייתכן שנמחק.</p></header><div className="pad"><a className="btn p" href="#/">לכל המתכונים</a></div></>

function Rate({ recipe, onDone }: { recipe: Recipe; onDone(): void }) {
  const { api, reload, toast } = useApp()
  const [rating, setRating] = useState(0), [note, setNote] = useState(''), [photo, setPhoto] = useState<Blob>(), [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null), uploaded = useRef<{ blob: Blob; path: string }>(undefined)
  useEffect(() => { box.current?.scrollIntoView({ block: 'center' }) }, [])
  const save = async () => {
    if (!rating) return toast('בחרו כמה כוכבים')
    setBusy(true)
    try {
      if (photo && uploaded.current?.blob !== photo) uploaded.current = { blob: photo, path: await api.uploadPhoto(photo) }
      await api.addCook(recipe.id, { rating, note: note.trim(), ...(photo && { photoPath: uploaded.current!.path }) })
      onDone(); toast('נוסף למתכון'); await reload()
    } catch (e) { toast(errorText(e)); setBusy(false) }
  }
  return <div className="step" ref={box}><h3>איך יצא?</h3>
    <fieldset className="rate"><legend className="sr">דירוג</legend>{[1, 2, 3, 4, 5].map(n => <label key={n} className={n <= rating ? 'on' : ''}><input type="radio" name="rating" checked={rating === n} onChange={() => setRating(n)} aria-label={n === 1 ? 'כוכב אחד' : `${n} כוכבים`} /><span aria-hidden="true">★</span></label>)}</fieldset>
    <label>מה למדת לפעם הבאה?<textarea className="in" rows={2} maxLength={5000} value={note} onChange={e => setNote(e.target.value)} /></label>
    {photo && <BlobImage blob={photo} alt="התמונה שנבחרה" className="thumb" />}
    <PhotoInput label={photo ? 'החלפת התמונה' : 'הוספת תמונה'} onPick={b => setPhoto(b[0])} />
    <button className="btn p" disabled={busy} onClick={save}>שמירת הדירוג</button><button className="btn" onClick={onDone}>ביטול</button></div>
}

export function RecipePage({ id, rate }: { id: string; rate: boolean }) {
  const { api, recipes, userId, me, reload, toast } = useApp()
  const [rating, setRating] = useState(rate)
  const r = recipes.find(x => x.id === id)
  if (!r) return <Missing />
  const mine = r.ownerId === userId, total = totalMinutes(r)
  const act = async (f: () => Promise<void>, done: string) => { try { await f(); toast(done); await reload(); return true } catch (e) { toast(errorText(e)); return false } }
  return <><div className="hero"><RecipeImage recipe={r} /><a className="back" href="#/" aria-label="חזרה"><svg className="ic" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></a></div>
    <div className="pad stack narrow">
      <div><h1 className="title">{r.title}</h1><p className="meta"><span>{mine ? 'המתכון שלי' : `מאת ${r.ownerName}`}</span>{total > 0 && <span>{formatMinutes(total)}</span>}{r.servings && <span>{/^\d+$/.test(r.servings) ? `${r.servings} מנות` : r.servings}</span>}{average(r) && <span>★ {average(r)}</span>}<span>{r.category}{r.ground && ', בשר טחון'}</span></p>
        {r.basedOnText && <p className="note">מבוסס על {r.basedOnText}</p>}{r.source && <p className="note">מקור: {r.source}</p>}</div>
      {r.description && <p className="lines">{r.description}</p>}
      {r.steps.length > 0 && <a className="btn p" href={`#/r/${r.id}/cook/0`}>מתחילים לבשל</a>}
      {r.ingredients.length > 0 && <><h2>מצרכים</h2><ul className="ing">{r.ingredients.map((g, i) => <li key={i}>{g.group && g.group !== r.ingredients[i - 1]?.group && <h3>{g.group}</h3>}<div><span>{g.name}</span><b>{g.amount}</b></div></li>)}</ul></>}
      {r.steps.length > 0 && <><h2>שלבים</h2>{r.steps.map((s, i) => <div className="step" key={i}><h3>{i + 1}. {METHODS[s.method]}</h3><Facts step={s} />{s.text && <p className="lines">{s.text}</p>}<Warnings list={warnings(s, r.category, r.ground)} /></div>)}</>}
      {r.notes && <><h2>הערות</h2><p className="lines">{r.notes}</p></>}
      <h2>מי כבר הכין</h2>
      <div>{r.cooks.map(c => <div className="log" key={c.id}><b>{c.userName}</b> <span className="stars" role="img" aria-label={`${c.rating} מתוך 5`}>{'★'.repeat(c.rating)}</span>{c.note && <p className="lines">{c.note}</p>}<Photo path={c.photoPath} alt={`התמונה של ${c.userName}`} className="thumb" />
        {(c.userId === userId || me.isAdmin) && <Confirm className="quiet" label={c.userId === userId ? 'מחיקת הדירוג שלי' : 'מחיקת הדירוג'} question="למחוק את הדירוג?" onYes={async () => { await act(() => api.deleteCook(c), 'הדירוג נמחק') }} />}</div>)}
        {!r.cooks.length && <p className="note">עוד אף אחד. תהיו הראשונים.</p>}</div>
      {rating ? <Rate recipe={r} onDone={() => { setRating(false); if (rate) go(`r/${r.id}`, true) }} /> : <div className="two"><button className="btn" onClick={() => setRating(true)}>הכנתי את זה</button>{mine ? <a className="btn" href={`#/edit/${r.id}`}>עריכה</a> : <a className="btn" href={`#/fork/${r.id}`}>גרסה משלי</a>}</div>}
      {(mine || me.isAdmin) && <Confirm label="מחיקת המתכון" question="למחוק את המתכון, כולל הדירוגים שלו? אי אפשר לשחזר." onYes={async () => { if (await act(() => api.deleteRecipe(r), 'המתכון נמחק')) go('', true) }} />}
    </div></>
}
