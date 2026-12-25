import type { Category, Method, Recipe } from './types.ts'
import { totalMinutes } from './time'

export interface Filter { q?: string; method?: Method; category?: Category; maxMinutes?: number; mineId?: string }

export function filterRecipes(list: Recipe[], f: Filter): Recipe[] {
  const words = (f.q ?? '').toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter(r => {
    if (f.mineId && r.ownerId !== f.mineId) return false
    if (f.category && r.category !== f.category) return false
    if (f.method && !r.steps.some(s => s.method === f.method)) return false
    if (f.maxMinutes) {
      const total = totalMinutes(r)
      if (!total || total > f.maxMinutes) return false
    }
    const text = [r.title, ...r.ingredients.map(i => i.name)].join('\n').toLowerCase()
    return words.every(w => text.includes(w))
  })
}
