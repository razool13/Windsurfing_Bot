import type { Cook, Recipe, RecipeDraft } from '../domain/types'

export interface Session { userId: string; suggestedName: string }
export interface Membership { state: 'none' | 'active' | 'removed'; name: string; isAdmin: boolean; scanQuota: number; scansUsed: number }
export interface Member { userId: string; name: string; role: 'admin' | 'member'; active: boolean; scanQuota: number }
export interface Invite { code: string; expiresAt: string }
export interface Scan {
  id: string; status: 'pending' | 'done' | 'failed'; imagePaths: string[]; createdAt: string
  draft?: RecipeDraft; sourceLines: string[]; uncertain: string[]; error?: string
}

/** Everything the screens need from the outside. Methods throw ApiError. Images are JPEG blobs. */
export interface Api {
  readonly demo: boolean
  session(): Promise<Session | null>
  onSignedOut(cb: () => void): () => void
  signIn(): Promise<void>
  signOut(): Promise<void>
  membership(): Promise<Membership>
  join(code: string, name: string): Promise<void>
  claimAdmin(name: string): Promise<void>

  listRecipes(): Promise<Recipe[]>
  /** `id` is chosen by the caller, so repeating a save whose reply was lost does not create a second recipe. */
  saveRecipe(id: string, draft: RecipeDraft, isNew: boolean): Promise<Recipe>
  deleteRecipe(r: Recipe): Promise<void>
  addCook(recipeId: string, c: { rating: number; note: string; photoPath?: string }): Promise<void>
  deleteCook(c: Cook): Promise<void>

  members(): Promise<Member[]>
  setMemberActive(userId: string, active: boolean): Promise<void>
  setScanQuota(userId: string, quota: number): Promise<void>
  /** Live invites only. */
  invites(): Promise<Invite[]>
  createInvite(): Promise<string>
  revokeInvite(code: string): Promise<void>

  uploadPhoto(b: Blob): Promise<string>
  photo(path: string): Promise<Blob>
  /** Best effort; never throws. */
  deletePhoto(path: string): Promise<void>
  startScan(images: Blob[]): Promise<string>
  getScan(id: string): Promise<Scan>
  /** Scans not yet saved or discarded, newest first. */
  listScans(): Promise<Scan[]>
  scanImages(s: Scan): Promise<Blob[]>
  discardScan(s: Scan): Promise<void>
}
