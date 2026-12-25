// Walks the built app (demo mode) in a phone-sized browser. Usage: node e2e/flow.mjs [name filter]
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { build, preview } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
const shots = process.env.SHOTS; if (shots) mkdirSync(shots, { recursive: true })
process.env.VITE_SUPABASE_URL = ''; process.env.VITE_SUPABASE_ANON_KEY = ''
await build({ logLevel: 'warn', build: { outDir: 'node_modules/.e2e' } })
const server = await preview({ logLevel: 'warn', build: { outDir: 'node_modules/.e2e' }, preview: { port: 0, host: '127.0.0.1' } })
const base = server.resolvedUrls.local[0]
const browser = await chromium.launch()

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

const tests = []
const test = (name, fn, opt = {}) => tests.push({ name, fn, opt })
const button = (p, name) => p.getByRole('button', { name, exact: true })
const openRecipe = async (p, title) => { await p.goto(base); await p.getByRole('link', { name: new RegExp(title) }).click(); await p.getByRole('heading', { level: 1, name: title }).waitFor() }
const fits = async (p, where) => {
  const [w, s] = await p.evaluate(() => [innerWidth, document.documentElement.scrollWidth]); assert.ok(s <= w, `${where}: page is ${s}px wide on a ${w}px screen`)
}
const newRecipe = async p => { await p.goto(base + '#/new'); await p.getByLabel('שם המתכון').waitFor() }

test('add a recipe, then find it by ingredient', async p => {
  await newRecipe(p)
  await p.getByLabel('שם המתכון').fill('סלט קיץ'); await button(p, 'ירקות').click()
  await p.getByLabel('מצרך 1', { exact: true }).fill('נקטרינה'); await p.getByLabel('כמות 1', { exact: true }).fill('3')
  await p.getByLabel('מה עושים').fill('חותכים ומערבבים')
  await button(p, 'שמירת המתכון').click(); await p.getByRole('heading', { level: 1, name: 'סלט קיץ' }).waitFor()
  await p.goto(base); await p.reload(); await p.getByRole('searchbox').fill('נקטרינה')
  assert.equal(await p.locator('.card').count(), 1)
  await p.getByRole('searchbox').fill('אין דבר כזה'); await p.getByText('לא נמצאו מתכונים').waitFor()
})

test('a name is required, and the field is pointed at', async p => {
  await newRecipe(p); await button(p, 'שמירת המתכון').click(); await p.getByText('צריך לתת שם למתכון').waitFor()
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'title')
})

test('safety warning follows the temperature', async p => {
  await newRecipe(p); await button(p, 'עוף').click(); await button(p, 'סו-ויד').click()
  const w = p.locator('.warn')
  await p.getByLabel('עובי (ס"מ)').fill('3'); await p.getByLabel('דקות', { exact: true }).fill('90')
  await p.getByLabel('טמפרטורת אמבט (°C)').fill('58'); await w.getByText('מתחת ל-60°').waitFor()
  await p.getByLabel('טמפרטורת אמבט (°C)').fill('62'); await w.waitFor({ state: 'detached' })
  assert.equal(await p.getByText('בטוח', { exact: true }).count(), 0)
})

test('ground meat raises the recommended temperature', async p => {
  await newRecipe(p); await button(p, 'בקר').click(); await button(p, 'מנגל').click(); await p.getByLabel('יעד פנימי (°C)').fill('65')
  assert.equal(await p.locator('.warn').count(), 0); await p.getByLabel('בשר טחון').check(); await p.locator('.warn').getByText('71°').waitFor()
})

test('several timers with ranges, decimals with a comma', async p => {
  await newRecipe(p); await p.getByLabel('שם המתכון').fill('דג'); await button(p, 'אפייה').click(); await p.getByLabel('מה עושים').fill('אופים')
  await p.getByLabel('דקות', { exact: true }).fill('12,5'); await p.getByLabel('עד (רשות)').fill('15')
  await button(p, 'הוספת זמן').click(); await p.getByLabel('דקות', { exact: true }).nth(1).fill('25'); await p.getByLabel('למה הזמן').nth(1).fill('עם עצם')
  await button(p, 'שמירת המתכון').click(); await p.getByText('12.5–15 דק׳').waitFor(); await p.getByText('עם עצם').waitFor()
})

