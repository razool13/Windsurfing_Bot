import { beforeEach, expect, test } from 'vitest'
import { createTimers, remainingMs } from './timers'

let data: Map<string, string>
const store = () => ({ getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) })
const MIN = 60_000, info = { minutes: 10, label: 'צלייה', title: 'דג' }
beforeEach(() => { data = new Map() })
const left = (key: string, now: number) => remainingMs(createTimers(store()).get(key)!, now)

test('keeps true time after the app was closed', () => { createTimers(store()).start('a', info, 0); expect(left('a', 4 * MIN)).toBe(6 * MIN) })
test('never goes below zero', () => { createTimers(store()).start('a', info, 0); expect(left('a', 99 * MIN)).toBe(0) })
test('pause and resume keep the remainder', () => {
  const t = createTimers(store()); t.start('a', info, 0); t.pause('a', 3 * MIN); expect(left('a', 50 * MIN)).toBe(7 * MIN)
  t.resume('a', 60 * MIN); expect(left('a', 62 * MIN)).toBe(5 * MIN)
})
test('two timers run side by side', () => {
  const t = createTimers(store()); t.start('a', info, 0); t.start('b', { ...info, minutes: 2 }, MIN)
  expect([left('a', 2 * MIN), left('b', 2 * MIN)]).toEqual([8 * MIN, MIN]); expect(t.list()).toHaveLength(2)
})
test('an expired timer is reported once', () => {
  const t = createTimers(store()); t.start('a', info, 0); expect(t.takeExpired(9 * MIN)).toEqual([])
  expect(t.takeExpired(10 * MIN).map(x => x.key)).toEqual(['a']); expect(t.takeExpired(11 * MIN)).toEqual([])
  expect(createTimers(store()).takeExpired(12 * MIN)).toEqual([])
})
test('a paused timer does not expire', () => { const t = createTimers(store()); t.start('a', info, 0); t.pause('a', MIN); expect(t.takeExpired(99 * MIN)).toEqual([]) })
test('pausing an expired timer changes nothing', () => { const t = createTimers(store()); t.start('a', info, 0); t.pause('a', 11 * MIN); expect(t.takeExpired(12 * MIN)).toHaveLength(1) })
test('reset removes it', () => { const t = createTimers(store()); t.start('a', info, 0); t.reset('a'); expect(t.get('a')).toBeUndefined() })
test('damaged storage is ignored', () => { data.set('cookbook-timers', '{oops'); expect(createTimers(store()).list()).toEqual([]) })
