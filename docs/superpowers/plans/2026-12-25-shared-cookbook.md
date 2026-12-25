# Shared Cookbook Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Hebrew, phone-first recipe app for one closed group, with method-aware steps, cook mode, safety warnings and AI scanning.

**Architecture:** A static React app talks to one `Api` interface with two implementations: `supabaseApi` (production) and `demoApi` (browser-only, used for e2e tests and preview when no Supabase settings exist). Permissions live in Postgres (RLS + `security definer` functions). Scanning runs in a Supabase Edge Function whose pure logic is a plain TS module shared with the unit tests.

**Tech Stack:** React 19, TypeScript, Vite 8, vite-plugin-pwa, supabase-js 2, Vitest, Playwright (preinstalled, do not add), Postgres 16 for SQL tests.

**Spec:** `docs/superpowers/specs/2026-12-23-shared-cookbook-design.md`. **Look and flow:** the approved mockup, copied to `cookbook/design/mockup.html`.

## Global Constraints

- All code in `cookbook/`, self-contained, so it can move to its own repo. Never touch the forecast files or workflow.
- UI Hebrew, RTL, works at 360px width, touch targets 44px. Celsius, grams, centimetres only.
- Warnings never block saving. Absence of a warning is never shown as "safe".
- Gemini model `gemini-3.8-flash`, set in one place, no automatic fallback. The key exists only on the server.
- 30 scans per member per calendar month; up to 6 images per scan; images max 1600px.
- Invites: 7 days, multi-use, revocable. Only the admin invites.
- No cookbook photos in the repo.
- Deviation from the spec: ingredients and steps are `jsonb` columns on `recipes`, not separate tables. A recipe is always read and saved whole, so this makes saving atomic.

## Review Focus

1. A removed member who still holds a valid invite link must stay out (Task 2).
2. Two scans started at once at 29/30 must not both pass the quota (Task 2).
3. A scan whose server process died must show as failed and not count against the quota (Tasks 2, 6).
4. Text from AI or members containing HTML must show as text (Task 4).
5. Losing the network while saving must keep everything typed (Task 4).

## File map

```
cookbook/
  design/mockup.html            approved look
  src/domain/types.ts           Recipe, Step, Ingredient, Timer, labels
  src/domain/safety.ts          thresholds and warnings()
  src/domain/time.ts            totalMinutes, formatting, timer arithmetic
  src/domain/search.ts          filterRecipes
  src/api/api.ts                Api interface and pick of implementation
  src/api/demoApi.ts, supabaseApi.ts
  src/ui/*.tsx                  one file per screen
  src/lib/{timers,draft,image}.ts
  supabase/migrations/0001_init.sql
  supabase/tests/{stub.sql,rls.test.mjs}
  supabase/functions/scan/{index.ts,extract.ts}
  e2e/flow.mjs
  README.md                     Hebrew setup guide
```

---

### Task 1: Domain rules

**Files:** Create `cookbook/` scaffold, `src/domain/{types,safety,time,search}.ts`; Test `src/domain/domain.test.ts`

**Interfaces — Produces:**
```ts
type Method='sous_vide'|'smoke'|'grill'|'bake'|'cook'|'prep'
type Category='בקר'|'טלה'|'עוף'|'דגים'|'ירקות'|'לחם'|'קינוח'|'אחר'
interface Timer{label:string;min:number;max:number}            // minutes
interface Step{method:Method;text:string;tempC?:number;targetC?:number;thicknessCm?:number;sear?:boolean;wood?:string;wrap?:boolean;heat?:string;sideMinutes?:number;ovenMode?:string;pan?:string;vessel?:string;timers:Timer[];uncertain?:string[]}
interface Ingredient{name:string;amount:string;group?:string;uncertain?:boolean}
interface Recipe{id;ownerId;ownerName;title;description;category;ground:boolean;servings;photoPath?;ingredients[];steps[];notes;source;basedOnText?;createdAt;cooks:Cook[]}
interface Cook{id;recipeId;userId;userName;rating;note;photoPath?;createdAt}
warnings(step:Step,category:Category,ground:boolean):string[]
stepMinutes(s:Step):number; totalMinutes(r):number; formatMinutes(n):string; formatRange(t:Timer):string
filterRecipes(list,{q,method,category,maxMinutes,mineId}):Recipe[]
```

- [ ] **Step 1: Failing tests**, exact boundaries:
  - poultry target 73 warns, 74 does not; ground beef 70 warns, 71 not; ground poultry still needs 74; beef 62 warns, 63 not; fish 62 warns, 63 not; vegetables 50 never.
  - sous vide 54 °C with timer max 241 warns, 240 not; 54.4 °C at 600 not; range 200–300 at 54 warns (uses max).
  - sous vide poultry 59 warns, 60 with thickness and time does not; 65 without thickness or without time warns.
  - alternatives 15 and 25 in one step count 25; `formatMinutes(95)` = `1:35 שעות`, `formatMinutes(45)` = `45 דק׳`; `formatRange({3,4})` = `3–4 דק׳`.
  - search matches title or ingredient; method + category + max time combine with AND.
- [ ] **Step 2:** `npx vitest run` fails. **Step 3:** implement. **Step 4:** passes. **Step 5:** commit.

