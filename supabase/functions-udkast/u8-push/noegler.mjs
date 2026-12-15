// Ordre 4219: u8-push laver og henter selv sine nøgler, så ingen skal sætte hemmeligheder i hånden.
// Miljøet vinder: findes VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY og U8_CRON_SECRET, bruges de, og Vault røres ikke.
// Ellers hentes de fra Supabase Vault via RPC'en u8_push_noegler (kun service_role). Mangler de også der, laves
// et VAPID-nøglepar og en cron-hemmelighed her med WebCrypto og gemmes i Vault. Står der allerede noget i Vault
// (en anden kørsel nåede først), bruges det, der står der. Ingen nøgle logges, returneres eller skrives i filer;
// kun den offentlige nøgle forlader funktionen.
import { validPublicKey } from '../../../src/entropi2/u8/pushModel.mjs'
import { b64urlEncode } from './webPush.mjs'

export const STANDARD_SUBJECT = 'https://app.entropicoaching.dk'
const PRIVAT = /^[A-Za-z0-9_-]{43}$/
const HEMMELIG = /^[A-Za-z0-9_-]{43,}$/

// Samme form som scripts/u8-vapid-noegler.mjs: offentlig = 04 || x || y (65 bytes), privat = d (32 bytes).
export async function lavNoegler({ crypto = globalThis.crypto, url }) {
  const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const jwk = await crypto.subtle.exportKey('jwk', par.privateKey)
  const del = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4)), c => c.charCodeAt(0))
  const offentlig = new Uint8Array(65)
  offentlig[0] = 4
  offentlig.set(del(jwk.x), 1)
  offentlig.set(del(jwk.y), 33)
  return { publicKey: b64urlEncode(offentlig), privateKey: jwk.d, cronSecret: b64urlEncode(crypto.getRandomValues(new Uint8Array(32))), url }
}

export function gyldige(n) {
  return !!n && validPublicKey(n.publicKey) && typeof n.privateKey === 'string' && PRIVAT.test(n.privateKey)
    && typeof n.cronSecret === 'string' && HEMMELIG.test(n.cronSecret)
}

function fraMiljoe(env) {
  const n = { publicKey: env('VAPID_PUBLIC_KEY'), privateKey: env('VAPID_PRIVATE_KEY'), cronSecret: env('U8_CRON_SECRET') }
  return validPublicKey(n.publicKey) && typeof n.privateKey === 'string' && n.privateKey.length > 0
    && typeof n.cronSecret === 'string' && n.cronSecret.length > 0 ? n : null
}

// Svarer en funktion ({ opret }) => nøgler eller null. Et fund huskes, så kun første kald pr. instans går til databasen.
// opret: false læser kun (cron-kaldet); opret: true laver nøglerne, hvis Vault er tom (appens første kald).
export function noeglerKilde({ env, fetch: http = fetch, crypto = globalThis.crypto }) {
  let husket = null
  const subject = () => {
    const s = env('VAPID_SUBJECT')
    return typeof s === 'string' && /^(mailto:|https:\/\/)/.test(s) ? s : STANDARD_SUBJECT
  }
  async function rpc(base, key, nye) {
    const svar = await http(`${base}/rest/v1/rpc/u8_push_noegler`, { method: 'POST', body: JSON.stringify({ p_nye: nye }),
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' } })
    if (!svar.ok) return null
    const n = JSON.parse(await svar.text() || 'null')
    return gyldige(n) ? { publicKey: n.publicKey, privateKey: n.privateKey, cronSecret: n.cronSecret } : null
  }
  return async ({ opret = false } = {}) => {
    if (husket) return husket
    const miljoe = fraMiljoe(env)
    if (miljoe) return (husket = { ...miljoe, subject: subject() })
    const base = env('SUPABASE_URL'), key = env('SUPABASE_SERVICE_ROLE_KEY')
    if (typeof base !== 'string' || !/^https:\/\//.test(base) || typeof key !== 'string' || !key) return null
    try {
      let n = await rpc(base, key, null)
      if (!n && opret) n = await rpc(base, key, await lavNoegler({ crypto, url: `${base.replace(/\/+$/, '')}/functions/v1/u8-push` }))
      return n ? (husket = { ...n, subject: subject() }) : null
    } catch { return null }
  }
}
