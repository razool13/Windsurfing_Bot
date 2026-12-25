import { useState } from 'react'
import { filterRecipes } from '../domain/search'
import { formatMinutes, totalMinutes } from '../domain/time'
import { CATEGORIES, METHODS, type Category, type Method, type Recipe } from '../domain/types'
import { clearDraft, latestDraft } from '../lib/draft'
import { useApp } from './context'
import { Confirm, RecipeImage } from './parts'
import { ScanLinks } from './Scan'

export const average = (r: Recipe) => (r.cooks.length ? (r.cooks.reduce((a, c) => a + c.rating, 0) / r.cooks.length).toFixed(1) : '')
const methodsOf = (r: Recipe) => [...new Set(r.steps.map(s => s.method).filter(m => m !== 'prep'))].map(m => METHODS[m]).join(' ואז ') || METHODS.prep
const FILTERS = Object.entries(METHODS).filter(([m]) => m !== 'prep') as [Method, string][]

// Kept while the app is open, so going back from a recipe returns to the same list.
let remembered: { q: string; method: Method | ''; mine: boolean; category: Category | ''; max: number } = { q: '', method: '', mine: false, category: '', max: 0 }

export function Home() {
  const { recipes, userId } = useApp()
  const [f, setF] = useState(remembered)
  const set = (x: Partial<typeof f>) => { remembered = { ...f, ...x }; setF(remembered) }
  const shown = filterRecipes(recipes, { q: f.q, method: f.method || undefined, category: f.category || undefined, maxMinutes: f.max || undefined, mineId: f.mine ? userId : undefined })
  const [draft, setDraft] = useState(latestDraft)
  return <>
    <header className="top"><h1>ספר הבישול שלנו</h1><input className="in" type="search" aria-label="חיפוש" placeholder="חיפוש לפי שם או מצרך" value={f.q} onChange={e => set({ q: e.target.value })} /></header>
    <div className="chips" role="group" aria-label="סינון לפי שיטה">
      <button className="chip" aria-pressed={!f.method && !f.mine} onClick={() => set({ method: '', mine: false })}>הכל</button>
      {FILTERS.map(([m, l]) => <button key={m} className="chip" aria-pressed={f.method === m} onClick={() => set({ method: f.method === m ? '' : m })}>{l}</button>)}
      <button className="chip" aria-pressed={f.mine} onClick={() => set({ mine: !f.mine })}>שלי</button>
    </div>
    <div className="pad stack">
      <div className="two">
        <select className="in" aria-label="קטגוריה" value={f.category} onChange={e => set({ category: e.target.value as Category | '' })}><option value="">כל הקטגוריות</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select>
        <select className="in" aria-label="זמן כולל" value={f.max} onChange={e => set({ max: +e.target.value })}><option value={0}>כל זמן</option>{[30, 60, 180, 360].map(m => <option key={m} value={m}>עד {formatMinutes(m)}</option>)}</select>
      </div>
      {draft && <div className="step"><a className="link" href={`#/${draft.key}`}><b>יש טיוטה שלא נשמרה: {draft.draft.title || 'בלי שם'}</b> <span>להמשך העריכה</span></a><Confirm className="quiet" label="מחיקת הטיוטה" question="למחוק את הטיוטה?" onYes={async () => { clearDraft(draft.key); setDraft(latestDraft()) }} /></div>}
      <ScanLinks />
      <div className="grid">{shown.map(r => <a key={r.id} className="card" href={`#/r/${r.id}`}><RecipeImage recipe={r} /><div>
        <h2>{r.title}</h2><p className="meta"><span>{methodsOf(r)}</span>{totalMinutes(r) > 0 && <span>{formatMinutes(totalMinutes(r))}</span>}{average(r) && <span>★ {average(r)}</span>}<span>{r.ownerId === userId ? 'המתכון שלי' : `מאת ${r.ownerName}`}</span></p></div></a>)}</div>
      {!shown.length && (recipes.length ? <p>לא נמצאו מתכונים. נסו מילה אחרת או סינון אחר.</p> : <div className="stack"><p>עוד אין מתכונים. אפשר לצלם עמוד מספר בישול ולהתחיל.</p><a className="btn p" href="#/add">הוספת המתכון הראשון</a></div>)}
    </div></>
}
