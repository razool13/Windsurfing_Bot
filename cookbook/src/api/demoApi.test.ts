import { beforeEach, expect, test } from 'vitest'
import type { Api } from './api'
import type { RecipeDraft } from '../domain/types'
import { createDemoApi } from './demoApi'

let store: Map<string, string>, api: Api
const storage = () => ({ getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) })
const draft: RecipeDraft = { title: 'חדש', description: '', category: 'אחר', ground: false, servings: '', ingredients: [], steps: [], notes: '', source: '' }
const jpg = () => new Blob(['x'], { type: 'image/jpeg' })
beforeEach(() => { store = new Map(); api = createDemoApi(storage(), 0) })

test('a saved recipe is there after reload, as mine', async () => {
  const saved = await api.saveRecipe('new-1', draft, true)
  const again = createDemoApi(storage(), 0); const me = (await again.session())!
  expect((await again.listRecipes()).find(r => r.id === saved.id)).toMatchObject({ title: 'חדש', ownerId: me.userId })
})
test('saving the same new recipe twice after a lost reply makes one recipe', async () => {
  await api.saveRecipe('new-1', draft, true); await api.saveRecipe('new-1', { ...draft, title: 'שני' }, true)
  expect((await api.listRecipes()).filter(r => r.id === 'new-1').map(r => r.title)).toEqual(['שני'])
})
test('edit keeps the ratings', async () => {
  await api.saveRecipe('new-1', draft, true); await api.addCook('new-1', { rating: 4, note: 'טוב' })
  const r = await api.saveRecipe('new-1', { ...draft, title: 'ב' }, false)
  expect(r.cooks).toHaveLength(1)
})
test('cannot edit a friend\'s recipe', async () => {
  const me = (await api.session())!; const other = (await api.listRecipes()).find(r => r.ownerId !== me.userId)!
  await expect(api.saveRecipe(other.id, draft, false)).rejects.toMatchObject({ code: 'not_allowed' })
})
test('delete recipe and rating', async () => {
  await api.saveRecipe('new-1', draft, true); await api.addCook('new-1', { rating: 4, note: '' })
  const r = (await api.listRecipes()).find(x => x.id === 'new-1')!
  await api.deleteCook(r.cooks[0]!); expect((await api.listRecipes()).find(x => x.id === 'new-1')!.cooks).toHaveLength(0)
  await api.deleteRecipe(r); expect((await api.listRecipes()).some(x => x.id === 'new-1')).toBe(false)
})
test('a scan ends with a draft, and disappears once discarded', async () => {
  const id = await api.startScan([jpg()]); const s = await api.getScan(id)
  expect(s.status).toBe('done'); expect(s.draft?.title).toBeTruthy(); expect(await api.scanImages(s)).toHaveLength(1)
  expect(await api.listScans()).toHaveLength(1); await api.discardScan(s); expect(await api.listScans()).toHaveLength(0)
})
test('invites and members', async () => {
  const i = await api.createInvite(); expect((await api.invites()).map(x => x.code)).toContain(i)
  await api.revokeInvite(i); expect(await api.invites()).toHaveLength(0)
  const m = (await api.members()).find(x => x.role === 'member')!; await api.setMemberActive(m.userId, false)
  expect((await api.members()).find(x => x.userId === m.userId)!.active).toBe(false)
})