test('own version of a friend\'s recipe carries credit', async p => {
  await openRecipe(p, 'בריסקט מעושן'); assert.equal(await p.getByRole('link', { name: 'עריכה' }).count(), 0)
  await p.getByRole('link', { name: 'גרסה משלי' }).click(); await button(p, 'שמירת המתכון').click()
  await p.getByText('מבוסס על "בריסקט מעושן" של יואב').waitFor(); await p.getByRole('link', { name: 'עריכה' }).waitFor()
})

test('delete asks first', async p => {
  await openRecipe(p, 'אנטריקוט סו-ויד וצריבה'); await button(p, 'מחיקת המתכון').click()
  await button(p, 'ביטול').click(); await button(p, 'מחיקת המתכון').click(); await button(p, 'כן, למחוק').click()
  await p.getByText('המתכון נמחק').waitFor(); assert.equal(await p.getByText('אנטריקוט סו-ויד וצריבה').count(), 0)
})

test('HTML in a title is shown as text', async p => {
  await newRecipe(p); const evil = '<img src=x onerror="window.hacked=1">'
  await p.getByLabel('שם המתכון').fill(evil); await button(p, 'שמירת המתכון').click()
  await p.getByRole('heading', { level: 1, name: evil }).waitFor(); assert.equal(await p.evaluate(() => window.hacked), undefined)
})

test('a failed save keeps the text, also after a reload', async (p, ctx) => {
  await newRecipe(p); await p.getByLabel('שם המתכון').fill('טיוטה חשובה'); await p.getByLabel('מה עושים').fill('פרטים')
  await ctx.setOffline(true); await button(p, 'שמירת המתכון').click(); await p.getByText('אין חיבור לאינטרנט').first().waitFor()
  assert.equal(await p.getByLabel('שם המתכון').inputValue(), 'טיוטה חשובה')
  await ctx.setOffline(false); await p.goto(base); await p.reload()
  await p.getByRole('link', { name: /טיוטה חשובה/ }).click()
  assert.equal(await p.getByLabel('מה עושים').inputValue(), 'פרטים'); await button(p, 'שמירת המתכון').click()
  await p.getByRole('heading', { level: 1, name: 'טיוטה חשובה' }).waitFor()
  await p.goto(base); await p.reload(); await p.locator('.card').first().waitFor(); assert.equal(await p.getByText('טיוטה שלא נשמרה').count(), 0)
})

test('leaving an untouched form leaves no draft', async p => {
  await newRecipe(p); await p.goto(base); await p.locator('.card').first().waitFor(); assert.equal(await p.getByText('טיוטה שלא נשמרה').count(), 0)
})

test('rate a recipe and remove the rating', async p => {
  await openRecipe(p, 'חזה עוף סו-ויד'); await button(p, 'הכנתי את זה').click()
  await button(p, 'שמירת הדירוג').click(); await p.getByText('בחרו כמה כוכבים').waitFor()
  await p.getByRole('radio', { name: '4 כוכבים' }).check({ force: true }); await p.getByLabel('מה למדת לפעם הבאה?').fill('יותר מלח'); await button(p, 'שמירת הדירוג').click()
  await p.getByText('יותר מלח').waitFor(); await button(p, 'מחיקת הדירוג שלי').click(); await button(p, 'כן, למחוק').click(); await p.getByText('יותר מלח').waitFor({ state: 'detached' })
})

test('filters combine', async p => {
  await p.goto(base); await button(p, 'מנגל').click(); const all = await p.locator('.card').count()
  await p.getByLabel('קטגוריה').selectOption('עוף'); const some = await p.locator('.card').count(); assert.ok(some > 0 && some < all)
})

