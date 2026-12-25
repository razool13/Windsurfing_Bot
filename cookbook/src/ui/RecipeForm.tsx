import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { errorText } from '../api/errors'
import { warnings } from '../domain/safety'
import { CATEGORIES, MEATS, METHODS, type Ingredient, type Method, type RecipeDraft, type Step, type Timer } from '../domain/types'
import { clearDraft, loadDraft, saveDraft } from '../lib/draft'
import { useApp } from './context'
import { BlobImage, Photo, PhotoInput, Warnings } from './parts'

const UNSURE = 'לבדוק מול המקור'
export const blankDraft = (): RecipeDraft => ({ title: '', description: '', category: 'אחר', ground: false, servings: '', ingredients: [{ name: '', amount: '' }], steps: [{ method: 'prep', text: '', timers: [] }], notes: '', source: '' })

function Text({ label, value, onChange, unsure, options, area, id, max = 500, placeholder }: { label: string; value: string; onChange(v: string): void; unsure?: boolean; options?: string[]; area?: boolean; id?: string; max?: number; placeholder?: string }) {
  const auto = useId(), key = id ?? auto
  const p = { id: key, className: 'in', value, maxLength: max, placeholder, onChange: (e: { target: { value: string } }) => onChange(e.target.value) }
  return <div className={`field${unsure ? ' unsure' : ''}`}><label htmlFor={key}>{label}</label>{area ? <textarea {...p} rows={Math.min(12, 2 + Math.floor(value.length / 45))} /> : <input {...p} list={options && `${key}-l`} />}{options && <datalist id={`${key}-l`}>{options.map(o => <option key={o} value={o} />)}</datalist>}{unsure && <small>{UNSURE}</small>}</div>
}

const parse = (s: string): number | undefined => { const n = parseFloat(s.replace(',', '.')); return Number.isFinite(n) ? n : undefined }
function Num({ label, value, onChange, unsure }: { label: string; value?: number; onChange(v?: number): void; unsure?: boolean }) {
  const id = useId(), [text, setText] = useState(value === undefined ? '' : String(value))
  // Follow outside changes, but leave half-typed text such as "12," alone.
  useEffect(() => { if (parse(text) !== value) setText(value === undefined ? '' : String(value)) }, [value]) // eslint-disable-line
  return <div className={`field${unsure ? ' unsure' : ''}`}><label htmlFor={id}>{label}</label><input id={id} className="in" inputMode="decimal" autoComplete="off" value={text} onChange={e => { const v = e.target.value.trim(); if (/^\d{0,5}([.,]\d{0,2})?$/.test(v)) { setText(v); onChange(parse(v)) } }} />{unsure && <small>{UNSURE}</small>}</div>
}

/** While editing, an unfilled time is 0. Saved timers always have min ≤ max. */
const cleanTimers = (ts: Timer[]): Timer[] => ts.filter(t => t.min || t.max).map(t => { const a = t.min || t.max, b = t.max || t.min; return { label: t.label.trim(), min: Math.min(a, b), max: Math.max(a, b) } })
const cleanStep = (s: Step): Step => ({ ...s, timers: cleanTimers(s.timers) })
/** Fields that belong to each method; the rest are dropped on saving so nothing hidden is kept. */
const FIELDS: Record<Method, (keyof Step)[]> = {
  sous_vide: ['tempC', 'thicknessCm', 'sear'], smoke: ['wood', 'tempC', 'targetC', 'wrap'], grill: ['heat', 'sideMinutes', 'targetC', 'tempC'],
  bake: ['tempC', 'ovenMode', 'pan', 'targetC'], cook: ['heat', 'vessel', 'targetC'], prep: [],
}
function finish(d: RecipeDraft): RecipeDraft {
  return {
    ...d, title: d.title.trim(), ground: d.ground && MEATS.includes(d.category),
    ingredients: d.ingredients.filter(i => i.name.trim() || i.amount.trim()).map(i => ({ ...i, name: i.name.trim() || i.amount.trim(), amount: i.name.trim() ? i.amount.trim() : '' })),
    steps: d.steps.map(cleanStep).map(s => Object.fromEntries(Object.entries(s).filter(([k, v]) => ['method', 'text', 'timers', ...FIELDS[s.method]].includes(k) && v !== undefined && v !== '' && v !== false || k === 'text')) as unknown as Step)
      .filter(s => s.text.trim() || s.timers.length || Object.keys(s).length > 3),
  }
}

