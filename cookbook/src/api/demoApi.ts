import type { Recipe } from '../domain/types'
import type { Api, Invite, Member, Scan } from './api'
import { ApiError } from './errors'
import { draftToRow, rowToRecipe } from './mapping'
import { DEMO_RECIPES, DEMO_SCAN } from './demoSeed'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
interface State { recipes: Recipe[]; members: Member[]; invites: Invite[]; scans: Scan[]; files: Record<string, string> }
const KEY = 'cookbook-demo', ME = 'me'

const toText = async (b: Blob) => { let s = ''; for (const x of new Uint8Array(await b.arrayBuffer())) s += String.fromCharCode(x); return btoa(s) }
const toBlob = (s: string) => new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'image/jpeg' })

/** The whole app without a server, for previews and browser tests. Everything stays in this browser. */
export function createDemoApi(store: Store = localStorage, scanMs = 1500): Api {
  const fresh = (): State => ({
    recipes: structuredClone(DEMO_RECIPES), invites: [], scans: [], files: {},
    members: [ME, 'יואב', 'דנה', 'מיכל'].map((u, i) => ({ userId: u, name: i ? u : 'אני', role: i ? 'member' : 'admin', active: true, scanQuota: 30 })),
  })
  const read = (): State => JSON.parse(store.getItem(KEY) ?? 'null') ?? fresh()
  const change = <T>(f: (s: State) => T): T => { if (globalThis.navigator?.onLine === false) throw new ApiError('offline'); const s = read(), r = f(s); store.setItem(KEY, JSON.stringify(s)); return r }
  const own = (s: State, id: string) => { const r = s.recipes.find(x => x.id === id); if (r && r.ownerId !== ME) throw new ApiError('not_allowed'); return r }
  const put = async (b: Blob) => { const p = `${ME}/${crypto.randomUUID()}.jpg`, t = await toText(b); change(s => { s.files[p] = t }); return p }
  const file = (p: string) => { const f = read().files[p]; if (!f) throw new ApiError('unknown'); return toBlob(f) }
  const seen = (s: Scan): Scan => Date.now() - Date.parse(s.createdAt) < scanMs ? { id: s.id, status: 'pending', imagePaths: s.imagePaths, createdAt: s.createdAt, sourceLines: [], uncertain: [] } : s

  return {
    demo: true,
    session: async () => ({ userId: ME, suggestedName: 'אני' }),
    onSignedOut: () => () => undefined,
    signIn: async () => undefined,
    signOut: async () => undefined,
    membership: async () => ({ state: 'active', name: 'אני', isAdmin: true, scanQuota: 30, scansUsed: 0 }),
    join: async () => undefined,
    claimAdmin: async () => undefined,
    listRecipes: async () => read().recipes,
    saveRecipe: async (id, draft) => change(s => {
      const old = own(s, id)
      const r = { ...rowToRecipe({ id, owner_id: ME, owner_name: 'אני', created_at: old?.createdAt ?? new Date().toISOString(), ...draftToRow(draft) }), cooks: old?.cooks ?? [] }
      if (old) s.recipes[s.recipes.indexOf(old)] = r; else s.recipes.unshift(r)
      return r
    }),
    deleteRecipe: async r => change(s => { s.recipes = s.recipes.filter(x => x.id !== r.id) }),
    addCook: async (recipeId, c) => change(s => { s.recipes.find(x => x.id === recipeId)?.cooks.unshift({ ...c, id: crypto.randomUUID(), recipeId, userId: ME, userName: 'אני', createdAt: new Date().toISOString() }) }),
    deleteCook: async c => change(s => { for (const r of s.recipes) r.cooks = r.cooks.filter(x => x.id !== c.id) }),
    members: async () => read().members,
    setMemberActive: async (u, active) => change(s => { for (const m of s.members) if (m.userId === u) m.active = active }),
    setScanQuota: async (u, q) => change(s => { for (const m of s.members) if (m.userId === u) m.scanQuota = q }),
    invites: async () => read().invites,
    createInvite: async () => change(s => { const code = crypto.randomUUID().replaceAll('-', ''); s.invites.unshift({ code, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() }); return code }),
    revokeInvite: async code => change(s => { s.invites = s.invites.filter(i => i.code !== code) }),
    uploadPhoto: put,
    photo: async p => file(p),
    deletePhoto: async p => change(s => { delete s.files[p] }),
    async startScan(images) {
      const imagePaths: string[] = []
      for (const b of images) imagePaths.push(await put(b))
      return change(s => { const id = crypto.randomUUID(); s.scans.unshift({ id, status: 'done', imagePaths, createdAt: new Date().toISOString(), ...structuredClone(DEMO_SCAN) }); return id })
    },
    async getScan(id) { const s = read().scans.find(x => x.id === id); if (!s) throw new ApiError('unknown'); return seen(s) },
    listScans: async () => read().scans.map(seen),
    scanImages: async s => s.imagePaths.map(file),
    discardScan: async s => change(x => { x.scans = x.scans.filter(y => y.id !== s.id); for (const p of s.imagePaths) delete x.files[p] }),
  }
}
