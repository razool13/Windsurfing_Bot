import { expect, test } from 'vitest'
import type { RecipeDraft, Step } from '../domain/types'
import { draftToRow, rowToRecipe, rowToScan } from './mapping'
import { errorText, toApiError } from './errors'

const full: Step = {
  method: 'sous_vide', text: 'א', tempC: 54.5, targetC: 0, thicknessCm: 4, sear: true, wood: 'אלון', wrap: true, heat: 'ישיר',
  sideMinutes: 1.5, ovenMode: 'טורבו', pan: '30×40', vessel: 'סיר', timers: [{ label: 'עם עצם', min: 3, max: 4 }],
}
const draft: RecipeDraft = {
  title: 'x', description: 'd', category: 'עוף', ground: true, servings: '4', photoPath: 'u/p.jpg',
  ingredients: [{ name: 'מלח', amount: '1', group: 'לבצק' }], steps: [full], notes: 'n', source: 's', basedOnText: 'b',
}
const row = (x: object = {}) => ({ id: 'r', owner_id: 'o', owner_name: 'דנה', created_at: '2026-01-01', cooks: [], ...draftToRow(draft), ...x })

test('every field survives a round trip', () => {
  expect(rowToRecipe(row())).toEqual({ ...draft, id: 'r', ownerId: 'o', ownerName: 'דנה', createdAt: '2026-01-01', cooks: [] })
})
test('scan doubts are not saved', () => {
  const r = draftToRow({ ...draft, ingredients: [{ name: 'a', amount: '', uncertain: true }], steps: [{ ...full, uncertain: ['tempC'] }] })
  expect(JSON.stringify(r)).not.toContain('uncertain')
})
test('damaged steps from the database do not break the app', () => {
  const r = rowToRecipe(row({ steps: [null, {}, { method: 'nope', text: 5, timers: [{ min: 'x' }, { min: 5 }] }], ingredients: [null, 'a', { name: 'b' }] }))
  expect(r.steps.map(s => s.method)).toEqual(['prep', 'prep'])
  expect(r.steps[1]!.timers).toEqual([{ label: '', min: 5, max: 5 }])
  expect(r.ingredients).toEqual([{ name: 'b', amount: '' }])
})
test('cooks are newest first', () => {
  const c = (id: string, created_at: string) => ({ id, recipe_id: 'r', user_id: 'u', user_name: 'n', rating: 5, note: '', photo_path: null, created_at })
  expect(rowToRecipe(row({ cooks: [c('old', '2026-01-01'), c('new', '2026-02-01')] })).cooks.map(x => x.id)).toEqual(['new', 'old'])
})
const now = Date.parse('2026-01-01T12:00:00Z')
const scan = (status: string, created_at: string, result: unknown = null) => rowToScan({ id: 's', status, image_paths: ['a'], result, error: null, created_at }, now)
test('a pending scan older than 5 minutes is failed', () => {
  expect(scan('pending', '2026-01-01T11:54:00Z').status).toBe('failed')
  expect(scan('pending', '2026-01-01T11:54:00Z').error).toBeTruthy()
  expect(scan('pending', '2026-01-01T11:56:00Z').status).toBe('pending')
})
test('a finished scan carries the draft', () => {
  const s = scan('done', '2026-01-01T11:54:00Z', { draft, sourceLines: ['l'], uncertain: ['q'] })
  expect(s.draft?.title).toBe('x'); expect(s.sourceLines).toEqual(['l']); expect(s.uncertain).toEqual(['q'])
})
test.each([
  ['TypeError: Failed to fetch', 'offline'], ['invalid_invite', 'invalid_invite'], ['quota', 'quota'],
  ['new row violates row-level security policy for table "recipes"', 'not_allowed'], ['boom', 'unknown'],
])('%s → %s, with a Hebrew message', (m, code) => {
  const e = toApiError({ message: m }); expect(e.code).toBe(code); expect(errorText(e)).toMatch(/[א-ת]/); expect(errorText(e)).not.toContain('boom')
})
test('a paused server is told apart from no network', () => expect(toApiError({ message: 'x', status: 540 }).code).toBe('paused'))
