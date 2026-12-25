export const METHODS = { sous_vide: 'סו-ויד', smoke: 'עישון', grill: 'מנגל', bake: 'אפייה', cook: 'בישול', prep: 'הכנה' } as const
export type Method = keyof typeof METHODS

export const CATEGORIES = ['בקר', 'טלה', 'עוף', 'דגים', 'ירקות', 'לחם', 'קינוח', 'אחר'] as const
export type Category = (typeof CATEGORIES)[number]
/** Categories where "ground" changes the safe temperature. */
export const MEATS: readonly Category[] = ['בקר', 'טלה', 'עוף']

/** Minutes. min === max for a fixed duration. */
export interface Timer { label: string; min: number; max: number }

export interface Step {
  method: Method
  text: string
  /** Bath, smoker or oven temperature. */
  tempC?: number
  /** Internal target temperature. */
  targetC?: number
  thicknessCm?: number
  sear?: boolean
  wood?: string
  wrap?: boolean
  /** Direct/indirect on the grill, flame level on the stove. */
  heat?: string
  sideMinutes?: number
  ovenMode?: string
  pan?: string
  vessel?: string
  timers: Timer[]
  /** Names of fields the scan was unsure about. Never saved. */
  uncertain?: string[]
}

export interface Ingredient { name: string; amount: string; group?: string; uncertain?: boolean }

export interface Cook {
  id: string; recipeId: string; userId: string; userName: string
  rating: number; note: string; photoPath?: string; createdAt: string
}

export interface RecipeDraft {
  title: string; description: string; category: Category; ground: boolean; servings: string
  photoPath?: string; ingredients: Ingredient[]; steps: Step[]; notes: string; source: string; basedOnText?: string
}

export interface Recipe extends RecipeDraft {
  id: string; ownerId: string; ownerName: string; createdAt: string; cooks: Cook[]
}
