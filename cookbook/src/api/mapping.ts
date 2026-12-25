import type { Cook, Recipe, RecipeDraft } from '../domain/types'
import { str, strings, toCategory, toIngredients, toSteps } from '../domain/normalize'
import type { Scan } from './api'

export const PENDING_LIMIT_MS = 5 * 60_000

export interface CookRow { id: string; recipe_id: string; user_id: string | null; user_name: string; rating: number; note: string; photo_path: string | null; created_at: string }
export interface RecipeRow {
  id: string; owner_id: string | null; owner_name: string; title: string; description: string; category: string; ground: boolean; servings: string
  photo_path: string | null; ingredients: unknown; steps: unknown; notes: string; source: string; based_on_text: string | null; created_at: string; cooks?: CookRow[]
}
export interface ScanRow { id: string; status: string; image_paths: string[]; result: unknown; error: string | null; created_at: string }

export const draftToRow = (d: RecipeDraft) => ({
  title: d.title.trim(), description: d.description, category: d.category, ground: d.ground, servings: d.servings,
  photo_path: d.photoPath ?? null,
  ingredients: d.ingredients.map(({ uncertain: _, ...i }) => i),
  steps: d.steps.map(({ uncertain: _, ...s }) => s),
  notes: d.notes, source: d.source, based_on_text: d.basedOnText ?? null,
})

export const rowToCook = (c: CookRow): Cook => ({
  id: c.id, recipeId: c.recipe_id, userId: c.user_id ?? '', userName: c.user_name, rating: c.rating, note: c.note,
  ...(c.photo_path && { photoPath: c.photo_path }), createdAt: c.created_at,
})

export const rowToRecipe = (r: RecipeRow): Recipe => ({
  id: r.id, ownerId: r.owner_id ?? '', ownerName: r.owner_name, title: r.title, description: r.description, category: toCategory(r.category),
  ground: r.ground, servings: r.servings, ...(r.photo_path && { photoPath: r.photo_path }),
  ingredients: toIngredients(r.ingredients), steps: toSteps(r.steps), notes: r.notes, source: r.source,
  ...(r.based_on_text && { basedOnText: r.based_on_text }), createdAt: r.created_at,
  cooks: (r.cooks ?? []).map(rowToCook).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
})

/** The scan function writes { draft, sourceLines, uncertain }. */
export function rowToScan(r: ScanRow, now = Date.now()): Scan {
  const base = { id: r.id, imagePaths: r.image_paths, createdAt: r.created_at, sourceLines: [], uncertain: [] }
  if (r.status === 'pending')
    return now - Date.parse(r.created_at) > PENDING_LIMIT_MS ? { ...base, status: 'failed', error: 'הסריקה נקטעה. נסו שוב.' } : { ...base, status: 'pending' }
  const res = (r.result ?? {}) as Record<string, unknown>, d = res.draft as RecipeDraft | undefined
  if (r.status !== 'done' || !d) return { ...base, status: 'failed', error: r.error ?? 'הסריקה נכשלה. נסו שוב.' }
  return { ...base, status: 'done', draft: d, sourceLines: strings(res.sourceLines), uncertain: strings(res.uncertain).filter(s => str(s)) }
}
