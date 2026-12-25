import { createClient, FunctionsHttpError } from '@supabase/supabase-js'
import type { Api, Member } from './api'
import { ApiError, toApiError } from './errors'
import { draftToRow, rowToRecipe, rowToScan, type RecipeRow, type ScanRow } from './mapping'

const SCAN_KEEP_MS = 7 * 86_400_000

export function createSupabaseApi(url: string, key: string): Api {
  const db = createClient(url, key, { auth: { flowType: 'pkce' } })

  /** Unwraps supabase-js replies: data on success, ApiError otherwise. */
  async function ok<T>(p: PromiseLike<{ data: T; error: unknown; status?: number }>): Promise<NonNullable<T>> {
    let r
    try { r = await p } catch (e) { throw toApiError(e) }
    if (r.error) throw toApiError({ message: (r.error as Error).message, status: (r.error as { status?: number }).status ?? r.status })
    return r.data as NonNullable<T>
  }
  const rpc = <T = unknown>(name: string, args: object = {}) => ok(db.rpc(name, args) as PromiseLike<{ data: T; error: unknown }>)
  const uid = async () => {
    const id = (await db.auth.getSession()).data.session?.user.id
    if (!id) throw new ApiError('not_member')
    return id
  }
  const upload = async (bucket: string, b: Blob) => {
    const path = `${await uid()}/${crypto.randomUUID()}.jpg`
    await ok(db.storage.from(bucket).upload(path, b, { contentType: 'image/jpeg' }))
    return path
  }
  /** File removal is housekeeping: the row is already gone, so a failure here must not look like a failed action. */
  const removeFiles = async (bucket: string, paths: (string | undefined)[]) => {
    const p = paths.filter(x => x !== undefined)
    if (p.length) await db.storage.from(bucket).remove(p).catch(() => undefined)
  }
  const RECIPE = '*, cooks(*)'
  const SCAN = 'id, status, image_paths, result, error, created_at'

  const api: Api = {
    demo: false,
    async session() {
      const { data, error } = await db.auth.getSession()
      if (error) throw toApiError(error)
      const u = data.session?.user
      return u ? { userId: u.id, suggestedName: String(u.user_metadata.full_name ?? u.user_metadata.name ?? '') } : null
    },
    onSignedOut(cb) {
      const { data } = db.auth.onAuthStateChange(e => { if (e === 'SIGNED_OUT') cb() })
      return () => data.subscription.unsubscribe()
    },
    async signIn() {
      const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } })
      if (error) throw toApiError(error)
    },
    async signOut() { await db.auth.signOut({ scope: 'local' }) },
    async membership() {
      const m = await rpc<{ state: 'none' | 'active' | 'removed'; display_name?: string; role?: string; scan_quota?: number; scans_used?: number }>('my_membership')
      return { state: m.state, name: m.display_name ?? '', isAdmin: m.role === 'admin', scanQuota: m.scan_quota ?? 0, scansUsed: m.scans_used ?? 0 }
    },
    async join(p_code, p_name) { await rpc('redeem_invite', { p_code, p_name }) },
    async claimAdmin(p_name) { await rpc('claim_admin', { p_name }) },

    async listRecipes() {
      const rows = await ok(db.from('recipes').select(RECIPE).order('created_at', { ascending: false }))
      return (rows as RecipeRow[]).map(rowToRecipe)
    },
    async saveRecipe(id, draft, isNew) {
      const row = draftToRow(draft)
      if (isNew) {
        const { data, error, status } = await db.from('recipes').insert({ id, ...row }).select(RECIPE).single()
        if (!error) return rowToRecipe(data as RecipeRow)
        // Already there: the earlier attempt did arrive, so continue as an edit.
        if (error.code !== '23505') throw toApiError({ message: error.message, status })
      }
      const rows = await ok(db.from('recipes').update(row).eq('id', id).select(RECIPE))
      if (!rows[0]) throw new ApiError('not_allowed')
      return rowToRecipe(rows[0] as RecipeRow)
    },
    async deleteRecipe(r) {
      const gone = await ok(db.from('recipes').delete().eq('id', r.id).select('id'))
      if (!gone.length) throw new ApiError('not_allowed')
      await removeFiles('photos', [r.photoPath, ...r.cooks.map(c => c.photoPath)])
    },
    async addCook(recipe_id, c) { await ok(db.from('cooks').insert({ recipe_id, rating: c.rating, note: c.note, photo_path: c.photoPath ?? null })) },
    async deleteCook(c) {
      const gone = await ok(db.from('cooks').delete().eq('id', c.id).select('id'))
      if (!gone.length) throw new ApiError('not_allowed')
      await removeFiles('photos', [c.photoPath])
    },

    async members() {
      const rows = await ok(db.from('members').select('user_id, display_name, role, active, scan_quota').order('joined_at'))
      return rows.map((m): Member => ({ userId: m.user_id, name: m.display_name, role: m.role, active: m.active, scanQuota: m.scan_quota }))
    },
    async setMemberActive(p_user, p_active) { await rpc('set_member_active', { p_user, p_active }) },
    async setScanQuota(p_user, p_quota) { await rpc('set_scan_quota', { p_user, p_quota }) },
    async invites() {
      const rows = await ok(db.from('invites').select('code, expires_at').is('revoked_at', null).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }))
      return rows.map(i => ({ code: i.code as string, expiresAt: i.expires_at as string }))
    },
    createInvite: () => rpc<string>('create_invite'),
    async revokeInvite(p_code) { await rpc('revoke_invite', { p_code }) },

    uploadPhoto: b => upload('photos', b),
    photo: path => ok(db.storage.from('photos').download(path)),
    deletePhoto: p => removeFiles('photos', [p]),
    async startScan(images) {
      const paths: string[] = []
      // Once the server was asked, a lost reply may hide a scan that is running and needs its images.
      let maybeRunning = false
      try {
        for (const b of images) paths.push(await upload('scans', b))
        maybeRunning = true
        const { data, error } = await db.functions.invoke('scan', { body: { paths } })
        if (error instanceof FunctionsHttpError) {
          maybeRunning = false
          const body = await (error.context as Response).json().catch(() => ({})) as { error?: string }
          throw toApiError({ message: body.error ?? 'unknown' })
        }
        if (error) throw toApiError(error)
        return (data as { id: string }).id
      } catch (e) { if (!maybeRunning) await removeFiles('scans', paths); throw toApiError(e) }
    },
    async getScan(id) { return rowToScan(await ok(db.from('scans').select(SCAN).eq('id', id).single()) as ScanRow) },
    async listScans() {
      const rows = await ok(db.from('scans').select(SCAN).neq('image_paths', '{}').order('created_at', { ascending: false }))
      const scans = (rows as ScanRow[]).map(r => rowToScan(r)), old = (s: { createdAt: string }) => Date.now() - Date.parse(s.createdAt) > SCAN_KEEP_MS
      for (const s of scans.filter(old)) await api.discardScan(s).catch(() => undefined)
      return scans.filter(s => !old(s))
    },
    scanImages: s => Promise.all(s.imagePaths.map(p => ok(db.storage.from('scans').download(p)))),
    async discardScan(s) {
      await removeFiles('scans', s.imagePaths)
      await rpc('discard_scan', { p_id: s.id })
    },
  }
  return api
}
