import { useEffect } from 'react'
import { warnings } from '../domain/safety'
import { formatMinutes, formatRange } from '../domain/time'
import { METHODS, type Recipe, type Timer } from '../domain/types'
import { allowSound } from '../lib/sound'
import { formatClock, isExpired, remainingMs } from '../lib/timers'
import { go } from './context'
import { Facts, Warnings } from './parts'
import { TimerBar, timers, useTick } from './TimerBar'

function useAwakeScreen() {
  useEffect(() => {
    let lock: WakeLockSentinel | undefined, gone = false
    const get = async () => { try { if (document.visibilityState === 'visible') { const l = await navigator.wakeLock?.request('screen'); if (gone) await l?.release(); else lock = l } } catch { /* unsupported or battery saver */ } }
    void get(); document.addEventListener('visibilitychange', get)
    return () => { gone = true; document.removeEventListener('visibilitychange', get); void lock?.release() }
  }, [])
}

function Clock({ id, timer, title, many }: { id: string; timer: Timer; title: string; many: boolean }) {
  const refresh = useTick(), t = timers.get(id), name = many && timer.label ? `: ${timer.label}` : ''
  const act = (f: () => void) => () => { allowSound(); f(); refresh() }
  const range = timer.max > timer.min
  return <div className="stack tight">{timer.label && <b className="center">{timer.label}</b>}
    <div className="clock" role="timer">{t ? (isExpired(t) ? 'הזמן עבר' : formatClock(remainingMs(t))) : formatClock(timer.min * 60_000)}</div>
    {range && <p className="hint">{formatRange(timer)}. הטיימר מצלצל אחרי {formatMinutes(timer.min)}, כדי לבדוק</p>}
    {!t && <button className="btn" onClick={act(() => timers.start(id, { minutes: timer.min, label: timer.label, title }))}>הפעלת הטיימר{name}</button>}
    {t && !isExpired(t) && <div className="two"><button className="btn" onClick={act(() => (t.endsAt !== undefined ? timers.pause(id) : timers.resume(id)))}>{t.endsAt !== undefined ? 'השהיה' : 'המשך'}{name}</button><button className="btn" onClick={act(() => timers.reset(id))}>איפוס{name}</button></div>}</div>
}

export function CookMode({ recipe: r, step }: { recipe: Recipe; step: number }) {
  useAwakeScreen()
  const n = Math.min(Math.max(0, step || 0), r.steps.length - 1), s = r.steps[n]
  if (!s) return <div className="cook"><p>אין שלבים במתכון הזה.</p><a className="btn" href={`#/r/${r.id}`}>יציאה</a></div>
  const last = n === r.steps.length - 1, at = `${r.id}/${n}/`
  return <main className="cook">
    <div className="stack"><div className="row"><b>{r.title}</b><a className="exit" href={`#/r/${r.id}`}>יציאה</a></div><div className="bars" role="img" aria-label={`שלב ${n + 1} מתוך ${r.steps.length}`}>{r.steps.map((_, i) => <i key={i} className={i <= n ? 'on' : ''} />)}</div><TimerBar except={at} /></div>
    <div className="stack"><h1>{METHODS[s.method]}</h1><Facts step={s} times={false} /></div>
    <div className="stack start"><p className="txt lines">{s.text}</p><Warnings list={warnings(s, r.category, r.ground)} />
      {r.ingredients.length > 0 && <details><summary>מצרכים</summary><ul className="ing">{r.ingredients.map((g, i) => <li key={i}><div><span>{g.name}</span><b>{g.amount}</b></div></li>)}</ul></details>}</div>
    <div className="stack">{s.timers.map((t, i) => <Clock key={at + i} id={at + i} timer={t} many={s.timers.length > 1} title={r.title} />)}{s.timers.length > 0 && <p className="hint">הטיימר מצלצל רק כשהאפליקציה פתוחה. לבישול ארוך כדאי להפעיל גם שעון מעורר.</p>}
      <div className="two"><button className="btn" disabled={!n} onClick={() => go(`r/${r.id}/cook/${n - 1}`, true)}>הקודם</button><button className="btn p" onClick={() => go(last ? `r/${r.id}/rate` : `r/${r.id}/cook/${n + 1}`, true)}>{last ? 'סיימנו' : 'השלב הבא'}</button></div></div>
  </main>
}
