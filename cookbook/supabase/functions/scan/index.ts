// POST { paths: string[] } → { id }. Checks membership and quota, then reads the photos in the background
// and writes the outcome to the scans row, so the phone may be locked meanwhile.
// Talks to Supabase with plain fetch: no packages to download, so the function starts fast and fits in one file.
import { buildRequest, httpMessage, MODEL, parseResponse, ScanError } from './extract.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const KEEP_DAYS = 7
/** The free tier stops a function after 150 s; stay below it so the failure can still be written down. */
const TIME_LIMIT_MS = 140_000

/** Newer projects list their keys as JSON, older ones have one key per variable. */
const keyFrom = (list: string, single: string) => { try { return String(Object.values(JSON.parse(env(list)))[0] ?? env(single)) } catch { return env(single) } }
const PUBLIC_KEY = keyFrom('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY')
const SECRET_KEY = keyFrom('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')

/** A Supabase request with full rights, or with the caller's own when `auth` is given. */
async function supabase(method: string, path: string, body?: unknown, auth?: string): Promise<Response> {
  const headers: Record<string, string> = { apikey: auth ? PUBLIC_KEY : SECRET_KEY, 'Content-Type': 'application/json' }
  if (auth) headers.Authorization = auth
  else if (!SECRET_KEY.startsWith('sb_')) headers.Authorization = `Bearer ${SECRET_KEY}`
  return await fetch(env('SUPABASE_URL') + path, { method, headers, ...(body !== undefined && { body: JSON.stringify(body) }) })
}
async function ok(p: Promise<Response>): Promise<Response> {
  const r = await p
  if (!r.ok) throw new Error(`supabase ${r.status}: ${(await r.text()).slice(0, 300)}`)
  return r
}

function toBase64(b: ArrayBuffer): string {
  const bytes = new Uint8Array(b); let s = ''
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(s)
}

async function askGemini(images: string[], deadline: number): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${env('GEMINI_BASE_URL') || 'https://generativelanguage.googleapis.com'}/v1beta/models/${MODEL}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env('GEMINI_API_KEY') },
      body: JSON.stringify(buildRequest(images)), signal: AbortSignal.timeout(Math.max(1000, deadline - Date.now())),
    })
    if (res.ok) return await res.json()
    const body = await res.text()
    console.error('gemini', res.status, body.slice(0, 500))
    if (res.status < 500 || attempt || deadline - Date.now() < 70_000) throw new ScanError(httpMessage(res.status, body))
    await new Promise(r => setTimeout(r, 3000))
  }
}

async function read(id: string, paths: string[], deadline: number) {
  let update: Record<string, unknown>
  try {
    const images = await Promise.all(paths.map(async p => toBase64(await (await ok(supabase('GET', `/storage/v1/object/authenticated/scans/${p}`))).arrayBuffer())))
    update = { status: 'done', result: parseResponse(await askGemini(images, deadline)), error: null }
  } catch (e) {
    if (!(e instanceof ScanError)) console.error('scan failed', e)
    const timeout = (e as Error).name === 'TimeoutError'
    update = { status: 'failed', error: e instanceof ScanError ? e.message : timeout ? 'הסריקה לקחה יותר מדי זמן. נסו שוב, או סרקו פחות עמודים.' : 'הסריקה נכשלה. נסו שוב.' }
  }
  await ok(supabase('PATCH', `/rest/v1/scans?id=eq.${id}`, update))
}

/** Photos of scans nobody finished. */
async function cleanUp() {
  const before = new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString()
  const old = await (await ok(supabase('GET', `/rest/v1/scans?select=id,image_paths&image_paths=neq.{}&created_at=lt.${before}&limit=50`))).json() as { id: string; image_paths: string[] }[]
  if (!old.length) return
  await ok(supabase('DELETE', '/storage/v1/object/scans', { prefixes: old.flatMap(s => s.image_paths) }))
  await ok(supabase('PATCH', `/rest/v1/scans?id=in.(${old.map(s => s.id)})`, { image_paths: [], result: null }))
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return reply({ error: 'unknown' }, 405)
  const deadline = Date.now() + TIME_LIMIT_MS
  const auth = req.headers.get('Authorization')
  if (!auth) return reply({ error: 'not_member' }, 401)
  const paths = (await req.json().catch(() => null))?.paths
  if (!Array.isArray(paths) || !paths.every(p => typeof p === 'string')) return reply({ error: 'bad_images' }, 400)
  const begun = await supabase('POST', '/rest/v1/rpc/begin_scan', { p_paths: paths }, auth)
  if (!begun.ok) {
    const why = await begun.text(), known = ['quota', 'bad_images', 'not_member'].find(c => why.includes(c))
    if (!known) console.error('begin_scan', begun.status, why)
    return reply({ error: known ?? 'unknown' }, 400)
  }
  const id = await begun.json() as string
  EdgeRuntime.waitUntil(Promise.all([read(id, paths, deadline), cleanUp()]).catch(e => console.error(e)))
  return reply({ id })
})