Thresholds are the [FSIS chart](https://www.fsis.usda.gov/food-safety/safe-food-handling-and-preparation/food-safety-basics/safe-temperature-chart), checked 2026-12-25.

### Task 2: Database and permissions

**Files:** Create `supabase/migrations/0001_init.sql`, `supabase/tests/{stub.sql,rls.test.mjs}`

**Interfaces — Produces:** tables `app_setup(admin_email)`, `members(user_id,display_name,role,active,scan_quota)`, `invites(code,created_by,created_at,expires_at,revoked_at)`, `recipes`, `cooks`, `scans(id,user_id,status,image_paths,result,error,created_at)`; RPCs `my_membership()`, `claim_admin(p_name)`, `redeem_invite(p_code,p_name)`, `create_invite()`, `revoke_invite(p_code)`, `set_member_active(p_user,p_active)`, `set_scan_quota(p_user,p_quota)`, `begin_scan(p_paths)`; private buckets `photos` and `scans`, object paths start with the user's id.

- [ ] **Step 1: Failing tests**, run as role `authenticated` with a per-test user against a throwaway Postgres 16:
  - signed-in non-member and anonymous read zero rows from every table
  - valid invite joins; expired, revoked and unknown codes are refused; the same code works for two people
  - a removed member reads nothing and cannot rejoin with a valid code; their recipes stay with their name
  - member edits and deletes own recipe, not another's; cannot forge `owner_id`/`owner_name`; cannot promote themself
  - admin deletes any recipe; member cannot create invites or change members
  - only the configured email can `claim_admin`, once
  - `based_on_text` survives deletion of the original
  - 30th scan passes, 31st refused; two concurrent at 29 give exactly one success; failed scans and `pending` older than 5 minutes do not count; paths of another user and more than 6 paths refused; last month's scans do not count
  - photos readable by members only; scan images by their owner only
- [ ] **Steps 2–5:** fail, implement, `node supabase/tests/rls.test.mjs` passes, commit.

### Task 3: Api layer

**Files:** Create `src/api/{api,demoApi,supabaseApi}.ts`; Test `src/api/demoApi.test.ts`, `src/api/mapping.test.ts`

**Interfaces — Produces:** `interface Api` with `session, signIn, signOut, join, listRecipes, saveRecipe, deleteRecipe, addCook, deleteCook, members, setMemberActive, invites, createInvite, revokeInvite, uploadPhoto, photoUrl, startScan, getScan, scanImages, discardScan`. `getScan` returns `{status:'pending'|'done'|'failed',draft?,error?}`.

- [ ] Tests: demo save/list/fork/rate round trip; row↔Recipe mapping round trip keeps every step field; pending over 5 minutes maps to `failed`. Fail, implement, pass, commit.

### Task 4: Browse, view, edit

**Files:** Create `src/ui/{App,Home,RecipePage,RecipeForm,Group,Welcome,art,Photo}.tsx`, `src/lib/{draft,image}.ts`, `src/styles.css`

- [ ] Port the mockup's look. Edit form fields per method as in the spec table; several timers per step with min and max.
- [ ] Tests in `e2e/flow.mjs` (demo mode, 390×800): add a recipe and find it by ingredient; warning appears and clears as the temperature changes; fork shows credit; owner sees edit, others see fork; delete asks first; `<img onerror>` in a title renders as text; a failed save keeps the text, and after reload the draft is offered; no sideways scroll on any screen at 360px.
- [ ] Commit.

### Task 5: Cook mode

**Files:** Create `src/ui/CookMode.tsx`, `src/lib/timers.ts`; Test `src/lib/timers.test.ts`

**Interfaces — Produces:** `startTimer, pauseTimer, resumeTimer, resetTimer, remainingMs(t,now)`, persisted in `localStorage`.

- [ ] Tests: remaining time is right after reload; pause and resume keep the remainder; two timers run together; an expired one reports once. E2e: alternatives show two timers; finishing leads to rating.
- [ ] Wake lock when supported; sound and message when a timer ends; the limits note is shown. Commit.

### Task 6: Scanning

**Files:** Create `supabase/functions/scan/{extract,index}.ts`, `src/ui/{ScanStart,ScanReview}.tsx`; Test `extract.test.ts`, `scripts/live-scan.mts`

**Interfaces — Produces:** `buildRequest(images)`, `parseResponse(json):{draft,sourceLines,uncertain}`, `userMessage(httpStatus|reason):string` in `extract.ts`.

- [ ] Prompt and schema start from `docs/cookbook-scan-test/run.py`, plus `category`, `ground`, per-method fields and `is_recipe`.
- [ ] Tests: range kept as min/max; null stays empty, never 0; malformed or truncated JSON gives a readable failure; 429 gives "נסו שוב מחר"; `is_recipe:false` gives "לא נמצא מתכון". Live check: the six synthetic pages still score with nothing missing.
- [ ] Function: check user → `begin_scan` → background work → update row. Deletes scan images older than 7 days.
- [ ] Review screen: photo, transcribed text, uncertain fields marked, required confirmation, images deleted after saving. Commit.

### Task 7: Installable, offline, export, setup guide

- [ ] PWA manifest and icons; the last loaded recipes open without a network; admin export to JSON; clear message when Supabase is unreachable.
- [ ] `README.md` in Hebrew: Supabase, Google sign-in, Gemini key, Cloudflare Pages, first admin. CI workflow file kept in `cookbook/`, not active in this repo.
- [ ] Full run: unit, SQL, e2e, build. Commit and push.

### Task 8: Go live (needs the user)

- [ ] New repo, Supabase project, Google sign-in, Cloudflare Pages. Then one real end-to-end pass: join by invite, scan a real page, cook, rate.
