import type { Category, Step } from './types.ts'

/** USDA FSIS safe minimum internal temperatures in °C, checked 2026-12-25:
 *  https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/safe-temperature-chart */
export const LIMITS = {
  poultry: 74,
  ground: 71,
  whole: 63,
  fish: 63,
  sousVideLong: 54.4,
  sousVideLongMinutes: 240,
  sousVidePoultry: 60,
} as const

function targetLimit(category: Category, ground: boolean): { limit: number; what: string } | null {
  if (category === 'עוף') return { limit: LIMITS.poultry, what: 'עוף' }
  if (category === 'דגים') return { limit: LIMITS.fish, what: 'דגים' }
  if (category === 'בקר' || category === 'טלה')
    return ground ? { limit: LIMITS.ground, what: 'בשר טחון' } : { limit: LIMITS.whole, what: `${category} בנתח שלם, ו-3 דקות מנוחה` }
  return null
}

/** Warnings to show. An empty list means "nothing to flag", never "safe". */
export function warnings(step: Step, category: Category, ground: boolean): string[] {
  const out: string[] = []
  if (step.method === 'sous_vide') {
    const minutes = Math.max(0, ...step.timers.map(t => t.max))
    if (step.tempC !== undefined && step.tempC < LIMITS.sousVideLong && minutes > LIMITS.sousVideLongMinutes)
      out.push(`טמפרטורת אמבט נמוכה מ-${LIMITS.sousVideLong}° ליותר מ-4 שעות.`)
    if (category === 'עוף') {
      if (step.tempC !== undefined && step.tempC < LIMITS.sousVidePoultry)
        out.push(`עוף בסו-ויד מתחת ל-${LIMITS.sousVidePoultry}°. מומלץ להעלות את הטמפרטורה.`)
      if (step.tempC === undefined || !step.thicknessCm || !minutes)
        out.push('חסרים טמפרטורה, עובי או זמן, ולכן אי אפשר להעריך בטיחות.')
    }
    return out
  }
  const rule = targetLimit(category, ground)
  if (rule && step.targetC !== undefined && step.targetC < rule.limit)
    out.push(`יעד פנימי נמוך מההמלצה: ${rule.limit}° ל${rule.what}.`)
  return out
}
