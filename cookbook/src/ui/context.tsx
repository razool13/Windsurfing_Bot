import { createContext, useContext, useEffect, useState } from 'react'
import type { Api, Membership } from '../api/api'
import type { Recipe } from '../domain/types'

export interface AppState {
  api: Api; userId: string; me: Membership; recipes: Recipe[]
  /** Reloads recipes and membership from the server. */
  reload(): Promise<void>
  toast(text: string): void
}
export const AppContext = createContext<AppState | null>(null)
export function useApp(): AppState { const c = useContext(AppContext); if (!c) throw new Error('no app'); return c }

const parts = () => location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent)
export function useRoute(): string[] {
  const [r, set] = useState(parts)
  useEffect(() => { const f = () => { set(parts()); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return r
}
export const go = (path: string, replace = false) => { if (replace) location.replace(`#/${path}`); else location.hash = `/${path}` }
