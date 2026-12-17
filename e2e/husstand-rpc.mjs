// ORDRE 4191: husstandens databasefunktioner spillet mod mockens egne tabeller, så en familie kan gå hele vejen i e2e
// (invitation, kode, børn, præferencer, fælles aftensmad, kryds, budget og coachens overblik). Samme navne og
// parametre som supabase/migrations/20261213130000_kost_husstand.sql, 20261213170000_kost_husstand_familie.sql og
// 20261214120000_kost_husstand_praeferencer_4191.sql. Ingen RLS: mocken viser alle rækker, som i de øvrige tabeller.
import { randomUUID } from 'node:crypto'

const fejl = (code, message) => Object.assign(new Error('rpc'), { rpcError: { code, message, details: null, hint: null } })
const KODE_TEGN = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function husstandRpc(db, ensure, usersById) {
  const tab = navn => ensure(navn)
  const minAtlet = ctx => db.athletes?.find(a => a.user_id === ctx.userId) ?? null
  const minHusstand = atletId => tab('kost_husstand_medlem_v1').find(m => m.athlete_id === atletId && m.status === 'accepteret')?.husstand_id ?? null
  const kraev = ctx => {
    const mig = minAtlet(ctx)
    if (!mig) throw fejl('42501', 'Kun en atlet kan skrive i husstanden.')
    const hus = minHusstand(mig.id)
    if (!hus) throw fejl('42501', 'Du er ikke med i et fællesskab.')
    return { mig, hus }
  }
  const navnPaa = a => String(a?.name ?? '').trim() || 'Medlem'
  const nyKode = () => {
    let kode = ''
    do { kode = Array.from({ length: 8 }, () => KODE_TEGN[Math.floor(Math.random() * KODE_TEGN.length)]).join('') }
    while (tab('kost_husstand_invitation_v1').some(i => i.kode === kode))
    return kode
  }
  const medlemRow = (hus, a) => ({ husstand_id: hus, athlete_id: a.id, navn: navnPaa(a).slice(0, 80), status: 'accepteret', joined_at: new Date().toISOString(), left_at: null,
    kcal_maal: null, protein_maal: null, allergier: [], ikke_lide: [], kan_lide: [], tid_pr_dag: null, maaltider: null })
  const genindtraed = (hus, a) => {
    const rows = tab('kost_husstand_medlem_v1')
    const n = rows.findIndex(m => m.husstand_id === hus && m.athlete_id === a.id)
    if (n >= 0) Object.assign(rows[n], { status: 'accepteret', left_at: null, joined_at: new Date().toISOString(), navn: navnPaa(a).slice(0, 80) })
    else rows.push(medlemRow(hus, a))
  }
  return {
    kost_husstand_v1_inviter: (args, ctx) => {
      const mig = minAtlet(ctx)
      if (!mig) throw fejl('42501', 'Kun en atlet kan invitere.')
      let hus = minHusstand(mig.id)
      if (!hus) {
        hus = randomUUID()
        tab('kost_husstand_v1').push({ id: hus, oprettet_af: mig.id, created_at: new Date().toISOString(), budget_kr: null })
        genindtraed(hus, mig)
      }
      if (tab('kost_husstand_medlem_v1').filter(m => m.husstand_id === hus && m.status === 'accepteret').length >= 8) throw fejl('P0001', 'Husstanden har allerede 8 medlemmer.')
      const mail = String(args?.p_email ?? '').trim().toLowerCase() || null
      const inv = { id: randomUUID(), husstand_id: hus, inviteret_af: mig.id, fra_navn: navnPaa(mig).slice(0, 80), email: mail, kode: nyKode(), status: 'aaben',
        created_at: new Date().toISOString(), udloeber: new Date(Date.now() + 14 * 86400000).toISOString(), besvaret_af: null, besvaret_at: null }
      tab('kost_husstand_invitation_v1').push(inv)
      return [{ invitation_id: inv.id, kode: inv.kode }]
    },
    kost_husstand_v1_accepter: (args, ctx) => {
      const mig = minAtlet(ctx)
      if (!mig) throw fejl('42501', 'Kun en atlet kan acceptere.')
      const kode = String(args?.p_kode ?? '').trim().toUpperCase()
      const inv = tab('kost_husstand_invitation_v1').find(i => i.kode === kode && i.status === 'aaben' && Date.parse(i.udloeber) > Date.now())
      if (!inv) throw fejl('P0002', 'Koden findes ikke eller er udløbet.')
      const minMail = String(usersById.get(ctx.userId)?.email ?? '').trim().toLowerCase()
      if (inv.email && inv.email !== minMail) throw fejl('42501', 'Invitationen er sendt til en anden e-mail.')
      if (inv.inviteret_af === mig.id) throw fejl('P0001', 'Du kan ikke acceptere din egen invitation.')
      if (minHusstand(mig.id)) throw fejl('P0001', 'Du er allerede med i et fællesskab. Forlad det først.')
      if (!tab('kost_husstand_medlem_v1').some(m => m.husstand_id === inv.husstand_id && m.status === 'accepteret')) throw fejl('P0002', 'Fællesskabet findes ikke længere.')
      genindtraed(inv.husstand_id, mig)
      Object.assign(inv, { status: 'accepteret', besvaret_af: mig.id, besvaret_at: new Date().toISOString() })
      return inv.husstand_id
    },
    kost_husstand_v1_afvis: (args, ctx) => {
      const mig = minAtlet(ctx)
      if (!mig) throw fejl('42501', 'Kun en atlet kan afvise.')
      const minMail = String(usersById.get(ctx.userId)?.email ?? '').trim().toLowerCase()
      const inv = tab('kost_husstand_invitation_v1').find(i => i.id === args?.p_invitation && i.status === 'aaben' && i.email && i.email === minMail)
      if (!inv) return false
      Object.assign(inv, { status: 'afvist', besvaret_af: mig.id, besvaret_at: new Date().toISOString() })
      return true
    },
    kost_husstand_v1_forlad: (args, ctx) => {
      const mig = minAtlet(ctx)
      const hus = mig ? minHusstand(mig.id) : null
      if (!mig || !hus) return false
      for (const m of tab('kost_husstand_medlem_v1')) if (m.husstand_id === hus && m.athlete_id === mig.id) Object.assign(m, { status: 'forladt', left_at: new Date().toISOString() })
      const tilbage = tab('kost_husstand_medlem_v1').some(m => m.husstand_id === hus && m.status === 'accepteret')
      for (const i of tab('kost_husstand_invitation_v1')) if (i.husstand_id === hus && i.status === 'aaben' && (i.inviteret_af === mig.id || !tilbage)) i.status = 'tilbagekaldt'
      return true
    },
    kost_husstand_v1_dagstal: (args, ctx) => {
      const mig = minAtlet(ctx)
      const hus = mig ? minHusstand(mig.id) : null
      if (!hus) return []
      return tab('kost_husstand_medlem_v1').filter(m => m.husstand_id === hus && m.status === 'accepteret').map(m => {
        const logs = (db.meal_logs ?? []).filter(l => l.athlete_id === m.athlete_id && l.date === args?.p_dato)
        return { athlete_id: m.athlete_id, kcal: Math.round(logs.reduce((s, l) => s + Number(l.kcal ?? 0), 0)), protein: Math.round(logs.reduce((s, l) => s + Number(l.protein ?? 0), 0)) }
      })
    },
    kost_husstand_v1_saet_budget: (args, ctx) => {
      const { hus } = kraev(ctx)
      const row = tab('kost_husstand_v1').find(h => h.id === hus)
      if (!row) return false
      row.budget_kr = args?.p_kr ?? null
      return true
    },
    // 4191: p_kan_lide, p_tid_pr_dag og p_maaltider er nye og valgfri; null lader feltet stå.
    kost_husstand_v1_saet_medlem: (args, ctx) => {
      const { mig, hus } = kraev(ctx)
      const m = tab('kost_husstand_medlem_v1').find(x => x.husstand_id === hus && x.athlete_id === mig.id && x.status === 'accepteret')
      if (!m) return false
      Object.assign(m, { kcal_maal: args?.p_kcal ?? mig.kcal_target ?? null, protein_maal: args?.p_protein ?? mig.protein_target ?? null,
        allergier: args?.p_allergier ?? m.allergier, ikke_lide: args?.p_ikke_lide ?? m.ikke_lide, kan_lide: args?.p_kan_lide ?? m.kan_lide ?? [],
        tid_pr_dag: args?.p_tid_pr_dag ?? m.tid_pr_dag ?? null, maaltider: args?.p_maaltider ?? m.maaltider ?? null })
      return true
    },
    kost_husstand_v1_profil_gem: (args, ctx) => {
      const { mig, hus } = kraev(ctx)
      const navn = String(args?.p_navn ?? '').trim().slice(0, 80)
      if (!navn) throw fejl('P0001', 'Barnet skal have et navn eller kælenavn.')
      const rows = tab('kost_husstand_profil_v1')
      const felter = { navn, alder: args?.p_alder, andel: args?.p_andel ?? null, kcal_maal: args?.p_kcal ?? null, protein_maal: args?.p_protein ?? null,
        allergier: args?.p_allergier ?? [], ikke_lide: args?.p_ikke_lide ?? [], kan_lide: args?.p_kan_lide ?? [], updated_at: new Date().toISOString() }
      if (!args?.p_id) {
        if (rows.filter(p => p.husstand_id === hus).length >= 8) throw fejl('P0001', 'Husstanden har allerede 8 børneprofiler.')
        const id = randomUUID()
        rows.push({ id, husstand_id: hus, oprettet_af: mig.id, created_at: new Date().toISOString(), ...felter })
        return id
      }
      const p = rows.find(x => x.id === args.p_id && x.husstand_id === hus)
      if (!p) throw fejl('P0002', 'Profilen findes ikke i din husstand.')
      Object.assign(p, felter)
      return p.id
    },
    kost_husstand_v1_profil_slet: (args, ctx) => {
      const { hus } = kraev(ctx)
      const rows = tab('kost_husstand_profil_v1')
      const n = rows.findIndex(p => p.id === args?.p_id && p.husstand_id === hus)
      if (n >= 0) rows.splice(n, 1)
      return n >= 0
    },
    kost_husstand_v1_vaelg_maaltid: (args, ctx) => {
      const { mig, hus } = kraev(ctx)
      const slot = args?.p_slot ?? 'aftensmad'
      const rows = tab('kost_husstand_maaltid_v1')
      const n = rows.findIndex(m => m.husstand_id === hus && m.dato === args?.p_dato && m.slot === slot)
      if (n >= 0) rows.splice(n, 1)
      if (!args?.p_opskrift) return null
      const id = randomUUID()
      rows.push({ id, husstand_id: hus, dato: args.p_dato, slot, opskrift_id: args.p_opskrift, valgt_af: mig.id, created_at: new Date().toISOString() })
      return id
    },
    kost_husstand_v1_kryds: (args, ctx) => {
      const { mig, hus } = kraev(ctx)
      const rows = tab('kost_husstand_kryds_v1')
      const row = { husstand_id: hus, uge: args?.p_uge, noegle: args?.p_noegle, kryds: args?.p_kryds === true, pris_kr: args?.p_pris ?? null, af: mig.id, updated_at: new Date().toISOString() }
      const n = rows.findIndex(k => k.husstand_id === hus && k.uge === row.uge && k.noegle === row.noegle)
      if (n >= 0) rows[n] = row; else rows.push(row)
      return true
    },
    // 4191: coachens overblik over egne klienters husstande. Kun klienter med coach_id = den indloggede, kun summer om de andre.
    kost_husstand_v1_coach_oversigt: (args, ctx) => {
      const mine = (db.athletes ?? []).filter(a => a.coach_id === ctx.userId).map(a => a.id)
      const medlemmer = tab('kost_husstand_medlem_v1').filter(m => m.status === 'accepteret')
      return medlemmer.filter(m => mine.includes(m.athlete_id)).map(m => ({
        husstand_id: m.husstand_id, athlete_id: m.athlete_id, navn: m.navn, kcal_maal: m.kcal_maal ?? null, protein_maal: m.protein_maal ?? null,
        allergier: m.allergier ?? [], ikke_lide: m.ikke_lide ?? [], kan_lide: m.kan_lide ?? [], tid_pr_dag: m.tid_pr_dag ?? null, maaltider: m.maaltider ?? null,
        budget_kr: tab('kost_husstand_v1').find(h => h.id === m.husstand_id)?.budget_kr ?? null,
        antal_medlemmer: medlemmer.filter(x => x.husstand_id === m.husstand_id).length,
        antal_boern: tab('kost_husstand_profil_v1').filter(p => p.husstand_id === m.husstand_id).length,
      }))
    },
    // Ordre 4394: coachen kobler og fjerner (supabase/migrations/20261217180000_kost_kobling_coach_4394.sql).
    kost_husstand_v1_coach_kobl: (args, ctx) => {
      const { p_athlete: a, p_med: med } = args ?? {}
      if (!a || !med || a === med) throw fejl('P0001', 'Vælg to forskellige atleter.')
      const atleter = [a, med].map(id => (db.athletes ?? []).find(x => x.id === id && x.coach_id === ctx.userId))
      if (atleter.some(x => !x)) throw fejl('42501', 'Begge skal være dine atleter.')
      const egen = minHusstand(a)
      let hus = minHusstand(med) ?? egen
      if (!hus) { hus = randomUUID(); tab('kost_husstand_v1').push({ id: hus, oprettet_af: med, created_at: new Date().toISOString(), budget_kr: null }) }
      const medlemmer = tab('kost_husstand_medlem_v1')
      const forlad = (h, id) => medlemmer.filter(m => m.husstand_id === h && (!id || m.athlete_id === id) && m.status === 'accepteret')
        .forEach(m => Object.assign(m, { status: 'forladt', left_at: new Date().toISOString() }))
      if (egen && egen !== hus) {
        forlad(egen, a)
        if (medlemmer.filter(m => m.husstand_id === egen && m.status === 'accepteret').length < 2) forlad(egen)
      }
      for (const x of atleter) if (minHusstand(x.id) !== hus) genindtraed(hus, x)
      return hus
    },
    kost_husstand_v1_coach_fjern: (args, ctx) => {
      const a = args?.p_athlete
      if (!(db.athletes ?? []).some(x => x.id === a && x.coach_id === ctx.userId)) throw fejl('42501', 'Kun atletens coach kan fjerne koblingen.')
      const hus = minHusstand(a)
      if (!hus) return false
      const medlemmer = tab('kost_husstand_medlem_v1')
      const forlad = m => Object.assign(m, { status: 'forladt', left_at: new Date().toISOString() })
      medlemmer.filter(m => m.husstand_id === hus && m.athlete_id === a && m.status === 'accepteret').forEach(forlad)
      const tilbage = medlemmer.filter(m => m.husstand_id === hus && m.status === 'accepteret')
      if (tilbage.length < 2) tilbage.forEach(forlad)
      return true
    },
  }
}
