// Runs the migration against a throwaway Postgres and checks who can do what.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, rmSync, chmodSync, chownSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import pg from 'pg'

const root = new URL('..', import.meta.url).pathname
const versions = readdirSync('/usr/lib/postgresql').sort((a, b) => b - a)
const bin = `/usr/lib/postgresql/${versions[0]}/bin`
const dir = mkdtempSync(join(tmpdir(), 'cookbook-pg-'))
const isRoot = process.getuid() === 0
const id = f => +execFileSync('id', [f, 'postgres'])
const run = (cmd, args) => execFileSync(isRoot ? 'runuser' : cmd, isRoot ? ['-u', 'postgres', '--', cmd, ...args] : args, { stdio: 'pipe', cwd: '/' })
if (isRoot) chownSync(dir, id('-u'), id('-g')); else chmodSync(dir, 0o700)

let pool
before(async () => {
  run(`${bin}/initdb`, ['-D', `${dir}/data`, '-U', 'postgres', '-A', 'trust', '--no-sync'])
  run(`${bin}/pg_ctl`, ['-D', `${dir}/data`, '-w', '-l', `${dir}/log`, '-o', `-k ${dir} -c listen_addresses= -c fsync=off`, 'start'])
  pool = new pg.Pool({ host: dir, user: 'postgres', database: 'postgres' })
  await pool.query(readFileSync(join(root, 'tests/stub.sql'), 'utf8'))
  for (const f of readdirSync(join(root, 'migrations')).sort()) await pool.query(readFileSync(join(root, 'migrations', f), 'utf8'))
  await pool.query(`insert into app_setup(admin_email) values ('Boss@example.com')`)
})
after(async () => {
  await pool?.end()
  try { run(`${bin}/pg_ctl`, ['-D', `${dir}/data`, '-m', 'immediate', 'stop']) } catch { /* never started */ }
  if (dir.includes('cookbook-pg-')) rmSync(dir, { recursive: true, force: true })
})

const sys = async (sql, p) => (await pool.query(sql, p)).rows
async function as(user, sql, p = [], role = 'authenticated') {
  const c = await pool.connect()
  try {
    await c.query('begin')
    await c.query(`select set_config('request.jwt.claims', $1, true)`, [user ? JSON.stringify({ sub: user }) : ''])
    await c.query(`set local role ${role}`)
    const r = await c.query(sql, p)
    await c.query('commit')
    return r.rows
  } catch (e) { await c.query('rollback'); throw e } finally { c.release() }
}
const user = async (email = `${randomUUID()}@example.com`, confirmed = true) => {
  const u = randomUUID()
  await sys('insert into auth.users values ($1,$2,$3)', [u, email, confirmed ? new Date() : null])
  return u
}
let bossId
const boss = async () => {
  if (!bossId) { bossId = await user('boss@example.com'); await as(bossId, `select claim_admin('המנהל')`) }
  return bossId
}
const invite = async () => (await as(await boss(), 'select create_invite() as c'))[0].c
const member = async (name = 'חבר') => { const u = await user(); await as(u, 'select redeem_invite($1,$2)', [await invite(), name]); return u }
const addRecipe = async (u, x = {}) => (await as(u, `insert into recipes(title,category,based_on_text) values ($1,'בקר',$2) returning *`, [x.title ?? 'בריסקט', x.based ?? null]))[0]
const paths = (u, n = 1) => Array.from({ length: n }, () => `${u}/${randomUUID()}.jpg`)
const scan = (u, p = paths(u)) => as(u, 'select begin_scan($1) as id', [p])
const fill = (u, n, status = 'done', at = 'now()') => sys(`insert into scans(user_id,status,image_paths,created_at) select $1,$2,'{}',${at} from generate_series(1,$3::int)`, [u, status, n])

const TABLES = ['members', 'invites', 'recipes', 'cooks', 'scans', 'app_setup']