function StepFields({ step, n, draft, onChange, onRemove, onMove, count }: { step: Step; n: number; count: number; draft: RecipeDraft; onChange(s: Step): void; onRemove(): void; onMove(by: number): void }) {
  const set = (x: Partial<Step>) => onChange({ ...step, ...x, uncertain: step.uncertain?.filter(u => !(u in x)) })
  const u = (k: string) => step.uncertain?.includes(k)
  const num = (k: 'tempC' | 'targetC' | 'thicknessCm' | 'sideMinutes', label: string) => <Num key={k} label={label} value={step[k]} unsure={u(k)} onChange={v => set({ [k]: v })} />
  const text = (k: 'wood' | 'heat' | 'ovenMode' | 'pan' | 'vessel', label: string, options?: string[]) => <Text key={k} label={label} value={step[k] ?? ''} unsure={u(k)} options={options} max={80} onChange={v => set({ [k]: v })} />
  const check = (k: 'sear' | 'wrap', label: string) => <label className="ck" key={k}><input type="checkbox" checked={!!step[k]} onChange={e => set({ [k]: e.target.checked })} />{label}</label>
  const target = num('targetC', 'יעד פנימי (°C)')
  const fields: Record<Method, ReactNode[]> = {
    sous_vide: [num('tempC', 'טמפרטורת אמבט (°C)'), num('thicknessCm', 'עובי (ס"מ)'), check('sear', 'צריבה בסיום')],
    smoke: [num('tempC', 'טמפרטורת מעשנה (°C)'), target, text('wood', 'סוג עץ', ['אלון', 'דובדבן', 'תפוח', 'היקורי', 'מסקיט']), check('wrap', 'עטיפה')],
    grill: [text('heat', 'חום', ['ישיר', 'עקיף']), num('sideMinutes', 'דקות לכל צד'), target, num('tempC', 'טמפרטורת מנגל (°C)')],
    bake: [num('tempC', 'טמפרטורת תנור (°C)'), target, text('ovenMode', 'מצב תנור', ['רגיל', 'טורבו', 'גריל']), text('pan', 'תבנית')],
    cook: [text('heat', 'להבה', ['נמוכה', 'בינונית', 'בינונית-גבוהה', 'גבוהה']), text('vessel', 'סיר או מחבת'), target],
    prep: [],
  }
  const timers = step.timers.length ? step.timers : [{ label: '', min: 0, max: 0 }]
  const setTimer = (i: number, x: Partial<Timer>) => set({ timers: timers.map((t, j) => (j === i ? { ...t, ...x } : t)) })
  const labels = timers.length > 1 || !!timers[0]!.label
  return <div className="step"><header><h3>שלב {n}</h3><div className="row">{count > 1 && <><button type="button" className="icon" aria-label={`העברת שלב ${n} למעלה`} disabled={n === 1} onClick={() => onMove(-1)}>↑</button><button type="button" className="icon" aria-label={`העברת שלב ${n} למטה`} disabled={n === count} onClick={() => onMove(1)}>↓</button><button type="button" className="quiet" aria-label={`הסרת שלב ${n}`} onClick={onRemove}>הסרה</button></>}</div></header>
    <div className="chips w" role="group" aria-label="שיטה">{(Object.entries(METHODS) as [Method, string][]).map(([m, l]) => <button type="button" key={m} className="chip" aria-pressed={step.method === m} onClick={() => set({ method: m })}>{l}</button>)}</div>
    <Text label="מה עושים" area value={step.text} unsure={u('text')} max={10000} onChange={v => set({ text: v })} />
    {fields[step.method].length > 0 && <div className="two">{fields[step.method]}</div>}
    {timers.map((t, i) => <div className="stack tight" key={i}>{labels && <Text label="למה הזמן" value={t.label} max={80} onChange={v => setTimer(i, { label: v })} />}<div className="two"><Num label="דקות" value={t.min || undefined} unsure={u('timers')} onChange={v => setTimer(i, { min: v ?? 0, ...(t.max === t.min && { max: 0 }) })} /><Num label="עד (רשות)" value={t.max && t.max !== t.min ? t.max : undefined} onChange={v => setTimer(i, { max: v ?? 0 })} /></div></div>)}
    <div className="two"><button type="button" className="quiet" onClick={() => set({ timers: [...timers, { label: '', min: 0, max: 0 }] })}>הוספת זמן</button>{timers.length > 1 && <button type="button" className="quiet" onClick={() => set({ timers: timers.slice(0, -1) })}>הסרת הזמן האחרון</button>}</div>
    <Warnings list={warnings(cleanStep(step), draft.category, draft.ground)} /></div>
}

