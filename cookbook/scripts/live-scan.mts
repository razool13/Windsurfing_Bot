// Sends real photos to Gemini with the production prompt and prints the parsed result.
// Usage: GEMINI_API_KEY=... node scripts/live-scan.mts page1.jpg [page2.jpg ...]
import { readFileSync } from 'node:fs'
import { buildRequest, MODEL, parseResponse } from '../supabase/functions/scan/extract.ts'

const key = process.env.GEMINI_API_KEY
const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(key && { 'x-goog-api-key': key }) },
  body: JSON.stringify(buildRequest(process.argv.slice(2).map(f => readFileSync(f).toString('base64')))),
})
if (!res.ok) { console.error(res.status, (await res.text()).slice(0, 600)); process.exit(1) }
console.log(JSON.stringify(parseResponse(await res.json()), null, 1))
