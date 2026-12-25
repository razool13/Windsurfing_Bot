import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Api, Membership, Session } from '../api/api'
import { errorText, toApiError } from '../api/errors'
import type { Recipe, RecipeDraft } from '../domain/types'
import { clearDrafts } from '../lib/draft'
import { forgetDevice, loadPhoto, loadSnapshot, saveSnapshot } from '../lib/offline'
import { AppContext, go, useRoute, type AppState } from './context'
import { CookMode } from './CookMode'
import { Group } from './Group'
import { Home } from './Home'
import { ART } from './art'
import { blankDraft, RecipeForm } from './RecipeForm'
import { Missing, RecipePage } from './RecipePage'
import { ScanReview, ScanStart } from './Scan'
import { TimerBar } from './TimerBar'
import { JOIN_KEY, Plain, Welcome } from './Welcome'

type Phase = { is: 'loading' } | { is: 'error'; text: string } | { is: 'outside'; session: Session | null; removed: boolean } | { is: 'in'; userId: string; me: Membership; recipes: Recipe[]; stale: boolean }

const NAV: [string, string, string][] = [['', 'מתכונים', 'M4 5h7v15H4zM13 5h7v15h-7z'], ['add', 'הוספה', 'M12 5v14M5 12h14'], ['group', 'הקבוצה', 'M9 11a4 4 0 100-8 4 4 0 000 8zM2 21c0-5 3-7 7-7s7 2 7 7M16 4a4 4 0 010 7M18 14c3 1 4 3 4 7']]

const Add = () => <><header className="top"><h1>מתכון חדש</h1><p>איך תרצו להוסיף?</p></header><div className="pad stack narrow"><a className="card" href="#/scan"><div className="artbox" dangerouslySetInnerHTML={{ __html: ART.book() }} /><div><h2>סריקה מספר או מתמונה</h2><p className="meta">ה-AI ממלא את המתכון, ואתם בודקים לפני השמירה</p></div></a><a className="btn" href="#/new">הקלדה ידנית</a></div></>

/** Own version of someone's recipe, with its photo copied so it survives deletion of the original. */
function Fork({ recipe, api }: { recipe: Recipe; api: Api }) {
  const [photo, setPhoto] = useState<Blob | null | undefined>(recipe.photoPath ? undefined : null)
  const [id] = useState(() => crypto.randomUUID())
  useEffect(() => { if (recipe.photoPath) loadPhoto(api, recipe.photoPath).then(setPhoto, () => setPhoto(null)) }, [api, recipe.photoPath])
  if (photo === undefined) return <div className="busy"><div className="spin" /></div>
  const { id: _i, ownerId: _o, ownerName, createdAt: _c, cooks: _k, photoPath: _p, ...rest } = recipe
  const init: RecipeDraft = { ...structuredClone(rest), title: `${recipe.title} (הגרסה שלי)`.slice(0, 200), basedOnText: `"${recipe.title}" של ${ownerName}` }
  return <RecipeForm route={`fork/${recipe.id}`} heading="גרסה משלי" init={init} id={id} isNew initPhoto={photo ?? undefined} onSaved={x => go(`r/${x}`, true)} cancelTo={`r/${recipe.id}`} />
}
function New() {
  const [id] = useState(() => crypto.randomUUID()), [init] = useState(blankDraft)
  return <RecipeForm route="new" heading="מתכון חדש" init={init} id={id} isNew onSaved={x => go(`r/${x}`, true)} cancelTo="add" />
}

