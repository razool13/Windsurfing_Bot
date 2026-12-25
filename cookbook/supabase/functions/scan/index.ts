// POST { paths: string[] } → { id }. Checks membership and quota, then reads the photos in the background
// and writes the outcome to the scans row, so the phone may be locked meanwhile.
import { createClient } from 'npm:@supabase/supabase-js@2'
import { buildRequest, httpMessage, MODEL, parseResponse, ScanError } from './extract.ts'

const env = (k: string) => Deno.env.get(k) ?? ''
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' }
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
const KEEP_DAYS = 7
/** The free tier stops a function after 150 s; stay below it so the failure can still be written down. */
const TIME_LIMIT_MS = 140_000
const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

async function toBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer()); let s = ''
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(s)
}

async function askGemini(images: string[], deadline: number): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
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
    const images = await Promise.all(paths.map(async p => {
      const { data, error } = await admin.storage.from('scans').download(p)
      if (error) throw error
      return toBase64(data)
    }))
    update = { status: 'done', result: parseResponse(await askGemini(images, deadline)), error: null }
  } catch (e) {
    if (!(e instanceof ScanError)) console.error('scan failed', e)
    const timeout = (e as Error).name === 'TimeoutError'
    update = { status: 'failed', error: e instanceof ScanError ? e.message : timeout ? 'הסריקה לקחה יותר מדי זמן. נסו שוב, או סרקו פחות עמודים.' : 'הסריקה נכשלה. נסו שוב.' }
  }
  const { error } = await admin.from('scans').update(update).eq('id', id)
  if (error) console.error('could not store the result', error)
}

/** Photos of scans nobody finished. */
async function cleanUp() {
  const { data } = await admin.from('scans').select('id, image_paths').neq('image_paths', '{}').lt('created_at', new Date(Date.now() - KEEP_DAYS * 86_400_000).toISOString()).limit(50)
  if (!data?.length) return
  const { error } = await admin.storage.from('scans').remove(data.flatMap(s => s.image_paths as string[]))
  if (!error) await admin.from('scans').update({ image_paths: [], result: null }).in('id', data.map(s => s.id))
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS })
  if (req.method !== 'POST') return reply({ error: 'unknown' }, 405)
  const deadline = Date.now() + TIME_LIMIT_MS
  const auth = req.headers.get('Authorization')
  if (!auth) return reply({ error: 'not_member' }, 401)
  const paths = (await req.json().catch(() => null))?.paths
  if (!Array.isArray(paths) || !paths.every(p => typeof p === 'string')) return reply({ error: 'bad_images' }, 400)
  const caller = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), { global: { headers: { Authorization: auth } }, auth: { persistSession: false } })
  const { data: id, error } = await caller.rpc('begin_scan', { p_paths: paths })
  if (error) {
    const known = ['quota', 'bad_images', 'not_member'].find(c => error.message.includes(c))
    if (!known) console.error('begin_scan', error)
    return reply({ error: known ?? 'unknown' }, 400)
  }
  EdgeRuntime.waitUntil(Promise.all([read(id, paths, deadline), cleanUp()]))
  return reply({ id })
})