export interface FormProps {
  /** Route of this form; also the key of its stored draft. */
  route: string
  heading: string; init: RecipeDraft; id: string; isNew: boolean; initPhoto?: Blob
  /** Scan review: original pages, and a required confirmation. */
  review?: ReactNode
  onSaved(id: string): Promise<void> | void
  cancelTo: string
}

export function RecipeForm({ route, heading, init, id: freshId, isNew, initPhoto, review, onSaved, cancelTo }: FormProps) {
  const { api, reload, toast } = useApp()
  const [stored] = useState(() => loadDraft(route))
  const id = stored?.id ?? freshId
  const [d, setD] = useState<RecipeDraft>(stored?.draft ?? init)
  const [photo, setPhoto] = useState<Blob | undefined>(initPhoto), [checked, setChecked] = useState(false), [busy, setBusy] = useState(false), [round, setRound] = useState(0)
  const [restored, setRestored] = useState(!!stored), [error, setError] = useState('')
  const uploaded = useRef<{ blob: Blob; path: string }>(undefined)
  const set = (x: Partial<RecipeDraft>) => setD(old => { const draft = { ...old, ...x }; saveDraft({ key: route, id, isNew, draft, at: Date.now() }); return draft })
  const ing = (i: number, x: Partial<Ingredient>) => set({ ingredients: d.ingredients.map((g, j) => (j === i ? { ...g, ...x, uncertain: false } : g)) })
  const move = (i: number, by: number) => { const s = [...d.steps]; [s[i], s[i + by]] = [s[i + by]!, s[i]!]; set({ steps: s }); setRound(round + 1) }

  const save = async () => {
    if (!d.title.trim()) { document.getElementById('title')?.focus(); return toast('צריך לתת שם למתכון') }
    if (review && !checked) { document.getElementById('checked')?.focus(); return toast('סמנו שבדקתם מול המקור') }
    setBusy(true); setError('')
    try {
      let photoPath = d.photoPath
      if (photo) { if (uploaded.current?.blob !== photo) uploaded.current = { blob: photo, path: await api.uploadPhoto(photo) }; photoPath = uploaded.current.path }
      await api.saveRecipe(id, finish({ ...d, photoPath }), isNew)
      if (!isNew && init.photoPath && init.photoPath !== photoPath) await api.deletePhoto(init.photoPath)
      clearDraft(route)
      await reload().catch(() => undefined); toast('המתכון נשמר'); await onSaved(id)
    } catch (e) { setError(errorText(e)); setBusy(false) }
  }
  return <><header className="top"><h1>{heading}</h1>{review && <p>השדות הצהובים לא ודאיים. השוו אותם לעמוד המקורי</p>}</header>
    <form className="pad stack narrow" onSubmit={e => { e.preventDefault(); void save() }}>
      {restored && <div className="step"><p>המשכנו מהטיוטה שלא נשמרה.</p><button type="button" className="btn" onClick={() => { clearDraft(route); setD(init); setRestored(false); setRound(round + 1) }}>להתחיל מחדש</button></div>}
      {review}
      <Text id="title" label="שם המתכון" value={d.title} max={200} onChange={title => set({ title })} />
      <div className="stack tight"><b>קטגוריה</b><div className="chips w" role="group" aria-label="קטגוריה">{CATEGORIES.map(c => <button type="button" key={c} className="chip" aria-pressed={d.category === c} onClick={() => set({ category: c })}>{c}</button>)}</div><p className="note">אזהרות הבטיחות נקבעות לפי הקטגוריה.</p>
        {MEATS.includes(d.category) && <label className="ck"><input type="checkbox" checked={d.ground} onChange={e => set({ ground: e.target.checked })} />בשר טחון</label>}</div>
      {photo ? <BlobImage blob={photo} alt="תמונת המתכון" className="thumb" /> : <Photo path={d.photoPath} alt="תמונת המתכון" className="thumb" />}
      <div className="two"><PhotoInput label={photo || d.photoPath ? 'החלפת התמונה' : 'הוספת תמונה'} onPick={b => setPhoto(b[0])} />{(photo || d.photoPath) && <button type="button" className="btn" onClick={() => { setPhoto(undefined); set({ photoPath: undefined }) }}>הסרת התמונה</button>}</div>
      <Text label="מספר מנות" value={d.servings} max={100} onChange={servings => set({ servings })} />
      <Text label="תיאור (רשות)" area value={d.description} max={5000} onChange={description => set({ description })} />
      <h2>מצרכים</h2>
      {d.ingredients.map((g, i) => <div key={i} className="ingrow">{g.group && g.group !== d.ingredients[i - 1]?.group && <h3>{g.group}</h3>}<div><Text label={`מצרך ${i + 1}`} value={g.name} max={300} onChange={name => ing(i, { name })} /><Text label={`כמות ${i + 1}`} value={g.amount} max={200} unsure={g.uncertain} onChange={amount => ing(i, { amount })} /><button type="button" className="icon" aria-label={`הסרת מצרך ${i + 1}`} onClick={() => set({ ingredients: d.ingredients.filter((_, j) => j !== i) })}>×</button></div></div>)}
      <button type="button" className="btn" onClick={() => set({ ingredients: [...d.ingredients, { name: '', amount: '' }] })}>הוספת מצרך</button>
      <h2>שלבים</h2>
      {d.steps.map((s, i) => <StepFields key={`${round}-${i}`} n={i + 1} count={d.steps.length} step={s} draft={d} onChange={x => set({ steps: d.steps.map((y, j) => (j === i ? x : y)) })} onRemove={() => { set({ steps: d.steps.filter((_, j) => j !== i) }); setRound(round + 1) }} onMove={by => move(i, by)} />)}
      <button type="button" className="btn" onClick={() => set({ steps: [...d.steps, { method: 'prep', text: '', timers: [] }] })}>הוספת שלב</button>
      <Text label="הערות" area value={d.notes} max={20000} onChange={notes => set({ notes })} />
      <Text label="מקור (ספר, עמוד או קישור)" value={d.source} onChange={source => set({ source })} />
      {review && <label className="ck"><input id="checked" type="checkbox" checked={checked} onChange={e => setChecked(e.target.checked)} />בדקתי את הכמויות, הטמפרטורות והזמנים מול המקור</label>}
      {error && <p className="warn" role="alert">{error}</p>}
      <button className="btn p" disabled={busy}>{busy ? 'שומר...' : 'שמירת המתכון'}</button><a className="btn" href={`#/${cancelTo}`} onClick={() => { if (!review) clearDraft(route) }}>ביטול</a>
    </form></>
}
