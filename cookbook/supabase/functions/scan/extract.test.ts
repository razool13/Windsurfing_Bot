import { expect, test } from 'vitest'
import { buildRequest, httpMessage, parseResponse, ScanError } from './extract'

const step = { method: 'bake', text: 'אופים', temperature_c: 200, target_internal_c: null, thickness_cm: null, sear: null, wood: null, wrap: null, heat: null, side_minutes: null, oven_mode: null, pan: null, vessel: null, timers: [{ label: 'בלי עצם', minutes_min: 15, minutes_max: 15 }, { label: 'עם עצם', minutes_min: 25, minutes_max: 30 }], uncertain_fields: [] }
const recipe = { is_recipe: true, source_lines: ['l1'], title: 'דג', servings: '4', category: 'דגים', ground: false, ingredients: [{ group: null, name: 'לימון', amount: '2', original_amount: '2', uncertain: false }], steps: [step], notes: ['טיפ א', 'טיפ ב'], uncertain: ['משהו'] }
const reply = (o: unknown, finishReason = 'STOP') => ({ candidates: [{ finishReason, content: { parts: [{ thought: true, text: 'hmm' }, { text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] })
const fail = (r: unknown) => { try { parseResponse(r) } catch (e) { expect(e).toBeInstanceOf(ScanError); return (e as Error).message } throw new Error('did not fail') }

test('a full page becomes a draft', () => {
  const { draft, sourceLines, uncertain } = parseResponse(reply(recipe))
  expect(draft).toMatchObject({ title: 'דג', servings: '4', category: 'דגים', ground: false, notes: 'טיפ א\nטיפ ב', ingredients: [{ name: 'לימון', amount: '2' }] })
  expect(draft.steps[0]).toEqual({ method: 'bake', text: 'אופים', tempC: 200, timers: [{ label: 'בלי עצם', min: 15, max: 15 }, { label: 'עם עצם', min: 25, max: 30 }] })
  expect(sourceLines).toEqual(['l1']); expect(uncertain).toEqual(['משהו'])
})
test('missing values stay empty, never zero', () => {
  const d = parseResponse(reply({ ...recipe, servings: null, ingredients: [{ group: null, name: 'שום', amount: null, original_amount: null, uncertain: true }], steps: [{ ...step, temperature_c: null, timers: [] }] })).draft
  expect(d.servings).toBe(''); expect(d.ingredients[0]).toEqual({ name: 'שום', amount: '', uncertain: true }); expect(d.steps[0]).not.toHaveProperty('tempC'); expect(d.steps[0]!.timers).toEqual([])
})
test('a converted amount shows what the book says', () => {
  const amount = (a: string | null, o: string | null) => parseResponse(reply({ ...recipe, ingredients: [{ group: null, name: 'x', amount: a, original_amount: o, uncertain: false }] })).draft.ingredients[0]!.amount
  expect(amount('21 גרם', '3/4 ounce')).toBe('21 גרם (במקור: 3/4 ounce)'); expect(amount('1.5 כוסות', '1 1/2 cups')).toBe('1.5 כוסות (במקור: 1 1/2 cups)')
  expect(amount('50 גרם', '50 גרם')).toBe('50 גרם'); expect(amount('2 חופנים', '2 חופנים של זיתים')).toBe('2 חופנים'); expect(amount(null, '3 tbsp')).toBe('3 tbsp')
})
test('uncertain fields are marked by the app\'s names', () => {
  expect(parseResponse(reply({ ...recipe, steps: [{ ...step, uncertain_fields: ['temperature_c', 'timers', 'nonsense'] }] })).draft.steps[0]!.uncertain).toEqual(['tempC', 'timers'])
})
test('unknown method or category falls back', () => {
  const d = parseResponse(reply({ ...recipe, category: 'חייזר', steps: [{ ...step, method: 'general' }] })).draft; expect(d.category).toBe('אחר'); expect(d.steps[0]!.method).toBe('prep')
})
test('a page without a recipe', () => { expect(fail(reply({ ...recipe, is_recipe: false }))).toContain('לא נמצא מתכון'); expect(fail(reply({ ...recipe, ingredients: [], steps: [] }))).toContain('לא נמצא מתכון') })
test('cut, damaged or empty replies are readable failures', () => {
  for (const r of [reply('{"title": "x'), reply(recipe, 'MAX_TOKENS'), reply('null'), {}, null, { promptFeedback: { blockReason: 'OTHER' } }]) expect(fail(r)).toMatch(/[א-ת]/)
  expect(fail(reply(recipe, 'MAX_TOKENS'))).toContain('ארוך')
})
test('a reply blocked for quoting a book suggests typing', () => expect(fail({ candidates: [{ finishReason: 'RECITATION' }] })).toContain('להקליד'))
test('the daily limit says tomorrow, a momentary one says a minute', () => {
  const body = (q: string) => JSON.stringify({ error: { details: [{ violations: [{ quotaId: q }] }] } })
  expect(httpMessage(429, body('GenerateRequestsPerDayPerProjectPerModel-FreeTier'))).toContain('נסו שוב מחר'); expect(httpMessage(429, '')).toContain('נסו שוב מחר')
  expect(httpMessage(429, body('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'))).toContain('בעוד דקה')
  expect(httpMessage(503, '')).toContain('עמוס'); expect(httpMessage(403, 'API key abc')).not.toContain('abc')
})
test('the request carries every page in order, then the instructions', () => {
  const b = buildRequest(['AAA', 'BBB']); const parts = b.contents[0]!.parts
  expect(parts.slice(0, 2).map(p => 'inline_data' in p && p.inline_data.data)).toEqual(['AAA', 'BBB']); expect('text' in parts[2]!).toBe(true)
})
test('a reply split into parts is joined exactly', () => {
  const j = JSON.stringify({ ...recipe, title: 'דג בתנור' }), cut = j.indexOf('דג ') + 3
  expect(parseResponse({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: j.slice(0, cut) }, { text: j.slice(cut) }] } }] }).draft.title).toBe('דג בתנור')
})
