import { useEffect, useState } from 'react'
import { createTimers, formatClock, isExpired, remainingMs } from '../lib/timers'
import { ring } from '../lib/sound'

export const timers = createTimers(localStorage)
const RING_FOR_MS = 60_000

/** Re-renders twice a second while the screen shows timers. */
export function useTick() {
  const [, set] = useState(0)
  useEffect(() => { const i = setInterval(() => set(n => n + 1), 500); return () => clearInterval(i) }, [])
  return () => set(n => n + 1)
}

/** Every timer except those the current screen already shows; also does the ringing for all of them. */
export function TimerBar({ except }: { except?: string }) {
  const refresh = useTick()
  useEffect(() => {
    const check = () => { timers.takeExpired(); if (timers.list().some(t => isExpired(t) && Date.now() - t.endsAt! < RING_FOR_MS)) ring() }
    const i = setInterval(check, 2000); return () => clearInterval(i)
  }, [])
  const shown = timers.list().filter(t => isExpired(t) || !except || !t.key.startsWith(except))
  return <div className="timers">{shown.map(t => {
    const [id, step] = t.key.split('/'), done = isExpired(t)
    return <div key={t.key} className={`mini row${done ? ' done' : ''}`} role={done ? 'alert' : undefined}><a href={`#/r/${id}/cook/${step}`}><span>{t.title}{t.label && `, ${t.label}`} </span><b>{done ? 'הזמן עבר' : formatClock(remainingMs(t))}</b></a>{done && <button onClick={() => { timers.reset(t.key); refresh() }}>סגירת הטיימר</button>}</div>
  })}</div>
}
