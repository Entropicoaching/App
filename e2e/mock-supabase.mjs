// ORDRE 153 · commit 1 — lokal erstatning for Supabase til e2e-provet.
// -----------------------------------------------------------------------------
// Ingen atlet-data, ingen produktions-Supabase, intet netværk uden for denne
// maskine. Taler de SAMME REST-former som @supabase/supabase-js rent faktisk
// sender (læst i node_modules/@supabase/postgrest-js og .../auth-js's kilde
// før dette blev skrevet — se docs/E2E.md), så appen kan pege direkte på
// mocken via .env.e2e uden en eneste kodeændring i src/.
//
// Dækker: PostgREST-formen for GET/POST/PATCH/DELETE på /rest/v1/<tabel>
// (select med simpelt indlejret embed, eq/neq/lt/lte/gt/gte/in/is/or-filtre,
// order, limit), /rest/v1/rpc/<navn>, og GoTrue-formen for
// /auth/v1/token (password + refresh_token), /auth/v1/signup, /auth/v1/logout, /auth/v1/user.
//
// ORDRE 155: storage er nu et ægte in-memory objektlager (upload → signeret
// URL → hentning med Range-støtte), så "upload og gå" + coachens signerede
// afspilning kan proves med rigtige bytes, ikke kun en kvittering. Plus
// fejlinjektion (/__e2e/fault) og en rigtig get_my_shared_video_analyses_v3.
//
// ÆRLIG GRÆNSE: dette er IKKE en generel PostgREST-klon. Filtre/operatorer
// er dem appen rent faktisk bruger (grep'et i src/ før dette blev skrevet).
// RLS, storage-politikker og ægte Postgres-typer/constraints simuleres ikke —
// se docs/E2E.md.

import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { draftNextWeekMock } from './mockDraftNextWeek.mjs'
import { husstandRpc } from './husstand-rpc.mjs'