test('strangers and visitors read nothing', async () => {
  const m = await member(); const r = await addRecipe(m)
  await as(m, 'insert into cooks(recipe_id,rating) values ($1,5)', [r.id]); await scan(m)
  const stranger = await user()
  for (const t of TABLES) for (const [u, role] of [[stranger, 'authenticated'], [null, 'anon']]) {
    const rows = await as(u, `select * from ${t}`, [], role).catch(e => { assert.match(e.message, /permission denied/); return [] })
    assert.equal(rows.length, 0, `${role} read ${t}`)
  }
  await assert.rejects(as(stranger, `insert into recipes(title,category) values ('x','בקר')`))
  await assert.rejects(as(stranger, `insert into cooks(recipe_id,rating) values ($1,5)`, [r.id]))
  for (const f of [`my_membership()`, `redeem_invite('x','y')`, `create_invite()`, `begin_scan('{}')`, `claim_admin('x')`])
    await assert.rejects(as(null, `select ${f}`, [], 'anon'), /permission denied/, f)
})

test('only the configured, confirmed email becomes admin, once', async () => {
  const other = await user(); await assert.rejects(as(other, `select claim_admin('x')`), /not_allowed/)
  const fake = await user('boss@example.com', false); await assert.rejects(as(fake, `select claim_admin('x')`), /not_allowed/)
  await boss()
  const again = await user('BOSS@example.com'); await assert.rejects(as(again, `select claim_admin('x')`), /not_allowed/)
})

test('membership state is reported', async () => {
  const s = await user(); assert.equal((await as(s, 'select my_membership() as m'))[0].m.state, 'none')
  const m = await member('דנה'); const x = (await as(m, 'select my_membership() as m'))[0].m
  assert.equal(x.state, 'active'); assert.equal(x.display_name, 'דנה'); assert.equal(x.role, 'member'); assert.equal(x.scans_used, 0)
})

test('one invite serves several people', async () => {
  const code = await invite()
  for (const n of ['א', 'ב']) { const u = await user(); await as(u, 'select redeem_invite($1,$2)', [code, n]); assert.ok((await as(u, 'select * from members')).length > 1) }
})

test('expired, revoked and unknown invites are refused', async () => {
  const u = await user()
  const expired = await invite(); await sys(`update invites set expires_at = now() - interval '1 second' where code=$1`, [expired])
  const revoked = await invite(); await as(await boss(), 'select revoke_invite($1)', [revoked])
  for (const c of [expired, revoked, 'nope', null]) await assert.rejects(as(u, `select redeem_invite($1,'x')`, [c]), /invalid_invite/)
  await assert.rejects(as(u, `select redeem_invite($1,'  ')`, [await invite()]), /name_required/)
  assert.equal((await as(u, 'select * from members')).length, 0)
})

test('an invite lasts 7 days', async () => {
  const [r] = await sys(`select extract(epoch from expires_at - created_at)/86400 as d from invites where code=$1`, [await invite()])
  assert.equal(+r.d, 7)
})

test('a removed member is out, cannot rejoin, and their recipes stay with their name', async () => {
  const m = await member('יואב'); const r = await addRecipe(m); const p = paths(m)[0]
  await as(m, `insert into storage.objects(bucket_id,name) values ('photos',$1)`, [p])
  await as(await boss(), 'select set_member_active($1,false)', [m])
  for (const t of ['members', 'recipes', 'cooks', 'scans']) assert.equal((await as(m, `select * from ${t}`)).length, 0, t)
  assert.equal((await as(m, 'select * from storage.objects')).length, 0)
  await assert.rejects(as(m, `select redeem_invite($1,'שוב')`, [await invite()]), /removed/)
  await assert.rejects(addRecipe(m)); await assert.rejects(scan(m), /not_member/)
  assert.equal((await as(m, 'delete from recipes where id=$1 returning id', [r.id])).length, 0)
  assert.equal((await as(m, 'select my_membership() as m'))[0].m.state, 'removed')
  const other = await member(); assert.equal((await as(other, 'select owner_name from recipes where id=$1', [r.id]))[0].owner_name, 'יואב')
  await as(await boss(), 'select set_member_active($1,true)', [m]); assert.ok((await as(m, 'select * from recipes')).length)
})

