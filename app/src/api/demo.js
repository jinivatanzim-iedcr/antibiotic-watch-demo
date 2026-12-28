// Demo "server": the real database code runs inside the browser (PGlite), filled with an invented district.
import { API_FUNCTIONS } from '../config.js'
import { ApiError, classify } from './errors.js'
import shim from '../../../dev/auth_shim.sql?raw'
import m1 from '../../../supabase/migrations/20261223000001_core.sql?raw'
import m2 from '../../../supabase/migrations/20261223000002_logic.sql?raw'
import m3 from '../../../supabase/migrations/20261223000003_api.sql?raw'
import m4 from '../../../supabase/migrations/20261223000004_rls.sql?raw'
import m5 from '../../../supabase/migrations/20261228000005_card_and_received.sql?raw'
import seed from '../../../supabase/demo/demo_seed.sql?raw'

// Each reset moves to a new database name. Deleting the old one can wait for ever when another tab has it open,
// so the fresh demo must never depend on that delete.
const GEN_KEY = 'aw-demo-gen'
let memGen = 0
const gen = () => { try { return Number(localStorage.getItem(GEN_KEY)) || memGen } catch { return memGen } }
const dbName = (g) => 'aw-demo-v4-' + g
const drop = (name) => { try { indexedDB.deleteDatabase('/pglite/' + name) } catch { /* best effort */ } }
let dbPromise = null
let offlineSim = false
const SESSION_KEY = 'aw-demo-session-v2'

async function open(onProgress) {
  drop('aw-demo-v1'); drop('aw-demo-v2'); if (gen() > 0) drop(dbName(gen() - 1))
  const { PGlite } = await import('@electric-sql/pglite')
  const { default: b64 } = await import('../../node_modules/@electric-sql/pglite/dist/pglite.data?b64')
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  const fsBundle = () => new Blob([bytes])
  let db
  try { db = new PGlite('idb://' + dbName(gen()), { fsBundle: fsBundle() }); await db.waitReady } catch {
    db = new PGlite({ fsBundle: fsBundle() }); await db.waitReady   // memory only: the demo resets when the page reloads
  }
  const ok = (await db.query("select to_regclass('public.districts') is not null as ok")).rows[0].ok
  if (!ok) {
    onProgress?.('schema')
    for (const sql of [shim, m1, m2, m3, m4, m5, seed]) await db.exec(sql)
  }
  const has = (await db.query('select exists (select 1 from public.districts where is_demo) as has')).rows[0].has
  if (!has) { onProgress?.('seed'); await db.query('select demo.seed()') }
  return db
}

function db(onProgress) { if (!dbPromise) dbPromise = open(onProgress); return dbPromise }

// Another tab restarted the demo: this tab starts again too, so both show the same data.
if (typeof window !== 'undefined') window.addEventListener('storage', (e) => { if (e.key === GEN_KEY) location.reload() })

export default {
  mode: 'demo',
  warmUp(onProgress) { return db(onProgress) },
  setOfflineSim(v) { offlineSim = !!v },
  getOfflineSim() { return offlineSim },
  async signIn(email, password) {
    if (offlineSim) throw new ApiError('offline (demo switch)', 'network')
    const d = await db()
    const r = await d.query('select id from auth.users where email = lower($1) and encrypted_password = auth.demo_hash($1, $2)', [email.trim(), password])
    if (!r.rows.length) throw new ApiError('Wrong email or password', 'login')
    const s = { userId: r.rows[0].id, email: email.trim().toLowerCase() }
    localStorage.setItem(SESSION_KEY, JSON.stringify(s))
    return s
  },
  async signUp() { throw new ApiError('In the demo, use one of the invented accounts.', 'login') },
  async signOut() { localStorage.removeItem(SESSION_KEY) },
  async session() { try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { return null } },
  async rpc(fn, p) {
    if (!API_FUNCTIONS.includes(fn)) throw new ApiError('unknown function ' + fn, 'server', 'INVALID')
    if (offlineSim) throw new ApiError('offline (demo switch)', 'network')
    const s = await this.session()
    if (!s) throw new ApiError('not signed in', 'auth')
    const d = await db()
    try {
      return await d.transaction(async (tx) => {
        await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: s.userId, role: 'authenticated' })])
        await tx.query('set local role authenticated')
        const r = await tx.query(`select public.${fn}($1::jsonb) as r`, [JSON.stringify(p || {})])
        return r.rows[0].r
      })
    } catch (e) { throw classify(e) }
  },
  async reset() {
    localStorage.removeItem(SESSION_KEY)
    memGen = gen() + 1
    try { localStorage.setItem(GEN_KEY, String(memGen)) } catch { /* memory only */ }
    dbPromise = null
  }
}