test('invite link: create, then cancel', async p => {
  await p.goto(base + '#/group'); await button(p, 'יצירת קישור הזמנה').click(); await p.getByText(/\?join=/).waitFor()
  await button(p, 'ביטול הקישור').click(); await p.getByText(/\?join=/).waitFor({ state: 'detached' })
})

test('cook mode: alternatives show two timers, finishing leads to rating', async p => {
  await openRecipe(p, 'סטייק דג בתנור עם לימון'); await p.getByRole('link', { name: 'מתחילים לבשל' }).click()
  await button(p, 'השלב הבא').click(); await p.getByText('15:00').waitFor(); await p.getByText('25:00').waitFor()
  await button(p, 'הפעלת הטיימר: עם עצם').click(); await p.getByText('24:5').waitFor(); await p.getByText('מצלצל רק כשהאפליקציה פתוחה').waitFor()
  await p.reload(); await p.getByText('24:5').waitFor()
  await p.goto(base); await p.getByRole('link', { name: /סטייק דג בתנור עם לימון.*24:5/ }).waitFor(); await p.goBack()
  await button(p, 'סיימנו').click(); await p.getByText('איך יצא?').waitFor()
})
test('a timer that ends says so on any screen, until dismissed', async p => {
  await p.clock.install(); await openRecipe(p, 'חזה עוף סו-ויד'); await p.getByRole('link', { name: 'מתחילים לבשל' }).click()
  await button(p, 'הפעלת הטיימר').click(); await p.goto(base); await p.clock.fastForward('01:31:00')
  await p.getByText('הזמן עבר').waitFor(); await button(p, 'סגירת הטיימר').click(); await p.getByText('הזמן עבר').waitFor({ state: 'detached' })
})
test('scan: review is required, doubts are marked, images go after saving', async p => {
  await p.goto(base + '#/scan'); await p.locator('input[type=file][multiple]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
  await p.getByAltText('עמוד 1').waitFor(); await button(p, 'קריאת המתכון').click(); await p.getByText('קורא את העמודים').waitFor()
  await p.getByRole('heading', { name: 'בדיקה לפני שמירה' }).waitFor({ timeout: 9000 })
  assert.equal(await p.getByLabel('שם המתכון').inputValue(), 'כתף טלה בצלייה איטית'); assert.ok(await p.locator('.unsure').count() >= 2)
  await p.getByText('Slow-Roasted Lamb Shoulder').waitFor(); await p.getByAltText('עמוד 1').waitFor(); await p.getByText('כמות השום מוכתמת בצילום').waitFor()
  await button(p, 'שמירת המתכון').click(); await p.getByText('סמנו שבדקתם מול המקור').waitFor()
  await p.getByLabel(/בדקתי את הכמויות/).check(); await button(p, 'שמירת המתכון').click(); await p.getByRole('heading', { level: 1, name: 'כתף טלה בצלייה איטית' }).waitFor()
  await p.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('cookbook-demo')); return !s.scans.length && !Object.keys(s.files).length })
})
test('scan: leaving and coming back finds the result', async p => {
  await p.goto(base + '#/scan'); await p.locator('input[type=file][multiple]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG })
  await button(p, 'קריאת המתכון').click(); await p.getByText('קורא את העמודים').waitFor(); await p.goto(base)
  await p.getByRole('link', { name: /סריקה מחכה לבדיקה/ }).click({ timeout: 9000 }); await button(p, 'מחיקת הסריקה').click(); await button(p, 'כן, למחוק').click()
  await p.goto(base); await p.locator('.card').first().waitFor(); assert.equal(await p.getByText('סריקה מחכה').count(), 0)
})
test('scan: no more than 6 pages, and a file that is not a picture is refused', async p => {
  await p.goto(base + '#/scan'); const f = p.locator('input[type=file][multiple]')
  await f.setInputFiles(Array.from({ length: 7 }, (_, i) => ({ name: `${i}.png`, mimeType: 'image/png', buffer: PNG }))); await p.getByText('אפשר עד 6 תמונות').waitFor(); assert.equal(await p.locator('.pages img').count(), 6)
  await button(p, 'הסרת עמוד 6').click(); await f.setInputFiles({ name: 'x.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nope') }); await p.getByText('לא הצלחנו לפתוח את התמונה').waitFor()
})