// Tabel -> { embedNavn: { type: 'children'|'parent', table, fk } }
//   children: fremmedtabellens `fk`-kolonne peger PÅ denne række (én-til-mange)
//   parent:   DENNE rækkes `fk`-kolonne peger på fremmedtabellens id (mange-til-én)
// Kolonner den ægte Postgres-tabel sætter via `DEFAULT now()`, når klienten
// ikke sender dem selv (ORDRE 401: logSet sender nu logged_at = tidspunktet
// for "Godkendt"; mocken beholder en medsendt værdi, som Postgres).
// Uden denne default insertede rækker med `undefined`, og fx Dashboard.jsx's
// fetchAthleteLastLogs crashede på `.slice()` af et undefined felt — samme
// slags stille fejl ordre 153 findes for at fange, blot her i mocken selv.
// Ordre 3380a: migrationspakken uge 50 (prod 8. dec.) gav unikke nøgler ud over id. Et INSERT uden on_conflict,
// der rammer en eksisterende række på nøglen, afvises som i Postgres (409/23505). Manglende kolonner får
// databasens standard først (meet_results.entered_by = 'coach').
const UNIQUE_KEYS = {
  readiness_logs: { name: 'readiness_logs_en_pr_dag', cols: ['athlete_id', 'logged_date'] },
  meet_results: { name: 'meet_results_en_pr_dag', cols: ['athlete_id', 'meet_date', 'entered_by'] },
}
// 4347: messages.read_by_coach er false ved insert som i databasen (coach-briefing-v1.sql læser null som false);
// så prøver × (update read_by_coach true ... eq read_by_coach false) rækken, som i produktionen.
const INSERT_DEFAULTS = { meet_results: { entered_by: 'coach' }, messages: { read_by_coach: false } }
// nutrition_targets_v1_ingen_gentagelse: samme mål som det, der gælder nu (atlet og dato), gemmes ikke; insert giver intet.
const TARGET_FIELDS = ['set_by', 'kcal', 'protein_g', 'water_ml']
const sameTarget = (rows, item) => {
  const now = rows.filter(r => r.athlete_id === item.athlete_id && r.effective_from === item.effective_from)
    .sort((a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')))[0]
  return !!now && TARGET_FIELDS.every(c => (now[c] ?? null) === (item[c] ?? null))
}

const TIMESTAMP_DEFAULTS = {
  exercise_logs: ['logged_at'],
  // personal_records: AthleteView.jsx's fetchPRs sorterer på `created_at`,
  // men dashboard/AnalyseTab.jsx's PR-tidslinje sorterer samme tabel på
  // `logged_at` — ingen af de to sættes af klienten ved insert (se savePR()
  // i AthleteView.jsx). Uafklaret om det er samme kolonne under to navne i
  // den ægte DB eller et reelt navne-mismatch (se docs/E2E.md); mocken
  // sætter begge, så ingen af de to læsesider crasher.
  personal_records: ['created_at', 'logged_at'],
  messages: ['created_at'],
  readiness_logs: ['created_at'],
  video_analyses: ['created_at'],
  // 1938: kostplan_v1_seen.seen_at har default now() i migrationsudkastet.
  kostplan_v1_seen: ['seen_at'],
  // 2990: weekly_checkin_v1.sent_at sættes af serveren (weeklySend.mjs); Indbakkens check-in-signal læser den.
  weekly_checkin_v1: ['sent_at'],
}

// ORDRE 209 · commit 3: src/volume/rettelser.js prøver ved kørsel om
// exercise_muscle_overrides findes (ét HEAD-opslag, `select(.., {head:true,
// count:'exact'})`), og falder stille tilbage til localStorage hvis ikke.
// Uden dette ville mocken (som ellers selvopretter enhver tabel som tom —
// se `ensure()`) altid lade tabellen "findes", og localStorage-stien ville
// aldrig blive provet i e2e. Opt-in via env, IKKE en spec-fil, så ingen
// eksisterende spec ændres: `E2E_HIDE_TABLES=exercise_muscle_overrides npm
// run e2e` kører migrations-før-tilstanden; uden variablen (standard, alle
// nuværende specs) opfører tabellen sig som enhver anden — findes, tom.
const HIDDEN_TABLES = new Set(
  (process.env.E2E_HIDE_TABLES || '').split(',').map(t => t.trim()).filter(Boolean)
)

// 400, bevidst ikke 404: Node/undicis fetch fjerner altid response-body på
// et HEAD-svar (afprøvet direkte før dette blev skrevet), så
// postgrest-js's "404 + tomt body" tolkes som success (se dens
// processResponse) — en fejlstatus uden for det carve-out er nødvendig for
// at HEAD-opslaget rent faktisk rapporterer en fejl.
// U8 (ordre 78): push-tabellerne har RLS "kun egen række" og user_id = auth.uid() som standard.
// Mocken efterligner netop det for disse to tabeller; alle andre tabeller er uændrede.
const OWN_ROW_TABLES = new Set(['push_subscriptions_v1', 'push_preferences_v1'])

// 4190: sendJson ligger i createMockSupabase og gives med (som videoRegelFejl); før kastede skjulte tabeller 500.
function sendTabelFindesIkke(res, table, sendJson) {
  sendJson(res, 400, { code: '42P01', message: `relation "public.${table}" does not exist`, details: null, hint: null })
}

const EMBEDS = {
  weeks: {
    sessions: { type: 'children', table: 'sessions', fk: 'week_id' },
  },
  sessions: {
    exercises: { type: 'children', table: 'exercises', fk: 'session_id' },
    weeks: { type: 'parent', table: 'weeks', fk: 'week_id' },
  },
  exercises: {
    sessions: { type: 'parent', table: 'sessions', fk: 'session_id' },
  },
  exercise_logs: {
    exercises: { type: 'parent', table: 'exercises', fk: 'exercise_id' },
  },
}

function splitTopLevel(str) {
  const parts = []
  let depth = 0
  let cur = ''
  for (const ch of str) {
    if (ch === '(') depth++
    if (ch === ')') depth--
    if (ch === ',' && depth === 0) { parts.push(cur); cur = '' }
    else cur += ch
  }
  if (cur) parts.push(cur)
  return parts.map(s => s.trim()).filter(Boolean)
}

function parseSelect(selectStr) {
  return splitTopLevel(selectStr).map(tok => {
    const m = tok.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\((.*)\)$/s)
    if (m) return { embed: m[1], sub: m[2] || '*' }
    return { col: tok }
  })
}

function coerce(val) {
  if (val === 'null') return null
  if (val === 'true') return true
  if (val === 'false') return false
  return val
}

function matchOne(row, col, op, rawVal) {
  const val = coerce(rawVal)
  const cell = row[col]
  switch (op) {
    case 'eq': return (cell !== null && typeof cell === 'object' ? JSON.stringify(cell) : String(cell)) === String(val)
    case 'neq': return String(cell) !== String(val)
    case 'lt': return cell != null && cell < (isNaN(val) ? val : Number(val))
    case 'lte': return cell != null && cell <= (isNaN(val) ? val : Number(val))
    case 'gt': return cell != null && cell > (isNaN(val) ? val : Number(val))
    case 'gte': return cell != null && cell >= (isNaN(val) ? val : Number(val))
    case 'is': return val === null ? (cell === null || cell === undefined) : cell === val
    case 'in': {
      const list = String(rawVal).replace(/^\(/, '').replace(/\)$/, '').split(',').map(s => s.trim())
      return list.includes(String(cell))
    }
    case 'like':
    case 'ilike': {
      const pattern = String(val).replace(/%/g, '.*')
      const re = new RegExp(`^${pattern}$`, op === 'ilike' ? 'i' : '')
      return re.test(String(cell ?? ''))
    }
    default: return true
  }
}

function evalCondition(row, cond) {
  const [col, op, ...rest] = cond.split('.')
  return matchOne(row, col, op, rest.join('.'))
}

function applyFilters(rows, searchParams) {
  let result = rows
  for (const [key, raw] of searchParams.entries()) {
    if (['select', 'order', 'limit', 'offset', 'on_conflict'].includes(key)) continue
    if (key === 'or') {
      const inner = raw.replace(/^\(/, '').replace(/\)$/, '')
      const conds = splitTopLevel(inner)
      result = result.filter(r => conds.some(c => evalCondition(r, c)))
      continue
    }
    const [op, ...rest] = raw.split('.')
    const val = rest.join('.')
    result = result.filter(r => matchOne(r, key, op, val))
  }
  return result
}

function applyOrder(rows, orderParam) {
  if (!orderParam) return rows
  const specs = orderParam.split(',').map(s => {
    const [col, ...mods] = s.split('.')
    return { col, desc: mods.includes('desc') }
  })
  return [...rows].sort((a, b) => {
    for (const { col, desc } of specs) {
      const av = a[col]
      const bv = b[col]
      if (av === bv) continue
      const cmp = av == null ? -1 : bv == null ? 1 : av < bv ? -1 : 1
      return desc ? -cmp : cmp
    }
    return 0
  })
}

// ORDRE 2678: check-reglen video_analyses_v3_payload_bounds, som den staar i databasen. Mocken har ingen
// check-regler ellers, saa 2652 var groen mens live afviste hver afventende send. Opt-in via
// createMockSupabase(.., { videoRegel: 'gammel' | 'ny' }) eller env E2E_VIDEO_REGEL; uden flag ingen kontrol.
// gammel = live i dag (migration 20260815123142). ny = udkastet 20261130_video_payload_bounds_awaiting.sql.
// SQL-semantik: en null i et led goer hele udtrykket null, og coalesce(.., false) afviser raekken.
const VIDEO_REGEL_NAVN = 'video_analyses_v3_payload_bounds'
const arrLen = v => (Array.isArray(v) ? v.length : null)
const size = v => (v == null ? 0 : JSON.stringify(v).length)
const isObj = v => v != null && typeof v === 'object' && !Array.isArray(v)
const imellem = (v, a, b) => v != null && v >= a && v <= b
function videoRegelOk(r, regel) {
  if ((r.source_mode ?? '') !== 'athlete_submission') return true
  const faelles = r.schema_version === 3 && r.schema_v === 3
    && (r.load_kg == null || imellem(r.load_kg, 0, 1000)) && (r.rpe == null || imellem(r.rpe, 0, 10))
    && (r.low_conf_pct == null || imellem(r.low_conf_pct, 0, 100))
    && (r.position_quality_pct == null || imellem(r.position_quality_pct, 0, 100))
    && (r.bar_path == null || (isObj(r.bar_path) && size(r.bar_path) <= 262144))
    && r.coach_note == null && r.bias_note == null
  const faerdig = imellem(r.reps_count, 1, 20) && isObj(r.metrics) && size(r.metrics) <= 262144
    && Array.isArray(r.findings) && r.findings.length <= 32 && size(r.findings) <= 131072
    && Array.isArray(r.rep_details) && arrLen(r.rep_details) === r.reps_count && size(r.rep_details) <= 131072
  if (regel === 'ny' && r.analysis_state === 'awaiting_analysis') {
    return faelles && (r.reps_count == null || r.reps_count === 0)
      && (r.metrics == null || (isObj(r.metrics) && size(r.metrics) <= 262144))
      && (r.findings == null || (Array.isArray(r.findings) && r.findings.length === 0))
      && (r.rep_details == null || (Array.isArray(r.rep_details) && r.rep_details.length === 0))
  }
  return faelles && faerdig
}
function videoRegelFejl(res, sendJson) {
  return sendJson(res, 400, { code: '23514', message: `new row for relation "video_analyses" violates check constraint "${VIDEO_REGEL_NAVN}"`, details: null, hint: null })
}

// ORDRE 456: maxRows efterligner Supabase' "Max rows" (PostgREST db-max-rows):
// et GET giver hoejst saa mange raekker, uanset limit.
export function createMockSupabase({ users, tables }, { maxRows = null, videoRegel = process.env.E2E_VIDEO_REGEL || null } = {}) {
  let clockOffsetMs = 0
  const clockNow = () => new Date(Date.now() + clockOffsetMs).toISOString()
  const db = {}
  for (const [table, rows] of Object.entries(tables || {})) {
    db[table] = rows.map(r => ({ ...r }))
  }
  const ensure = t => { if (!db[t]) db[t] = []; return db[t] }

  // e2e-brugere: email -> { id, email, password, role }. Password sammenlignes
  // i klartekst — kun til denne lokale mock, aldrig en ægte auth-server.
  const usersByEmail = new Map(users.map(u => [u.email.toLowerCase(), u]))
  const usersById = new Map(users.map(u => [u.id, u]))
  const tokensToUser = new Map() // access_token -> userId
  const authCalls = [] // 2749: recover, resend og update-user

  // In-memory objektlager: "<bucket>/<path>" -> { buffer, contentType }. Ægte
  // bytes (ikke bare en kvittering), så coachens signerede hentning (ordre
  // 155 · commit 2) rent faktisk kan spille den samme video af.
  const storageObjects = new Map()
  const signTokens = new Map() // token -> "<bucket>/<path>"

  // ORDRE 155 · commit 3: fejlinjektion pr. kald. Sat via
  // POST /__e2e/fault { pathPrefix, method, mode: '500'|'timeout'|'missing-function', times }.
  // 'timeout' er bevidst en øjeblikkelig forbindelsesafbrydelse, ikke et
  // ægte 12s-hæng op til appens egen fetchWithTimeout-grænse — samme
  // brugeroplevede udfald (fetch afvises), uden at gøre e2e-suiten langsom.
  // Se docs/E2E.md.
  const faultQueue = []
  const deleteNul = { value: false } // ORDRE 3643: POST /__e2e/delete-nul { on } faar DELETE til at slette nul raekker uden fejl
  function takeFault(method, pathname) {
    const idx = faultQueue.findIndex(f => f.method === method && pathname.startsWith(f.pathPrefix))
    if (idx === -1) return null
    const fault = faultQueue[idx]
    fault.remaining -= 1
    if (fault.remaining <= 0) faultQueue.splice(idx, 1)
    return fault
  }

  function fakeUser(u) {
    const now = new Date().toISOString()
    return {
      id: u.id,
      aud: 'authenticated',
      role: 'authenticated',
      email: u.email,
      email_confirmed_at: now,
      phone: '',
      confirmed_at: now,
      last_sign_in_at: now,
      app_metadata: { provider: 'email', providers: ['email'] },
      user_metadata: {},
      identities: [],
      created_at: now,
      updated_at: now,
    }
  }

  // 4271: fornyelse giver den bruger, der ejer refresh-tokenet (før: den første bruger med et token, fx coachen).
  const refreshToUser = new Map()
  function issueSession(u) {
    const accessToken = `e2e-access-${randomUUID()}`
    const refreshToken = `e2e-refresh-${randomUUID()}`
    tokensToUser.set(accessToken, u.id)
    refreshToUser.set(refreshToken, u.id)
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      // 24t — langt ud over testens levetid, så autoRefreshToken aldrig
      // rammer under et enkelt spec-løb (se supabase.js's REFRESH_MARGIN_MS).
      expires_in: 86400,
      token_type: 'bearer',
      user: fakeUser(u),
    }
  }

  function project(table, row, selectStr) {
    if (!selectStr || selectStr === '*') return { ...row }
    const tokens = parseSelect(selectStr)
    const out = {}
    let includeAll = false
    for (const tok of tokens) {
      if (tok.col === '*') { includeAll = true; continue }
      if (tok.col) { out[tok.col] = row[tok.col]; continue }
      const rel = EMBEDS[table]?.[tok.embed]
      if (!rel) { out[tok.embed] = rel === undefined ? null : out[tok.embed]; continue }
      if (rel.type === 'children') {
        const rows = (db[rel.table] || []).filter(r => r[rel.fk] === row.id)
        out[tok.embed] = rows.map(r => project(rel.table, r, tok.sub))
      } else {
        const parent = (db[rel.table] || []).find(r => r.id === row[rel.fk])
        out[tok.embed] = parent ? project(rel.table, parent, tok.sub) : null
      }
    }
    return includeAll ? { ...row, ...out } : out
  }

  function withCors(res) {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, PUT, OPTIONS')
    res.setHeader('Access-Control-Allow-Headers', '*')
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range')
  }

  async function readJson(req) {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const raw = Buffer.concat(chunks).toString('utf8')
    if (!raw) return null
    try { return JSON.parse(raw) } catch { return null }
  }

  function sendJson(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json' })
    res.end(body === undefined ? '' : JSON.stringify(body))
  }

  function wantsRepresentation(req) {
    return (req.headers['prefer'] || '').includes('return=representation')
  }
  function wantsSingleObject(req) {
    return (req.headers['accept'] || '') === 'application/vnd.pgrst.object+json'
  }

  async function handleAuth(req, res, url) {
    if (req.method === 'POST' && url.pathname === '/auth/v1/token') {
      const grant = url.searchParams.get('grant_type')
      const body = await readJson(req) || {}
      if (grant === 'password') {
        const u = usersByEmail.get(String(body.email || '').toLowerCase())
        if (!u || u.password !== body.password) {
          return sendJson(res, 400, { error: 'invalid_grant', error_description: 'Invalid login credentials', msg: 'Invalid login credentials' })
        }
        // 2749: bruger uden bekraeftet mail afvises som i produktion.
        if (u.unconfirmed) return sendJson(res, 400, { error: 'email_not_confirmed', msg: 'Email not confirmed' })
        return sendJson(res, 200, issueSession(u))
      }
      if (grant === 'refresh_token') {
        const userId = refreshToUser.get(String(body.refresh_token || '')) ?? [...tokensToUser.values()].find(id => usersById.has(id))
        const u = usersById.get(userId)
        if (!u) return sendJson(res, 400, { error: 'invalid_grant', msg: 'Invalid refresh token' })
        return sendJson(res, 200, issueSession(u))
      }
      return sendJson(res, 400, { error: 'unsupported_grant_type', msg: `Ukendt grant_type: ${grant}` })
    }
    if (req.method === 'POST' && url.pathname === '/auth/v1/signup') {
      // 2059: tilmelding som i produktion: ny bruger, atlet-profil, og atletrækken med samme mail og user_id null kobles.
      const body = await readJson(req) || {}
      const email = String(body.email || '').toLowerCase()
      authCalls.push({ path: 'signup', email, redirectTo: url.searchParams.get('redirect_to') }) // 2752
      if (!email || !body.password) return sendJson(res, 422, { error: 'validation_failed', msg: 'Email og adgangskode mangler' })
      if (usersByEmail.has(email)) return sendJson(res, 422, { error: 'user_already_exists', msg: 'User already registered' })
      const u = { id: randomUUID(), email, password: body.password, role: 'athlete' }
      usersByEmail.set(email, u); usersById.set(u.id, u)
      ensure('profiles').push({ id: u.id, role: 'athlete', email, last_seen: null })
      for (const a of ensure('athletes')) if (a.user_id == null && String(a.email || '').toLowerCase() === email) a.user_id = u.id
      return sendJson(res, 200, issueSession(u))
    }
    if (req.method === 'POST' && url.pathname === '/auth/v1/logout') {
      const jwt = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '')
      tokensToUser.delete(jwt)
      res.writeHead(204)
      res.end()
      return
    }
    // 2749: glemt kode og send igen. Svarer neutralt som produktion, uanset om mailen findes; kaldene noteres til assertions.
    if (req.method === 'POST' && (url.pathname === '/auth/v1/recover' || url.pathname === '/auth/v1/resend')) {
      const body = await readJson(req) || {}
      authCalls.push({ path: url.pathname.replace('/auth/v1/', ''), email: String(body.email || '').toLowerCase(), type: body.type, redirectTo: url.searchParams.get('redirect_to') })
      return sendJson(res, 200, {})
    }
    if (req.method === 'PUT' && url.pathname === '/auth/v1/user') {
      const jwt = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '')
      const u = usersById.get(tokensToUser.get(jwt))
      if (!u) return sendJson(res, 401, { error: 'unauthorized', msg: 'Ingen session' })
      const body = await readJson(req) || {}
      authCalls.push({ path: 'update-user', email: u.email })
      if (body.password) u.password = body.password
      return sendJson(res, 200, fakeUser(u))
    }
    if (req.method === 'GET' && url.pathname === '/auth/v1/user') {
      const jwt = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '')
      const userId = tokensToUser.get(jwt)
      const u = usersById.get(userId)
      if (!u) return sendJson(res, 401, { error: 'unauthorized', msg: 'Ingen session' })
      return sendJson(res, 200, fakeUser(u))
    }
    sendJson(res, 404, { error: 'not-found' })
  }

  async function handleRest(req, res, url) {
    const table = decodeURIComponent(url.pathname.replace('/rest/v1/', ''))
    if (HIDDEN_TABLES.has(table)) return sendTabelFindesIkke(res, table, sendJson)
    const rows = ensure(table)
    const selectStr = url.searchParams.get('select')
    let ownUser = null
    if (OWN_ROW_TABLES.has(table)) {
      ownUser = tokensToUser.get((req.headers['authorization'] || '').replace(/^Bearer\s+/i, ''))
      if (!ownUser) return sendJson(res, 401, { code: '42501', message: `permission denied for table ${table}` })
      url.searchParams.append('user_id', `eq.${ownUser}`)
    }

    // HEAD (ordre 209 · commit 3): kun brugt til "findes tabellen"-opslag i
    // dag (rettelser.js). Ingen body — kun status + Content-Range, som
    // postgrest-js læser for `count` (se dens processResponse).
    if (req.method === 'HEAD') {
      const result = applyFilters(rows, url.searchParams)
      res.writeHead(200, { 'Content-Range': `*/${result.length}` })
      res.end()
      return
    }

    if (req.method === 'GET') {
      let result = applyFilters(rows, url.searchParams)
      result = applyOrder(result, url.searchParams.get('order'))
      // Ordre 1580: som PostgREST ved Prefer: count=exact (kostplanens historikbaerer tæller).
      if (/count=exact/.test(req.headers.prefer ?? '')) res.setHeader('Content-Range', `*/${result.length}`)
      const offset = url.searchParams.get('offset')
      if (offset) result = result.slice(Number(offset))
      const limit = url.searchParams.get('limit')
      if (limit) result = result.slice(0, Number(limit))
      if (maxRows) result = result.slice(0, maxRows)
      const projected = result.map(r => project(table, r, selectStr))
      if (wantsSingleObject(req)) {
        return sendJson(res, 200, projected[0] ?? null)
      }
      return sendJson(res, 200, projected)
    }

    if (req.method === 'POST') {
      const body = await readJson(req)
      const incoming = Array.isArray(body) ? body : [body]
      const onConflict = url.searchParams.get('on_conflict')
      const prefer = req.headers['prefer'] || ''
      const ignoreDuplicates = prefer.includes('resolution=ignore-duplicates')
      // ORDRE 397: som Postgres: primærnøglen er unik. Et INSERT med et id der
      // allerede findes, afvises helt (409/23505) — ellers ville mocken skjule
      // netop de dubletter, klientens idempotens skal forhindre.
      if (!onConflict && incoming.some(item => item?.id != null && rows.some(r => r.id === item.id))) {
        return sendJson(res, 409, { code: '23505', message: `duplicate key value violates unique constraint "${table}_pkey"`, details: null, hint: null })
      }
      for (const item of incoming) for (const [col, value] of Object.entries(INSERT_DEFAULTS[table] || {})) if (item && item[col] == null) item[col] = value
      const key = UNIQUE_KEYS[table]
      if (key && !onConflict && incoming.some((item, i) => [...rows, ...incoming.slice(0, i)].some(r => key.cols.every(c => r[c] === item?.[c])))) {
        return sendJson(res, 409, { code: '23505', message: `duplicate key value violates unique constraint "${key.name}"`, details: null, hint: null })
      }
      const created = []
      for (const item of incoming) {
        if (table === 'nutrition_targets_v1' && sameTarget(rows, item)) continue
        if (ownUser) item.user_id = ownUser
        if (onConflict) {
          // 1938: en sammensat nøgle (fx athlete_id,version_id) matches på alle kolonner, som i Postgres.
          const existing = rows.find(r => onConflict.split(',').every(c => r[c] === item[c]))
          if (existing) {
            if (ignoreDuplicates) { created.push(existing); continue }
            if (table === 'video_analyses' && videoRegel && !videoRegelOk({ ...existing, ...item }, videoRegel)) return videoRegelFejl(res, sendJson)
            Object.assign(existing, item)
            created.push(existing)
            continue
          }
        }
        const row = { id: randomUUID(), created_at: clockNow(), ...item }
        // 2059: user_id er null i Postgres, til atleten opretter sig med invitationens mail.
        if (table === 'athletes' && row.user_id === undefined) row.user_id = null
        for (const col of TIMESTAMP_DEFAULTS[table] || []) {
          if (row[col] == null) row[col] = clockNow()
        }
        // 2512: kostplanens triggere (udkast 20261104211000): plan-status default 'forslag'; en godkendelse faar plan, atlet og tid fra versionen og goer planen 'godkendt'.
        if (table === 'kostplan_v1_plans' && row.status == null) row.status = 'forslag'
        if (table === 'kostplan_v1_approvals') {
          const v = (db.kostplan_v1_versions || []).find(x => x.id === row.version_id), pl = v && (db.kostplan_v1_plans || []).find(x => x.id === v.plan_id)
          if (pl) { row.plan_id = pl.id; row.athlete_id = pl.athlete_id; row.approved_at = row.approved_at ?? clockNow(); row.approval_kind = row.approval_kind ?? 'coach'; pl.status = 'godkendt' }
        }
        if (table === 'video_analyses' && videoRegel && !videoRegelOk(row, videoRegel)) return videoRegelFejl(res, sendJson)
        rows.push(row)
        created.push(row)
      }
      if (!wantsRepresentation(req)) { res.writeHead(201); res.end(); return }
      const projected = created.map(r => project(table, r, selectStr))
      return sendJson(res, 201, wantsSingleObject(req) ? (projected[0] ?? null) : projected)
    }

    if (req.method === 'PATCH') {
      const body = await readJson(req) || {}
      const matched = applyFilters(rows, url.searchParams)
      if (table === 'video_analyses' && videoRegel && matched.some(row => !videoRegelOk({ ...row, ...body }, videoRegel))) return videoRegelFejl(res, sendJson)
      for (const row of matched) Object.assign(row, body)
      if (!wantsRepresentation(req)) { res.writeHead(204); res.end(); return }
      const projected = matched.map(r => project(table, r, selectStr))
      return sendJson(res, 200, wantsSingleObject(req) ? (projected[0] ?? null) : projected)
    }

    if (req.method === 'DELETE') {
      // ORDRE 3643: RLS-afvisning slettes ingenting og giver ingen fejl (POST /__e2e/delete-nul).
      const nulRaekker = deleteNul.value
      const matched = nulRaekker ? [] : applyFilters(rows, url.searchParams)
      const matchedIds = new Set(matched.map(r => r.id))
      db[table] = rows.filter(r => !matchedIds.has(r.id))
      // Content-Range altid sat (ordre 209 · commit 3): postgrest-js læser
      // den for `count` ved `.delete({count:'exact'})` (fjernRettelse i
      // rettelser.js), uafhængigt af return=representation. Harmløst for
      // alle andre kald, som ikke beder om count.
      if (!wantsRepresentation(req)) {
        res.writeHead(204, { 'Content-Range': `*/${matched.length}` })
        res.end()
        return
      }
      const projected = matched.map(r => project(table, r, selectStr))
      res.setHeader('Content-Range', `*/${matched.length}`)
      return sendJson(res, 200, wantsSingleObject(req) ? (projected[0] ?? null) : projected)
    }

    sendJson(res, 405, { error: 'method-not-allowed' })
  }

  // Kendte RPC'er brugt af athlete-/coach-flowet. Alt andet får et neutralt,
  // tomt svar i stedet for en fejl — appens skærme skal ikke vælte på en RPC
  // der ligger uden for denne mocks bevidst afgrænsede omfang (se docs/E2E.md).
  const rpcHandlers = {
    get_my_shared_video_analyses_v3: (args, ctx) => {
      const athlete = db.athletes?.find(a => a.user_id === ctx.userId)
      if (!athlete) return []
      const limit = Number(args?.p_limit ?? 6)
      const offset = Number(args?.p_offset ?? 0)
      const shared = (db.video_analyses || [])
        .filter(v => v.athlete_id === athlete.id && v.status === 'shared')
        .sort((a, b) => String(b.analyzed_at || '').localeCompare(String(a.analyzed_at || '')))
      return shared.slice(offset, offset + limit)
    },
    // ORDRE 2820: atletens egen delte video med analyse (migrationen 20261202210000_video_atlet_afspilning_2820.sql).
    get_my_video_playback_v1: (args, ctx) => {
      const athlete = db.athletes?.find(a => a.user_id === ctx.userId)
      if (!athlete) return []
      return (db.video_analyses || []).filter(v => v.id === args?.p_analysis_id && v.athlete_id === athlete.id && v.status === 'shared')
        .slice(0, 1).map(v => ({ id: v.id, lift: v.lift, variation: v.variation, load_kg: v.load_kg, rpe: v.rpe, reps_count: v.reps_count,
          rep_details: v.rep_details ?? null, metrics: v.metrics ?? null, findings: v.findings ?? null, bar_path: v.bar_path ?? null,
          athlete_feedback: v.athlete_feedback ?? null, analyzed_at: v.analyzed_at, video_path: v.video_path ?? null }))
    },
    // U9: atletens egen afsendte video i tråden, samme felter som produktionens funktion
    // (supabase/migrations/20260815123142_videocoach_athlete_draft_idempotency.sql).
    get_my_video_analysis_submission_identity_v3: (args, ctx) => {
      const athlete = db.athletes?.find(a => a.user_id === ctx.userId)
      if (!athlete) return []
      return (db.video_analyses || []).filter(v => v.client_analysis_id === args?.p_client_analysis_id
        && v.athlete_id === athlete.id && v.source_mode === 'athlete_submission').slice(0, 1)
        .map(v => ({ id: v.id, client_analysis_id: v.client_analysis_id, athlete_id: v.athlete_id, status: v.status, created_at: v.created_at }))
    },
    entropi_training_signals_v1: () => [],
    // ORDRE 301: spejler supabase/sql/resolve-automation-alert-v1.sql (true
    // hvis raekken blev markeret nu, false hvis den ikke findes/var loest).
    resolve_automation_alert_v1: (args) => {
      const row = (db.automation_alerts || []).find(r => r.id === args?.alert_id && r.resolved_at == null)
      if (!row) return false
      row.resolved_at = new Date().toISOString()
      return true
    },
    // ORDRE 4027: som produktionens claim_athlete_profile_v3. En athletes-raekke med brugerens mail og user_id null
    // kobles og id'et returneres; ellers raiser funktionen P0001 (src/athlete/laesninger.js claimUdenKobling).
    claim_athlete_profile_v3: (args, ctx) => {
      const email = String(usersById.get(ctx.userId)?.email || '').toLowerCase()
      const raekke = email && db.athletes?.find(a => a.user_id == null && String(a.email || '').toLowerCase() === email)
      if (!raekke) throw Object.assign(new Error('rpc'), { rpcError: { code: 'P0001', message: 'No unclaimed athlete profile matches this login' } })
      raekke.user_id = ctx.userId
      return raekke.id
    },
    complete_athlete_onboarding_v1: (args, ctx) => {
      const athlete = db.athletes?.find(a => a.user_id === ctx.userId)
      if (athlete) athlete.onboarding_completed_at = new Date().toISOString()
      return null
    },
    // ORDRE 4191: husstandens funktioner (supabase/migrations/20261213130000_kost_husstand.sql, 20261213170000_kost_husstand_familie.sql
    // og 20261214120000_kost_husstand_praeferencer_4191.sql) spillet mod mockens egne tabeller, så en familie kan gå hele vejen
    // fra invitation til første uge i e2e. Ingen RLS her: skærmene læser tabellerne som ellers.
    ...husstandRpc(db, ensure, usersById),
  }

  async function handleRpc(req, res, url) {
    const name = decodeURIComponent(url.pathname.replace('/rest/v1/rpc/', ''))
    const args = await readJson(req) || {}
    const jwt = (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '')
    const ctx = { userId: tokensToUser.get(jwt) }
    const handler = rpcHandlers[name]
    let data
    try { data = handler ? handler(args, ctx) : [] } catch (err) {
      if (err?.rpcError) return sendJson(res, 400, err.rpcError)
      throw err
    }
    // .single() beder om ét objekt; som PostgREST giver nul eller flere rækker 406.
    if ((req.headers['accept'] || '') === 'application/vnd.pgrst.object+json' && Array.isArray(data)) {
      return data.length === 1 ? sendJson(res, 200, data[0]) : sendJson(res, 406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned' })
    }
    return sendJson(res, 200, data)
  }

  // Minimal multipart/form-data-parser: storage-js sender en Blob-fil som ét
  // FormData-felt med tomt feltnavn (`body.append('', fileBody)`, se
  // node_modules/@supabase/storage-js's StorageFileApi.uploadOrUpdate) — kun
  // det denne mock reelt modtager skal kunne parses, ikke enhver multipart-form.
  function parseMultipart(buffer, contentType) {
    const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '')
    const boundary = m && (m[1] || m[2])
    if (!boundary) return []
    const marker = Buffer.from(`--${boundary}`)
    const parts = []
    let start = buffer.indexOf(marker)
    while (start !== -1) {
      const next = buffer.indexOf(marker, start + marker.length)
      if (next === -1) break
      parts.push(buffer.slice(start + marker.length, next))
      start = next
    }
    return parts.map(part => {
      if (part.slice(0, 2).toString('latin1') === '\r\n') part = part.slice(2)
      const headerEnd = part.indexOf('\r\n\r\n')
      if (headerEnd === -1) return null
      const headerStr = part.slice(0, headerEnd).toString('utf8')
      let body = part.slice(headerEnd + 4)
      if (body.slice(-2).toString('latin1') === '\r\n') body = body.slice(0, -2)
      const filenameMatch = /filename="([^"]*)"/i.exec(headerStr)
      const ctMatch = /Content-Type:\s*([^\r\n]+)/i.exec(headerStr)
      return { filename: filenameMatch?.[1], contentType: ctMatch?.[1] || 'application/octet-stream', body }
    }).filter(Boolean)
  }

  async function handleStorage(req, res, url) {
    // /storage/v1/object/sign/<bucket>/<path> — createSignedUrl(): udsteder
    // et token og lader klienten selv bygge den fulde URL (this.url + data.signedURL).
    const signMatch = url.pathname.match(/^\/storage\/v1\/object\/sign\/(.+)$/)
    if (req.method === 'POST' && signMatch) {
      await readJson(req)
      const key = decodeURIComponent(signMatch[1])
      if (!storageObjects.has(key)) return sendJson(res, 400, { error: 'not_found', message: `Objekt findes ikke: ${key}` })
      const token = randomUUID()
      signTokens.set(token, key)
      return sendJson(res, 200, { signedURL: `/object/sign/${key}?token=${token}` })
    }
    // GET af selve videoen via den signerede URL (samme sti som ovenfor, uden
    // POST-prefixet /storage/v1 — signedURL er relativ til storage-roden).
    const getSignedMatch = url.pathname.match(/^\/storage\/v1\/object\/sign\/(.+)$/)
    if (req.method === 'GET' && getSignedMatch && url.searchParams.get('token')) {
      const token = url.searchParams.get('token')
      const key = signTokens.get(token)
      const obj = key && storageObjects.get(key)
      if (!obj) return sendJson(res, 404, { error: 'not_found' })
      const range = req.headers.range
      if (range) {
        const m = /bytes=(\d*)-(\d*)/.exec(range)
        const start = m[1] ? Number(m[1]) : 0
        const end = m[2] ? Number(m[2]) : obj.buffer.length - 1
        res.writeHead(206, {
          'Content-Type': obj.contentType, 'Content-Length': end - start + 1,
          'Content-Range': `bytes ${start}-${end}/${obj.buffer.length}`, 'Accept-Ranges': 'bytes',
        })
        res.end(obj.buffer.slice(start, end + 1))
        return
      }
      res.writeHead(200, { 'Content-Type': obj.contentType, 'Content-Length': obj.buffer.length, 'Accept-Ranges': 'bytes' })
      res.end(obj.buffer)
      return
    }
    // POST/PUT /storage/v1/object/<bucket>/<path> — selve uploaden.
    const objectMatch = url.pathname.match(/^\/storage\/v1\/object\/(.+)$/)
    if ((req.method === 'POST' || req.method === 'PUT') && objectMatch) {
      const key = decodeURIComponent(objectMatch[1])
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const raw = Buffer.concat(chunks)
      const upsert = req.headers['x-upsert'] === 'true'
      if (storageObjects.has(key) && !upsert) {
        return sendJson(res, 400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' })
      }
      const parts = parseMultipart(raw, req.headers['content-type'])
      const filePart = parts.find(p => p.filename) || parts[parts.length - 1]
      const buffer = filePart ? filePart.body : raw
      const contentType = filePart?.contentType || req.headers['content-type'] || 'application/octet-stream'
      storageObjects.set(key, { buffer, contentType })
      return sendJson(res, 200, { id: randomUUID(), path: key, fullPath: `${key}` })
    }
    sendJson(res, 404, { error: 'not-found' })
  }

  const functionStubs = new Map()

  const server = createServer(async (req, res) => {
    withCors(res)
    if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
    const url = new URL(req.url, 'http://localhost')
    try {
      if (url.pathname === '/__e2e/table') {
        const t = url.searchParams.get('name')
        return sendJson(res, 200, ensure(t))
      }
      if (url.pathname === '/__e2e/storage-keys') {
        return sendJson(res, 200, [...storageObjects.keys()])
      }
      if (url.pathname === '/__e2e/fault' && req.method === 'POST') {
        const body = await readJson(req) || {}
        faultQueue.push({
          pathPrefix: body.pathPrefix, method: body.method || 'POST',
          mode: body.mode || '500', remaining: Number(body.times ?? 1),
        })
        return sendJson(res, 200, { ok: true })
      }
      if (url.pathname === '/__e2e/delete-nul' && req.method === 'POST') {
        const body = await readJson(req) || {}
        deleteNul.value = body.on !== false
        return sendJson(res, 200, { ok: true })
      }
      if (url.pathname === '/__e2e/fault' && req.method === 'DELETE') {
        faultQueue.length = 0
        return sendJson(res, 200, { ok: true })
      }
      // Anvendes på ALT (auth/rest/rpc/storage) — en fejlinjektion skal kunne
      // ramme ethvert kald, ikke kun REST-tabeller (ordre 155 · commit 3).
      const fault = takeFault(req.method, url.pathname)
      if (fault) {
        if (fault.mode === 'timeout') { req.socket.destroy(); return }
        // ORDRE 301: PostgREST's svar naar en RPC ikke er koert i databasen
        // endnu (SQL-filen ligger kun under supabase/sql/).
        if (fault.mode === 'missing-function') {
          return sendJson(res, 404, { code: 'PGRST202', message: `Could not find the function public.${url.pathname.split('/').pop()} in the schema cache`, details: null, hint: null })
        }
        return sendJson(res, 500, { message: 'Synthetic e2e-fejl (injiceret)', code: 'E2E_FAULT' })
      }
      if (url.pathname.startsWith('/auth/v1/')) return await handleAuth(req, res, url)
      if (url.pathname.startsWith('/rest/v1/rpc/')) return await handleRpc(req, res, url)
      if (url.pathname.startsWith('/rest/v1/')) return await handleRest(req, res, url)
      if (url.pathname.startsWith('/storage/v1/object')) return await handleStorage(req, res, url)
      // U8 (ordre 78): edge-funktionen u8-push. Kun med E2E_U8_PUBLIC_KEY (en syntetisk nøgle, som
      // spec'en laver); ellers 404 som en funktion, der ikke er deployet.
      if (url.pathname === '/functions/v1/u8-push' && req.method === 'POST' && process.env.E2E_U8_PUBLIC_KEY) {
        const body = await readJson(req) || {}
        if (body.action === 'public-key') return sendJson(res, 200, { publicKey: process.env.E2E_U8_PUBLIC_KEY })
        return sendJson(res, 401, { error: 'Ikke tilladt' })
      }
      // Ordre 2681: edge-funktioner, som en prove stubber med mock.stubFunction(navn, async body => json).
      const fnNavn = url.pathname.startsWith('/functions/v1/') ? url.pathname.slice('/functions/v1/'.length) : null
      if (fnNavn && req.method === 'POST' && functionStubs.has(fnNavn)) {
        return sendJson(res, 200, await functionStubs.get(fnNavn)(await readJson(req) || {}))
      }
      // Ordre 4197: draft-next-week som edge-funktionen (preview, godkend, gem) mod mockens tabeller.
      if (fnNavn === 'draft-next-week' && req.method === 'POST') {
        const [status, svar] = draftNextWeekMock(db, {
          body: await readJson(req) || {},
          userId: tokensToUser.get((req.headers['authorization'] || '').replace(/^Bearer\s+/i, '')),
          now: new Date(Date.now() + clockOffsetMs),
        })
        return sendJson(res, status, svar)
      }
      sendJson(res, 404, { error: 'not-found', path: url.pathname })
    } catch (err) {
      sendJson(res, 500, { error: String(err?.message || err) })
    }
  })

  return {
    server,
    // 3662: serverens tid kan følge sidens falske ur (Playwright page.clock). Specen sender sidens nu og
    // mocken husker forskellen til det rigtige ur; uden kald er mocken uændret.
    setClock(pageNowIso) { clockOffsetMs = Date.parse(pageNowIso) - Date.now() },
    listen(port) {
      return new Promise(resolve => server.listen(port, '127.0.0.1', resolve))
    },
    close() {
      return new Promise(resolve => server.close(resolve))
    },
    // Introspektion til assertions i specs — læser direkte i mockens
    // in-memory-tabeller, som ordren beder om ("Assertions mod mockens
    // tabeller"), i stedet for at gætte ud fra DOM-tekst.
    table(name) { return ensure(name) },
    authCalls,
    // 2749: syntetisk recovery-token til /#type=recovery&access_token=...
    issueToken(email) { const u = usersByEmail.get(String(email).toLowerCase()); return issueSession(u).access_token },
    stubFunction(navn, handler) { functionStubs.set(navn, handler) },
  }
}