export function App({ api }: { api: Api }) {
  const [phase, setPhase] = useState<Phase>({ is: 'loading' }), [note, setNote] = useState('')
  const route = useRoute(), timer = useRef(0)
  const toast = useCallback((t: string) => { setNote(t); clearTimeout(timer.current); timer.current = window.setTimeout(() => setNote(''), 4000) }, [])

  const load = useCallback(async () => {
    const session = await api.session()
    if (!session) return setPhase({ is: 'outside', session, removed: false })
    const me = await api.membership()
    if (me.state !== 'active') { await forgetDevice(); return setPhase({ is: 'outside', session, removed: me.state === 'removed' }) }
    const recipes = await api.listRecipes()
    setPhase({ is: 'in', userId: session.userId, me, recipes, stale: false })
    void saveSnapshot({ userId: session.userId, me, recipes, at: Date.now() })
  }, [api])

  const start = useCallback(async () => {
    try { await load() } catch (e) {
      const s = ['offline', 'paused'].includes(toApiError(e).code) ? await loadSnapshot() : null
      setPhase(old => old.is === 'in' ? { ...old, stale: true } : s ? { is: 'in', userId: s.userId, me: s.me, recipes: s.recipes, stale: true } : { is: 'error', text: errorText(e) })
    }
  }, [load])

  useEffect(() => {
    const q = new URLSearchParams(location.search), code = q.get('join')
    if (code) { localStorage.setItem(JOIN_KEY, code); q.delete('join'); history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}${location.hash}`) }
    void start()
    const again = () => { if (document.visibilityState === 'visible') void start() }
    document.addEventListener('visibilitychange', again); addEventListener('online', again)
    const off = api.onSignedOut(() => setPhase({ is: 'outside', session: null, removed: false }))
    return () => { document.removeEventListener('visibilitychange', again); removeEventListener('online', again); off() }
  }, [api, start])

  const signOut = async () => { await api.signOut(); clearDrafts(); await forgetDevice(); go('', true); setPhase({ is: 'outside', session: null, removed: false }) }
  const state = useMemo<AppState | null>(() => phase.is === 'in' ? { api, userId: phase.userId, me: phase.me, recipes: phase.recipes, reload: load, toast } : null, [api, phase, load, toast])

  if (phase.is === 'loading') return <div className="busy full"><div className="spin" /><p>טוען</p></div>
  if (phase.is === 'error') return <Plain title="לא הצלחנו להתחבר"><p>{phase.text}</p><button className="btn p" onClick={() => { setPhase({ is: 'loading' }); void start() }}>ניסיון נוסף</button></Plain>
  if (phase.is === 'outside') return <Welcome key={phase.session?.userId ?? ''} api={api} session={phase.session} removed={phase.removed} onJoined={start} onSignOut={signOut} />

  const [page = '', id = '', sub, n] = route, recipe = phase.recipes.find(r => r.id === id)
  const own = recipe?.ownerId === phase.userId
  const screen = () => {
    switch (page) {
      case '': return <Home />
      case 'add': return <Add />
      case 'new': return <New />
      case 'scan': return id ? <ScanReview key={id} id={id} /> : <ScanStart />
      case 'group': return <Group onSignOut={signOut} />
      case 'r': return <RecipePage key={id + sub} id={id} rate={sub === 'rate'} />
      case 'fork': return recipe ? <Fork key={id} recipe={recipe} api={api} /> : <Missing />
      case 'edit': {
        if (!recipe || !own) return <Missing />
        const { id: _i, ownerId: _o, ownerName: _n, createdAt: _c, cooks: _k, ...draft } = recipe
        return <RecipeForm key={id} route={`edit/${id}`} heading="עריכת מתכון" init={draft} id={id} isNew={false} onSaved={x => go(`r/${x}`, true)} cancelTo={`r/${id}`} />
      }
      default: return <Missing />
    }
  }
  if (page === 'r' && sub === 'cook' && recipe) return <AppContext value={state}><CookMode recipe={recipe} step={Number(n)} /></AppContext>
  const current = ['new', 'scan', 'fork'].includes(page) ? 'add' : ['r', 'edit'].includes(page) ? '' : page
  return <AppContext value={state}><div className="shell"><nav aria-label="ראשי">{NAV.map(([p, l, d]) => <a key={p} href={`#/${p}`} aria-current={current === p ? 'page' : undefined}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>{l}</a>)}</nav>
    <main>{api.demo && <p className="banner">מצב הדגמה: הכל נשמר רק בדפדפן הזה, והסריקה מחזירה דוגמה קבועה</p>}<TimerBar />{phase.stale && <p className="banner" role="status">אין חיבור. מוצגים המתכונים שנשמרו במכשיר</p>}{screen()}</main></div>
    <div id="toast" role="status" className={note ? 'on' : ''}>{note}</div></AppContext>
}
