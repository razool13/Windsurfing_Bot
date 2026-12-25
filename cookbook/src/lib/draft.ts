import type { RecipeDraft } from '../domain/types'

/** Unsaved form content. `key` is the route of the form, so a link can reopen it. */
export interface SavedDraft { key: string; id: string; isNew: boolean; draft: RecipeDraft; at: number }
const STORE = 'cookbook-drafts'

const all = (): Record<string, SavedDraft> => { try { return JSON.parse(localStorage.getItem(STORE) ?? '{}') } catch { return {} } }
const write = (d: Record<string, SavedDraft>) => { try { localStorage.setItem(STORE, JSON.stringify(d)) } catch { /* storage full or blocked: the form itself still works */ } }

export const loadDraft = (key: string): SavedDraft | undefined => all()[key]
export const saveDraft = (d: SavedDraft) => write({ ...all(), [d.key]: d })
export const clearDraft = (key: string) => { const { [key]: _, ...rest } = all(); write(rest) }
export const latestDraft = (): SavedDraft | undefined => Object.values(all()).sort((a, b) => b.at - a.at)[0]
export const clearDrafts = () => localStorage.removeItem(STORE)
