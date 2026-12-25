import { describe, expect, test } from 'vitest'
import type { Category, Recipe, Step } from './types'
import { warnings } from './safety'
import { formatMinutes, formatRange, stepMinutes, totalMinutes } from './time'
import { filterRecipes } from './search'

const timer = (min: number, max = min) => ({ label: '', min, max })
const step = (s: Partial<Step>): Step => ({ method: 'grill', text: '', timers: [], ...s })
const warns = (s: Partial<Step>, c: Category, ground = false) => warnings(step(s), c, ground).length > 0

describe('internal target temperature', () => {
  test.each([
    [73, 'עוף', false, true], [74, 'עוף', false, false],
    [70, 'בקר', true, true], [71, 'בקר', true, false],
    [73, 'עוף', true, true], [74, 'עוף', true, false],
    [62, 'בקר', false, true], [63, 'בקר', false, false],
    [62, 'טלה', false, true], [70, 'טלה', true, true],
    [62, 'דגים', false, true], [63, 'דגים', false, false],
    [50, 'ירקות', false, false],
  ] as const)('%s° in %s, ground %s → warns %s', (targetC, category, ground, expected) => {
    expect(warns({ targetC }, category, ground)).toBe(expected)
  })
  test('names the recommended temperature', () => {
    expect(warnings(step({ targetC: 70 }), 'עוף', false)[0]).toContain('74°')
  })
  test('whole cuts below the limit mention the 3 minute rest', () => {
    expect(warnings(step({ targetC: 60 }), 'בקר', false)[0]).toContain('3 דקות מנוחה')
  })
  test('sous vide is not judged by the regular target table', () => {
    expect(warns({ method: 'sous_vide', tempC: 56, targetC: 56, timers: [timer(120)] }, 'בקר')).toBe(false)
  })
  test('no target, no warning', () => expect(warns({}, 'עוף')).toBe(false))
})

describe('sous vide', () => {
  const sv = (tempC: number, t: ReturnType<typeof timer>[], extra: Partial<Step> = {}) => ({ method: 'sous_vide' as const, tempC, timers: t, ...extra })
  test('54° for over 4 hours warns', () => expect(warns(sv(54, [timer(241)]), 'בקר')).toBe(true))
  test('54° for exactly 4 hours does not', () => expect(warns(sv(54, [timer(240)]), 'בקר')).toBe(false))
  test('54.4° for 10 hours does not', () => expect(warns(sv(54.4, [timer(600)]), 'בקר')).toBe(false))
  test('a range is judged by its maximum', () => expect(warns(sv(54, [timer(200, 300)]), 'בקר')).toBe(true))
  test('poultry at 59° warns', () => expect(warns(sv(59, [timer(90)], { thicknessCm: 3 }), 'עוף')).toBe(true))
  test('poultry at 60° with thickness and time does not', () => expect(warns(sv(60, [timer(90)], { thicknessCm: 3 }), 'עוף')).toBe(false))
  test('poultry without thickness warns', () => expect(warns(sv(65, [timer(90)]), 'עוף')).toBe(true))
  test('poultry without time warns', () => expect(warns(sv(65, [], { thicknessCm: 3 }), 'עוף')).toBe(true))
  test('poultry without a temperature warns', () => expect(warns({ method: 'sous_vide', thicknessCm: 3, timers: [timer(90)] }, 'עוף')).toBe(true))
})

describe('time', () => {
  test('alternative timers in one step count once, by the longest', () => expect(stepMinutes(step({ timers: [timer(15), timer(25)] }))).toBe(25))
  test('total adds up the steps', () => expect(totalMinutes({ steps: [step({ timers: [timer(3, 4)] }), step({ timers: [timer(60)] }), step({})] })).toBe(64))
  test.each([[45, '45 דק׳'], [95, '1:35 שעות'], [120, '2 שעות'], [60, 'שעה'], [119.8, '2 שעות'], [1.5, '1.5 דק׳']])('%s minutes', (n, s) => expect(formatMinutes(n)).toBe(s))
  test('range', () => expect(formatRange({ label: '', min: 3, max: 4 })).toBe('3–4 דק׳'))
  test('fixed', () => expect(formatRange({ label: '', min: 30, max: 30 })).toBe('30 דק׳'))
  test('long range', () => expect(formatRange({ label: '', min: 90, max: 120 })).toBe('1:30 שעות עד 2 שעות'))
})

describe('search', () => {
  const r = (id: string, x: Partial<Recipe>): Recipe => ({ id, ownerId: 'a', ownerName: '', title: '', description: '', category: 'בקר', ground: false, servings: '', ingredients: [], steps: [], notes: '', source: '', createdAt: '', cooks: [], ...x })
  const list = [
    r('1', { title: 'בריסקט', steps: [step({ method: 'smoke', timers: [timer(600)] })] }),
    r('2', { title: 'פרגיות', ownerId: 'b', category: 'עוף', ingredients: [{ name: 'פפריקה', amount: '' }], steps: [step({ method: 'grill', timers: [timer(20)] })] }),
    r('3', { title: 'Pasta', category: 'אחר', steps: [step({ method: 'cook' })] }),
  ]
  const ids = (f: Parameters<typeof filterRecipes>[1]) => filterRecipes(list, f).map(x => x.id)
  test('by title', () => expect(ids({ q: ' בריס ' })).toEqual(['1']))
  test('by ingredient', () => expect(ids({ q: 'פפריקה' })).toEqual(['2']))
  test('ignores letter case', () => expect(ids({ q: 'pasta' })).toEqual(['3']))
  test('every word must match', () => expect(ids({ q: 'פרגיות פפריקה' })).toEqual(['2']))
  test('filters combine', () => {
    expect(ids({ method: 'grill', category: 'עוף', maxMinutes: 30 })).toEqual(['2'])
    expect(ids({ method: 'grill', category: 'בקר' })).toEqual([])
  })
  test('a recipe without any time is not claimed to be quick', () => expect(ids({ maxMinutes: 30 })).toEqual(['2']))
  test('mine', () => expect(ids({ mineId: 'b' })).toEqual(['2']))
})
