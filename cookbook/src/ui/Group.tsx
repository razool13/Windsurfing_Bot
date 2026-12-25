import { useCallback, useEffect, useState } from 'react'
import type { Invite, Member } from '../api/api'
import { errorText } from '../api/errors'
import { useApp } from './context'
import { Confirm } from './parts'

const count = (n: number) => (n === 1 ? 'מתכון אחד' : `${n} מתכונים`)
export const inviteLink = (code: string) => `${location.origin}${location.pathname}?join=${code}`

function MemberRow({ m, onChange }: { m: Member; onChange(f: () => Promise<void>, done: string): Promise<void> }) {
  const { api, me, userId, recipes } = useApp()
  const [quota, setQuota] = useState(String(m.scanQuota))
  const manage = me.isAdmin && m.userId !== userId
  return <div className="mem"><div className="av" aria-hidden="true">{[...m.name][0]}</div><div className="grow"><b>{m.name}</b><p className="note">{m.role === 'admin' ? 'מנהל הקבוצה, ' : m.active ? '' : 'לא בקבוצה, '}{count(recipes.filter(r => r.ownerId === m.userId).length)}</p>
    {me.isAdmin && m.active && <form className="row quota" onSubmit={e => { e.preventDefault(); void onChange(() => api.setScanQuota(m.userId, +quota), 'המכסה עודכנה') }}><label>סריקות בחודש<input className="in" inputMode="numeric" value={quota} onChange={e => { if (/^\d{0,3}$/.test(e.target.value)) setQuota(e.target.value) }} /></label>{quota !== '' && +quota !== m.scanQuota && <button className="btn">עדכון</button>}</form>}
    {manage && (m.active ? <Confirm className="quiet" label="הסרה מהקבוצה" question={`להסיר את ${m.name}? המתכונים יישארו.`} yes="כן, להסיר" onYes={() => onChange(() => api.setMemberActive(m.userId, false), 'החבר הוסר')} /> : <button className="quiet" onClick={() => onChange(() => api.setMemberActive(m.userId, true), 'החבר חזר לקבוצה')}>החזרה לקבוצה</button>)}</div></div>
}

export function Group({ onSignOut }: { onSignOut(): void }) {
  const { api, me, recipes, toast } = useApp()
  const [members, setMembers] = useState<Member[]>([]), [invites, setInvites] = useState<Invite[]>([]), [error, setError] = useState('')
  const load = useCallback(async () => { try { setMembers(await api.members()); if (me.isAdmin) setInvites(await api.invites()); setError('') } catch (e) { setError(errorText(e)) } }, [api, me.isAdmin])
  useEffect(() => { void load() }, [load])
  const act = async (f: () => Promise<unknown>, done: string) => { try { await f(); await load(); toast(done) } catch (e) { toast(errorText(e)) } }
  const share = async (code: string) => {
    const url = inviteLink(code)
    try { if (navigator.share) await navigator.share({ title: 'ספר הבישול שלנו', url }); else { await navigator.clipboard.writeText(url); toast('הקישור הועתק') } } catch (e) { if ((e as Error).name !== 'AbortError') toast('לא הצלחנו להעתיק. אפשר לסמן את הקישור ולהעתיק.') }
  }
  const exportAll = () => {
    const u = URL.createObjectURL(new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), recipes }, null, 2)], { type: 'application/json' }))
    const a = document.createElement('a'); a.href = u; a.download = `cookbook-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000)
  }
  return <><header className="top"><h1>הקבוצה</h1><p>רק מי שהוזמן רואה את המתכונים</p></header><div className="pad stack narrow">
    {error && <p className="warn" role="alert">{error}</p>}
    {me.isAdmin && <><button className="btn p" onClick={() => act(() => api.createInvite(), 'הקישור מוכן. אפשר לשלוח אותו')}>יצירת קישור הזמנה</button>
      {invites.map(i => <div className="step" key={i.code}><b className="url">{inviteLink(i.code)}</b><p className="note">תקף עד {new Date(i.expiresAt).toLocaleDateString('he-IL')}, לכמה מצטרפים. כל מי שיש לו את הקישור יכול להצטרף.</p><div className="two"><button className="btn" onClick={() => share(i.code)}>שליחה</button><button className="btn" onClick={() => act(() => api.revokeInvite(i.code), 'הקישור בוטל')}>ביטול הקישור</button></div></div>)}</>}
    <div>{members.filter(m => m.active || me.isAdmin).map(m => <MemberRow key={`${m.userId}-${m.scanQuota}`} m={m} onChange={act} />)}</div>
    {me.isAdmin && <><button className="btn" onClick={exportAll}>ייצוא כל המתכונים לקובץ</button><p className="note">הקובץ כולל את הטקסט והדירוגים, בלי התמונות. כדאי לשמור עותק מדי פעם.</p></>}
    {!api.demo && <button className="btn" onClick={onSignOut}>יציאה מהחשבון</button>}</div></>
}
