// u8-push: påmindelser og coachsvar som push (U8, ordre 78). UDKAST, ikke deployet.
// Logikken ligger i handler.mjs, så den kan prøves i Node. Til Supabase-editoren bruges den samlede
// fil u8-push.bundle.js (bygges med: node scripts/u8-push-bundle.mjs), som indeholder alt.
// Deploy: navn u8-push, verify_jwt false; send kræver headeren x-u8-cron. Ordre 4219: ingen hemmeligheder skal
// sættes; nøglerne laves ved første public-key-kald og ligger i Vault (migrationen 20261215130000).
import { createHandler } from './handler.mjs'

Deno.serve(createHandler({ env: (name: string) => Deno.env.get(name) }))