test('members change only their own recipes', async () => {
  const a = await member(), b = await member(); const r = await addRecipe(a)
  assert.equal((await as(b, `update recipes set title='גנוב' where id=$1 returning id`, [r.id])).length, 0)
  assert.equal((await as(b, 'delete from recipes where id=$1 returning id', [r.id])).length, 0)
  assert.equal((await as(a, `update recipes set title='חדש' where id=$1 returning title`, [r.id]))[0].title, 'חדש')
  assert.equal((await as(a, 'delete from recipes where id=$1 returning id', [r.id])).length, 1)
})

test('ownership cannot be forged', async () => {
  const a = await member('אמיתי'), b = await member('קורבן')
  const [r] = await as(a, `insert into recipes(title,category,owner_id,owner_name) values ('x','בקר',$1,'קורבן') returning *`, [b])
  assert.equal(r.owner_id, a); assert.equal(r.owner_name, 'אמיתי')
  const [u] = await as(a, `update recipes set owner_id=$2, owner_name='קורבן' where id=$1 returning *`, [r.id, b])
  assert.equal(u.owner_id, a); assert.equal(u.owner_name, 'אמיתי')
  const [c] = await as(a, `insert into cooks(recipe_id,rating,user_id,user_name) values ($1,1,$2,'קורבן') returning *`, [r.id, b])
  assert.equal(c.user_id, a); assert.equal(c.user_name, 'אמיתי')
})

test('members cannot promote themselves or manage the group', async () => {
  const a = await member(), b = await member()
  await assert.rejects(as(a, `update members set role='admin' where user_id=$1`, [a]), /permission denied/)
  await assert.rejects(as(a, `insert into members(user_id,display_name,role) values ($1,'x','admin')`, [await user()]), /permission denied/)
  await assert.rejects(as(a, `insert into invites(code,created_by) values ('x',$1)`, [a]), /permission denied/)
  for (const [f, p] of [['create_invite()', []], ['revoke_invite($1)', ['x']], ['set_member_active($1,false)', [b]], ['set_scan_quota($1,999)', [a]]])
    await assert.rejects(as(a, `select ${f}`, p), /not_allowed/, f)
  assert.equal((await as(a, 'select * from invites')).length, 0)
})

test('admin deletes anything, edits only their own, and cannot be removed', async () => {
  const a = await member(); const r = await addRecipe(a); const c = (await as(a, 'insert into cooks(recipe_id,rating) values ($1,3) returning id', [r.id]))[0]
  const b = await boss()
  assert.equal((await as(b, `update recipes set title='y' where id=$1 returning id`, [r.id])).length, 0)
  assert.equal((await as(b, 'delete from cooks where id=$1 returning id', [c.id])).length, 1)
  assert.equal((await as(b, 'delete from recipes where id=$1 returning id', [r.id])).length, 1)
  await assert.rejects(as(b, 'select set_member_active($1,false)', [b]), /not_allowed/)
})

test('credit survives deletion of the original', async () => {
  const a = await member(), b = await member(); const orig = await addRecipe(a)
  const copy = await addRecipe(b, { based: 'בריסקט של אמא' }); await as(a, 'delete from recipes where id=$1', [orig.id])
  assert.equal((await as(b, 'select based_on_text from recipes where id=$1', [copy.id]))[0].based_on_text, 'בריסקט של אמא')
})

test('deleting an account in the dashboard keeps the recipe and the name', async () => {
  const a = await member('עוזב'); const r = await addRecipe(a); await as(a, 'insert into cooks(recipe_id,rating) values ($1,4)', [r.id])
  await sys('delete from auth.users where id=$1', [a])
  const [x] = await sys('select owner_id, owner_name from recipes where id=$1', [r.id]); assert.deepEqual(x, { owner_id: null, owner_name: 'עוזב' })
})

