// The same app against a real Supabase running locally. Destroys that database's contents.
// Start it first, see README ("בדיקות"). LIVE=1 with SCAN_PHOTO=page.jpg uses the real Gemini through this machine.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { build, preview } from 'vite'

const { SB_URL = 'http://127.0.0.1:54321', SB_KEY, SB_SECRET, DB = 'supabase_db_cookbook', LIVE, SCAN_PHOTO } = process.env
assert.match(SB_URL, /127\.0\.0\.1|localhost/, 'local databases only')
const canned = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify({ is_recipe: true, source_lines: ['Lamb'], title: 'טלה סרוק', servings: '6', category: 'טלה', ground: false, ingredients: [{ group: null, name: 'טלה', amount: '2 ק"ג', original_amount: '4 lb', uncertain: false }], steps: [{ method: 'bake', text: 'צולים', temperature_c: 163, target_internal_c: 60, timers: [{ label: '', minutes_min: 60, minutes_max: 90 }], uncertain_fields: ['pan'] }], notes: [], uncertain: [] }) }] } }] }
let asked = 0, status = 200
const gemini = createServer(async (q, s) => {
  asked++; const body = []; for await (const c of q) body.push(c)
  s.setHeader('Content-Type', 'application/json')
  if (!LIVE) { s.statusCode = status; return s.end(JSON.stringify(status === 200 ? canned : { error: {} })) }
  const r = await fetch(`https://generativelanguage.googleapis.com${q.url}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: Buffer.concat(body) }); s.statusCode = r.status; s.end(await r.text())
}).listen(8787, '0.0.0.0')

const psql = sql => execFileSync('docker', ['exec', DB, 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', sql])
const admin = createClient(SB_URL, SB_SECRET, { auth: { persistSession: false } })
const must = async p => { const { data, error } = await p; if (error) throw error; return data }
for (const u of (await must(admin.auth.admin.listUsers())).users) await must(admin.auth.admin.deleteUser(u.id))
psql('truncate public.recipes, public.members, public.invites, public.scans, public.cooks cascade')
for (const b of ['photos', 'scans']) await must(admin.storage.emptyBucket(b))
const person = async name => {
  const email = `${name}@example.com`, password = 'local-only-123'; await must(admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } }))
  const saved = {}, c = createClient(SB_URL, SB_KEY, { auth: { storage: { getItem: k => saved[k] ?? null, setItem: (k, v) => { saved[k] = v }, removeItem: k => { delete saved[k] } }, autoRefreshToken: false } })
  await must(c.auth.signInWithPassword({ email, password })); return { c, saved }
}
const [boss, friend, stranger] = [await person('boss'), await person('friend'), await person('stranger')]

process.env.VITE_SUPABASE_URL = SB_URL; process.env.VITE_SUPABASE_ANON_KEY = SB_KEY
await build({ logLevel: 'error', build: { outDir: 'node_modules/.real' } })
// The headers Cloudflare will send, so a too strict policy fails here.
const headers = Object.fromEntries(readFileSync('public/_headers', 'utf8').split('\n').filter(l => l.startsWith('  ')).map(l => l.trim().split(/: (.*)/s)).map(([k, v]) => [k, v.replace('https://*.supabase.co', SB_URL)]))
const server = await preview({ logLevel: 'error', build: { outDir: 'node_modules/.real' }, preview: { port: 0, host: '127.0.0.1', headers } }), base = server.resolvedUrls.local[0]
const { chromium } = createRequire(import.meta.url)('playwright'), browser = await chromium.launch(), errors = []
const open = async who => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block', permissions: ['clipboard-write'] })
  if (who) await ctx.addInitScript(s => { if (!sessionStorage.seeded) { sessionStorage.seeded = 1; for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v) } }, who.saved)
  const p = await ctx.newPage(); p.setDefaultTimeout(8000); p.on('pageerror', e => errors.push(e.message)); p.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text().slice(-300)) }); p.on('requestfailed', q => { if (process.env.DEBUG) console.log('     failed', q.url().slice(0, 120), q.failure()?.errorText) }); p.on('response', r => { if (process.env.DEBUG && r.status() >= 400) console.log('     ', r.status(), r.url().slice(0, 120)) }); return p
}
const button = (p, name) => p.getByRole('button', { name, exact: true })
const jpg = SCAN_PHOTO ? readFileSync(SCAN_PHOTO) : Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'), file = { name: 'p.png', mimeType: 'image/png', buffer: jpg }
const files = async bucket => (await Promise.all((await must(admin.storage.from(bucket).list())).map(async d => (await must(admin.storage.from(bucket).list(d.name))).length))).reduce((a, b) => a + b, 0)
const eventually = async (f, want, what) => { let got; for (let i = 0; i < 40; i++) { got = await f(); if (got === want) return; await new Promise(r => setTimeout(r, 100)) } assert.equal(got, want, what) }
const step = async (name, f) => { try { await f(); console.log('ok  ', name) } catch (e) { console.log('FAIL', name, String(e.message).split('\n').slice(0, 5).join('\n     '), errors.join()); process.exitCode = 1; throw e } }

try {
  const a = await open(boss); let link
  await step('the first admin claims the group', async () => {
    psql(`insert into app_setup(admin_email) values ('boss@example.com') on conflict (only_row) do update set admin_email = excluded.admin_email`)
    await a.goto(base); await a.getByText('צריך הזמנה').waitFor(); await a.getByLabel('השם שיופיע על המתכונים שלך').fill('המנהל')
    await button(a, 'אני מנהל הקבוצה, וזו הכניסה הראשונה').click(); await a.getByText('עוד אין מתכונים').waitFor()
  })
  await step('a visitor gets Google sign-in and keeps the invite', async () => {
    await a.goto(base + '#/group'); await button(a, 'יצירת קישור הזמנה').click(); link = await a.locator('.url').innerText()
    const v = await open(); await v.goto(link); await v.getByText('הוזמנת לקבוצה').waitFor(); assert.ok(!v.url().includes('join'))
    const [q] = await Promise.all([v.waitForRequest(/auth\/v1\/authorize/), button(v, 'כניסה עם Google').click()]); assert.match(q.url(), /provider=google/); await v.context().close()
  })
  const f = await open(friend)
  await step('a dead invite explains itself and lets you paste another', async () => {
    await f.goto(base + '?join=dead'); await f.getByLabel('השם שיופיע על המתכונים שלך').fill('יואב'); await button(f, 'הצטרפות').click(); await f.getByText('קישור ההזמנה לא תקף').waitFor(); await f.getByLabel('קישור ההזמנה').waitFor()
  })
  await step('a friend joins by link', async () => { await f.goto(link); await f.getByLabel('השם שיופיע על המתכונים שלך').fill('יואב'); await button(f, 'הצטרפות').click(); await f.getByText('עוד אין מתכונים').waitFor() })
  await step('the friend adds a recipe with a photo', async () => {
    await f.goto(base + '#/new'); await f.getByLabel('שם המתכון').fill('סטייק'); await button(f, 'בקר').click(); await f.locator('input[type=file]').setInputFiles(file); await f.getByAltText('תמונת המתכון').waitFor()
    await f.getByLabel('מה עושים').fill('צורבים'); await button(f, 'שמירת המתכון').click(); await f.getByRole('heading', { level: 1, name: 'סטייק' }).waitFor(); await f.locator('.hero img').waitFor()
  })
  await step('the admin sees it, with the photo, and rates it', async () => {
    await a.goto(base); await a.reload(); await a.getByRole('link', { name: /סטייק.*מאת יואב/ }).click(); await a.locator('.hero img').waitFor(); assert.equal(await a.getByRole('link', { name: 'עריכה' }).count(), 0)
    await button(a, 'הכנתי את זה').click(); await a.getByRole('radio', { name: '5 כוכבים' }).check({ force: true }); await a.getByLabel('מה למדת לפעם הבאה?').fill('מעולה'); await a.locator('input[type=file]').setInputFiles(file)
    await button(a, 'שמירת הדירוג').click(); await a.getByText('מעולה').waitFor(); await a.getByAltText('התמונה של המנהל').waitFor()
  })
  await step('editing keeps the recipe and the rating', async () => {
    await f.reload(); await f.getByRole('link', { name: 'עריכה' }).click(); await f.getByLabel('שם המתכון').fill('סטייק טוב'); await button(f, 'שמירת המתכון').click(); await f.getByRole('heading', { level: 1, name: 'סטייק טוב' }).waitFor(); await f.getByText('מעולה').waitFor()
  })
  const scan = async () => { await f.goto(base + '#/scan'); await f.reload(); await f.locator('input[type=file][multiple]').setInputFiles(file); await button(f, 'קריאת המתכון').click() }
  await step('a page is scanned on the server, reviewed and saved, and week-old leftovers are cleaned', async () => {
    const uid = (await friend.c.auth.getSession()).data.session.user.id, old = `${uid}/${crypto.randomUUID()}.jpg`
    await must(admin.storage.from('scans').upload(old, jpg, { contentType: 'image/jpeg' })); psql(`insert into scans(user_id,status,image_paths,created_at) values ('${uid}','failed',array['${old}'],now()-interval '8 days')`)
    await scan(); await f.getByRole('heading', { name: 'בדיקה לפני שמירה' }).waitFor({ timeout: 100_000 }); await f.getByAltText('עמוד 1').waitFor(); assert.equal(asked, 1)
    if (LIVE) console.log('     title:', await f.getByLabel('שם המתכון').inputValue()); else await f.getByText('163').first().waitFor({ state: 'attached' }).catch(() => undefined)
    await f.getByLabel(/בדקתי את הכמויות/).check(); await button(f, 'שמירת המתכון').click(); await f.getByRole('link', { name: 'עריכה' }).waitFor(); await eventually(() => files('scans'), 0, 'scan images left')
  })
  if (!LIVE) await step('a used-up daily limit is explained, and can be deleted', async () => {
    status = 429; await scan(); await f.getByText('נסו שוב מחר').waitFor({ timeout: 20_000 }); await button(f, 'מחיקת הסריקה').click(); await button(f, 'כן, למחוק').click(); await f.getByText('הסריקה נמחקה').waitFor(); await eventually(() => files('scans'), 0, 'scan images left')
  })
  await step('a stranger cannot scan or read', async () => {
    const r = await fetch(`${SB_URL}/functions/v1/scan`, { method: 'POST', headers: { Authorization: `Bearer ${(await stranger.c.auth.getSession()).data.session.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ paths: ['x/y.jpg'] }) })
    assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: 'not_member' })
    for (const h of [{}, { Authorization: 'Bearer junk' }]) assert.ok((await fetch(`${SB_URL}/functions/v1/scan`, { method: 'POST', headers: h, body: '{"paths":["x/y.jpg"]}' })).status >= 400)
    assert.equal((await must(stranger.c.from('recipes').select('*'))).length, 0); assert.equal((await must(stranger.c.storage.from('photos').list())).length, 0)
  })
  await step('the admin deletes the recipe, and its photos go too', async () => {
    assert.equal(await files('photos'), 2); await a.reload(); await button(a, 'מחיקת המתכון').click(); await button(a, 'כן, למחוק').click(); await a.getByText('המתכון נמחק').waitFor(); await eventually(() => files('photos'), 0, 'photos left')
  })
  await step('a removed friend is out', async () => {
    await a.goto(base + '#/group'); await button(a, 'הסרה מהקבוצה').click(); await button(a, 'כן, להסיר').click(); await a.getByText('החבר הוסר').waitFor()
    await f.goto(base); await f.reload(); await f.getByText('אין לך גישה לקבוצה').waitFor(); await f.goto(link); await f.getByText('אין לך גישה לקבוצה').waitFor()
  })
  assert.deepEqual(errors, []); console.log('all passed')
} catch (e) { process.exitCode = 1; if (!errors.length) console.error(e.message.split('\n')[0]) } finally { await browser.close(); await server.close(); gemini.close(); gemini.closeAllConnections() }
