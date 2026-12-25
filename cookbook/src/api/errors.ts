export type ErrorCode = 'offline' | 'paused' | 'quota' | 'invalid_invite' | 'removed' | 'name_required' | 'not_allowed' | 'not_member' | 'bad_images' | 'unknown'

const TEXT: Record<ErrorCode, string> = {
  offline: 'אין חיבור לאינטרנט. מה שכתבת נשמר כאן, אפשר לנסות שוב.',
  paused: 'השירות לא זמין כרגע. אם זה נמשך, מנהל הקבוצה צריך להפעיל אותו מחדש בלוח הבקרה של Supabase.',
  quota: 'נגמרו הסריקות שלך לחודש הזה. אפשר להקליד ידנית, או לבקש מהמנהל להגדיל את המכסה.',
  invalid_invite: 'קישור ההזמנה לא תקף. בקשו קישור חדש ממנהל הקבוצה.',
  removed: 'הוסרת מהקבוצה. רק מנהל הקבוצה יכול להחזיר אותך.',
  name_required: 'צריך לכתוב שם.',
  not_allowed: 'אין לך הרשאה לפעולה הזאת.',
  not_member: 'צריך להיות חבר בקבוצה.',
  bad_images: 'אפשר לסרוק בין תמונה אחת ל-6.',
  unknown: 'משהו השתבש. נסו שוב.',
}

export class ApiError extends Error {
  readonly code: ErrorCode
  constructor(code: ErrorCode, detail = code as string) { super(detail); this.code = code }
}

export function toApiError(e: unknown): ApiError {
  if (e instanceof ApiError) return e
  const x = (e ?? {}) as { message?: string; status?: number }
  const m = String(x.message ?? e)
  if (/failed to fetch|networkerror|load failed|fetch failed|network request failed/i.test(m)) return new ApiError('offline', m)
  if (x.status === 540 || (x.status !== undefined && x.status >= 500 && x.status !== 500)) return new ApiError('paused', m)
  for (const c of ['quota', 'invalid_invite', 'removed', 'name_required', 'not_allowed', 'not_member', 'bad_images'] as const) if (m.includes(c)) return new ApiError(c, m)
  if (/row-level security|permission denied/.test(m)) return new ApiError('not_allowed', m)
  return new ApiError('unknown', m)
}

export const errorText = (e: unknown): string => TEXT[toApiError(e).code]
