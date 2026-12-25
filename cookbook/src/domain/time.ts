import type { Step, Timer } from './types.ts'

/** Timers inside one step are alternatives or run side by side, so the longest counts. */
export const stepMinutes = (s: Step): number => Math.max(0, ...s.timers.map(t => t.max))
export const totalMinutes = (r: { steps: Step[] }): number => r.steps.reduce((sum, s) => sum + stepMinutes(s), 0)

export function formatMinutes(n: number): string {
  if (n < 60) return `${n} דק׳`
  const whole = Math.round(n), h = Math.floor(whole / 60), m = whole % 60
  if (m) return `${h}:${String(m).padStart(2, '0')} שעות`
  return h === 1 ? 'שעה' : `${h} שעות`
}

export function formatRange(t: Timer): string {
  if (t.min === t.max) return formatMinutes(t.max)
  return t.max < 60 ? `${t.min}–${t.max} דק׳` : `${formatMinutes(t.min)} עד ${formatMinutes(t.max)}`
}
