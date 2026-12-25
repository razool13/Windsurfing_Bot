import { CATEGORIES, METHODS, type Category, type Ingredient, type Method, type Step, type Timer } from './types.ts'

type Obj = Record<string, unknown>
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x)
export const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
export const str = (x: unknown): string => (typeof x === 'string' ? x : '')
const num = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined)
export const strings = (x: unknown): string[] => list(x).filter((s): s is string => typeof s === 'string')
export const toCategory = (x: unknown): Category => (CATEGORIES.includes(x as Category) ? (x as Category) : 'אחר')

function toTimer(x: unknown): Timer | null {
  if (!isObj(x)) return null
  const a = num(x.min), b = num(x.max), min = a ?? b, max = b ?? a
  if (min === undefined || max === undefined || Math.max(min, max) <= 0) return null
  return { label: str(x.label), min: Math.min(min, max), max: Math.max(min, max) }
}

/** Rebuilds a step from untrusted JSON, dropping anything malformed. */
export function toStep(x: unknown): Step | null {
  if (!isObj(x)) return null
  const s: Step = {
    method: typeof x.method === 'string' && Object.hasOwn(METHODS, x.method) ? (x.method as Method) : 'prep',
    text: str(x.text), timers: list(x.timers).map(toTimer).filter(t => t !== null),
  }
  for (const k of ['tempC', 'targetC', 'thicknessCm', 'sideMinutes'] as const) { const v = num(x[k]); if (v !== undefined) s[k] = v }
  for (const k of ['wood', 'heat', 'ovenMode', 'pan', 'vessel'] as const) if (str(x[k])) s[k] = str(x[k])
  for (const k of ['sear', 'wrap'] as const) if (x[k] === true) s[k] = true
  return s
}
export const toSteps = (x: unknown): Step[] => list(x).map(toStep).filter(s => s !== null)

export const toIngredients = (x: unknown): Ingredient[] => list(x).filter(isObj).filter(i => str(i.name)).map(i => ({
  name: str(i.name), amount: str(i.amount), ...(str(i.group) && { group: str(i.group) }),
}))