test('ratings are 1 to 5 and only the author or admin removes one', async () => {
  const a = await member(), b = await member(); const r = await addRecipe(a)
  for (const n of [0, 6]) await assert.rejects(as(b, 'insert into cooks(recipe_id,rating) values ($1,$2)', [r.id, n]), /check/)
  const [c] = await as(b, 'insert into cooks(recipe_id,rating) values ($1,5) returning id', [r.id])
  assert.equal((await as(a, 'delete from cooks where id=$1 returning id', [c.id])).length, 0)
  assert.equal((await as(b, 'delete from cooks where id=$1 returning id', [c.id])).length, 1)
})

test('30 scans a month, then no more', async () => {
  const a = await member(); await fill(a, 29); await scan(a)
  await assert.rejects(scan(a), /quota/)
  assert.equal((await as(a, 'select my_membership() as m'))[0].m.scans_used, 30)
  await as(await boss(), 'select set_scan_quota($1,31)', [a]); await scan(a)
})

test('two scans at the same moment at 29 give one success', async () => {
  const a = await member(); await fill(a, 29)
  const r = await Promise.allSettled([scan(a), scan(a), scan(a)])
  assert.equal(r.filter(x => x.status === 'fulfilled').length, 1)
})

test('failed, abandoned and last month scans do not count', async () => {
  const a = await member(); await fill(a, 30, 'failed'); await fill(a, 30, 'pending', `now() - interval '6 minutes'`); await fill(a, 30, 'done', `now() - interval '32 days'`)
  await scan(a)
})

test('scan images must be the caller\'s own, 1 to 6', async () => {
  const a = await member(), b = await member()
  await assert.rejects(scan(a, paths(b)), /bad_images/); await assert.rejects(scan(a, []), /bad_images/); await assert.rejects(scan(a, paths(a, 7)), /bad_images/)
  await assert.rejects(scan(a, [`${a}/../${b}/x.jpg`]), /bad_images/); await assert.rejects(scan(a, [null]), /bad_images/)
  await scan(a, paths(a, 6))
})

test('scans are private, and members cannot edit them to regain quota', async () => {
  const a = await member(), b = await member(); const [{ id }] = await scan(a)
  assert.equal((await as(b, 'select * from scans')).length, 0)
  await assert.rejects(as(a, 'delete from scans'), /permission denied/); await assert.rejects(as(a, `update scans set status='failed'`), /permission denied/)
  await as(a, 'select discard_scan($1)', [id]); assert.equal((await sys('select cardinality(image_paths) n from scans where id=$1', [id]))[0].n, 1, 'still being read')
  await as(null, `update scans set status='done', result='{}' where id=$1`, [id], 'service_role')
  await as(b, 'select discard_scan($1)', [id]); assert.equal((await sys('select cardinality(image_paths) n from scans where id=$1', [id]))[0].n, 1)
  await as(a, 'select discard_scan($1)', [id]); assert.equal((await sys('select cardinality(image_paths) n from scans where id=$1', [id]))[0].n, 0)
  assert.equal((await as(a, 'select my_membership() as m'))[0].m.scans_used, 1)
})

test('files: photos for members, scan images for their owner', async () => {
  const a = await member(), b = await member(), s = await user()
  const put = (u, bucket, name) => as(u, 'insert into storage.objects(bucket_id,name) values ($1,$2)', [bucket, name])
  const [p] = paths(a)
  await put(a, 'photos', p); await put(a, 'scans', p)
  const see = async (u, bucket) => (await as(u, 'select * from storage.objects where bucket_id=$1 and name=$2', [bucket, p])).length
  assert.deepEqual([await see(a, 'photos'), await see(b, 'photos'), await see(s, 'photos')], [1, 1, 0])
  assert.deepEqual([await see(a, 'scans'), await see(b, 'scans'), await see(await boss(), 'scans')], [1, 0, 0])
  for (const bucket of ['photos', 'scans']) { await assert.rejects(put(b, bucket, paths(a)[0])); await assert.rejects(put(s, bucket, paths(s)[0])) }
  assert.equal((await as(b, `delete from storage.objects where name=$1 returning id`, [p])).length, 0)
  assert.equal((await as(a, `delete from storage.objects where name=$1 returning id`, [p])).length, 2)
  assert.deepEqual((await sys('select public from storage.buckets')).map(x => x.public), [false, false])
})
