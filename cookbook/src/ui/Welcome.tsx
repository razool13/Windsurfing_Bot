import { useState, type ReactNode } from 'react'
import type { Api, Session } from '../api/api'
import { errorText, toApiError } from '../api/errors'
import { ART } from './art'

export const JOIN_KEY = 'cookbook-join'
const codeFrom = (s: string) => /[?&]join=([0-9a-z]+)/i.exec(s)?.[1] ?? s.trim()

export const Plain = ({ title, children }: { title: string; children: ReactNode }) => <main className="welcome"><div className="artbox" dangerouslySetInnerHTML={{ __html: ART.pot() }} /><div className="pad stack narrow"><h1 className="title">{title}</h1>{children}</div></main>

export function Welcome({ api, session, removed, onJoined, onSignOut }: { api: Api; session: Session | null; removed: boolean; onJoined(): void; onSignOut(): void }) {
  const [code, setCode] = useState(() => localStorage.getItem(JOIN_KEY) ?? ''), [paste, setPaste] = useState(!code), [name, setName] = useState(session?.suggestedName ?? ''), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const act = async (f: () => Promise<void>) => { setBusy(true); setError(''); try { await f() } catch (e) { setError(errorText(e)) } setBusy(false) }
  const problem = error && <p className="warn" role="alert">{error}</p>
  if (!session) return <Plain title="ספר הבישול שלנו"><p>{code ? 'הוזמנת לקבוצה. נכנסים עם Google ומצטרפים.' : 'מתכונים לסו-ויד, מנגל, עישון, אפייה ובישול, לחברי הקבוצה בלבד.'}</p>{problem}<button className="btn p" disabled={busy} onClick={() => act(() => api.signIn())}>כניסה עם Google</button></Plain>
  const out = <button className="btn" onClick={onSignOut}>כניסה עם חשבון אחר</button>
  if (removed) return <Plain title="אין לך גישה לקבוצה"><p>הוסרת מהקבוצה. רק מנהל הקבוצה יכול להחזיר אותך.</p>{out}</Plain>
  return <Plain title={paste ? 'צריך הזמנה' : 'הצטרפות לקבוצה'}>{paste && <p>בקשו ממנהל הקבוצה קישור הזמנה, ופתחו אותו או הדביקו אותו כאן.</p>}
    <form className="stack" onSubmit={e => { e.preventDefault(); void act(async () => { 
        try { await api.join(codeFrom(code), name) } catch (e) { if (toApiError(e).code === 'invalid_invite') { localStorage.removeItem(JOIN_KEY); setCode(''); setPaste(true) } throw e }
        localStorage.removeItem(JOIN_KEY); onJoined()
      }) }}>
      {paste && <label>קישור ההזמנה<input className="in" dir="ltr" value={code} onChange={e => setCode(e.target.value)} /></label>}
      <label>השם שיופיע על המתכונים שלך<input className="in" maxLength={60} value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>{problem}
      <button className="btn p" disabled={busy || !code || !name.trim()}>הצטרפות</button></form>
    <button className="quiet" disabled={busy || !name.trim()} onClick={() => act(async () => { await api.claimAdmin(name); onJoined() })}>אני מנהל הקבוצה, וזו הכניסה הראשונה</button>{out}</Plain>
}