test('recipes and photos open without a network after a visit', async (p, ctx) => {
  await p.goto(base); await p.locator('.card').first().waitFor(); await p.evaluate(() => navigator.serviceWorker.ready)
  await p.reload(); await p.locator('.card').first().waitFor(); await ctx.setOffline(true); await p.reload()
  await p.getByRole('link', { name: /בריסקט מעושן/ }).click(); await p.getByText('עוטפים בנייר קצבים').waitFor()
}, { serviceWorkers: 'allow' })
test('export downloads every recipe', async p => {
  await p.goto(base + '#/group'); const [d] = await Promise.all([p.waitForEvent('download'), button(p, 'ייצוא כל המתכונים לקובץ').click()])
  const j = JSON.parse(readFileSync(await d.path(), 'utf8')); assert.equal(j.recipes.length, 7); assert.match(d.suggestedFilename(), /^cookbook-.*\.json$/)
})

test('review: deleting an edited scan leaves no dead draft', async p => {
  await p.goto(base + '#/scan'); await p.locator('input[type=file][multiple]').setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: PNG }); await button(p, 'קריאת המתכון').click()
  await p.getByLabel('שם המתכון').fill('שיניתי', { timeout: 9000 }); await button(p, 'מחיקת הסריקה').click(); await button(p, 'כן, למחוק').click(); await p.getByText('הסריקה נמחקה').waitFor()
  await p.goto(base); await p.locator('.card').first().waitFor(); assert.equal(await p.getByText('טיוטה שלא נשמרה').count(), 0)
})
test('review: a draft can be thrown away from the main screen', async p => {
  await newRecipe(p); await p.getByLabel('שם המתכון').fill('מיותר'); await p.goto(base); await p.getByText('טיוטה שלא נשמרה').waitFor()
  await button(p, 'מחיקת הטיוטה').click(); await button(p, 'כן, למחוק').click(); await p.getByText('טיוטה שלא נשמרה').waitFor({ state: 'detached' })
})

test('an unknown recipe link explains itself', async p => { await p.goto(base + '#/r/nope'); await p.getByText('המתכון לא נמצא').waitFor() })

for (const [width, scheme] of [[360, 'light'], [360, 'dark'], [1280, 'light']]) test(`nothing overflows at ${width}px, ${scheme}`, async p => {
  await openRecipe(p, 'בריסקט מעושן'); const id = p.url().split('#/r/')[1]
  for (const r of ['', `r/${id}`, `r/d5`, 'add', 'new', 'edit/d2', 'group', ...(process.env.ROUTES ?? 'r/d6/cook/1,scan').split(',')]) {
    await p.goto(`${base}#/${r}`); await p.locator('h1').first().waitFor(); await p.waitForTimeout(80); await fits(p, r)
    if (shots) await p.screenshot({ path: `${shots}/${width}-${scheme}-${r.replaceAll('/', '_') || 'home'}.png`, fullPage: true })
  }
}, { viewport: { width, height: 800 }, colorScheme: scheme })

const only = process.argv[2]; let failed = 0
const queue = tests.filter(t => !only || t.name.includes(only))
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let t; (t = queue.shift());) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: 'he-IL', serviceWorkers: 'block', permissions: ['clipboard-write'], ...t.opt })
    const p = await ctx.newPage(); p.setDefaultTimeout(4000); const errors = []; p.on('pageerror', e => errors.push(e.message))
    try { await t.fn(p, ctx); assert.deepEqual(errors, []); console.log('ok  ', t.name) } catch (e) { failed++; console.log('FAIL', t.name, '\n    ', String(e.message).split('\n').slice(0, 4).join('\n     '), errors.join()) }
    await ctx.close()
  }
}))
await browser.close(); await server.close(); console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0)
