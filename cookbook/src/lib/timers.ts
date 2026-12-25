export interface RunningTimer {
  /** `${recipeId}/${step}/${index}` */
  key: string
  label: string; title: string; totalMs: number
  /** Running: the wall-clock end, so closing the app does not stop time. Paused: what was left. */
  endsAt?: number; leftMs?: number
  reported?: boolean
}
type Store = Pick<Storage, 'getItem' | 'setItem'>
const KEY = 'cookbook-timers'

export const remainingMs = (t: RunningTimer, now = Date.now()): number => Math.max(0, t.endsAt !== undefined ? t.endsAt - now : (t.leftMs ?? 0))
export const isExpired = (t: RunningTimer, now = Date.now()): boolean => t.endsAt !== undefined && t.endsAt <= now

export function createTimers(store: Store) {
  const read = (): Record<string, RunningTimer> => { try { return JSON.parse(store.getItem(KEY) ?? '{}') ?? {} } catch { return {} } }
  const write = (t: Record<string, RunningTimer>) => { try { store.setItem(KEY, JSON.stringify(t)) } catch { /* storage blocked */ } }
  const put = (t: RunningTimer) => write({ ...read(), [t.key]: t })
  return {
    list: () => Object.values(read()),
    get: (key: string): RunningTimer | undefined => read()[key],
    start(key: string, x: { minutes: number; label: string; title: string }, now = Date.now()) { const totalMs = x.minutes * 60_000; put({ key, label: x.label, title: x.title, totalMs, endsAt: now + totalMs }) },
    pause(key: string, now = Date.now()) { const t = read()[key]; if (t && !isExpired(t, now)) { const { endsAt: _, ...rest } = t; put({ ...rest, leftMs: remainingMs(t, now) }) } },
    resume(key: string, now = Date.now()) { const t = read()[key]; if (t && t.endsAt === undefined) { const { leftMs: _, ...rest } = t; put({ ...rest, endsAt: now + remainingMs(t, now) }) } },
    reset(key: string) { const { [key]: _, ...rest } = read(); write(rest) },
    /** Timers that ended since the last call. */
    takeExpired(now = Date.now()): RunningTimer[] {
      const all = read(), done = Object.values(all).filter(t => isExpired(t, now) && !t.reported)
      if (done.length) { for (const t of done) all[t.key] = { ...t, reported: true }; write(all) }
      return done
    },
  }
}

export function formatClock(ms: number): string {
  const n = Math.ceil(ms / 1000), p = (x: number) => String(x).padStart(2, '0'), h = Math.floor(n / 3600)
  return `${h ? `${h}:` : ''}${p(Math.floor((n % 3600) / 60))}:${p(n % 60)}`
}
