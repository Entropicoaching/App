import { calendarDay } from '../../../calendarDate.js'
import { laesSkjulTraening } from '../../conversation/kostKlientLaesning.mjs'
import { weekEnd } from './approvedShoppingModel.mjs'

// Ordre 2145 (Marc 24. nov.: "1 ja til alle tre"): dagen efter den sendte kostuges sidste dag, og indtil en ny uge er sendt,
// ser kostklienten "Ny kostuge er på vej fra Marc" i stedet for en tom Kost. Kost forsvinder ikke i hullet: kostPakke gælder
// 42 dage fra en godkendt plans start (laesKostPakke), så atleten er stadig kostklient.
export const NY_KOSTUGE_TEKST = 'Ny kostuge er på vej fra Marc'

// Kun ren læsning med de eksisterende former (kostplan_v1_plans som i laesKostPakke). Hullet er der, når ingen godkendt plan
// starter i dag eller senere, og den sidst sendte plan er en hel uge (7 dagsplaner i træk) der er slut. 3819: en enkelt plan
// (fx manuel aktivering fra i går) er ingen uge og gælder videre (approvedShoppingModel weekEnd), så den giver ikke banneret.
// Læsefejl, ukendt klient eller manglende tabel giver aldrig teksten (false).
// 4354: kraevSendtUge kræver, at en hel sendt uge findes og sluttede for højst NY_KOSTUGE_DAGE dage siden; uden nogen sendt plan
// er der intet hul (atlet med træning uden kost).
const NY_KOSTUGE_DAGE = 14
// 4357: selve reglen uden læsning, så coachens forside bruger samme dom. godkendte er valid_from for godkendte planer.
export function kostugeHul(godkendte, today, { kraevSendtUge = false } = {}) {
  if (!Array.isArray(godkendte) || godkendte.some(d => d >= today)) return false
  if (godkendte.length === 0) return !kraevSendtUge
  const slut = weekEnd(godkendte)
  if (slut === null) return false
  // 4354 (KONTROL): en gammel prøveuge giver ikke beskeden for evigt; ugen skal være slut for højst 14 dage siden.
  return !kraevSendtUge || Date.parse(today + 'T00:00:00Z') - Date.parse(slut + 'T00:00:00Z') <= NY_KOSTUGE_DAGE * 86400000
}
// 4370: coachen skal nå at sende næste uge, før atleten står uden. Fra torsdag til søndag mangler kostugen også hos coachen,
// når der ellers er hul næste mandag (samme dom som kostugeHul, bare taget på næste mandag). Atletens besked er uændret.
const KOST_VARSEL_DAGE = [4, 5, 6, 0]
export const naesteMandag = today => {
  const t = Date.parse(today + 'T00:00:00Z'), dow = new Date(t).getUTCDay()
  return new Date(t + ((8 - dow) % 7 || 7) * 86400000).toISOString().slice(0, 10)
}
export function kostugeManglerCoach(godkendte, today) {
  if (kostugeHul(godkendte, today, { kraevSendtUge: true })) return true
  if (!Array.isArray(godkendte) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today))) return false
  if (!KOST_VARSEL_DAGE.includes(new Date(Date.parse(today + 'T00:00:00Z')).getUTCDay())) return false
  return kostugeHul(godkendte, naesteMandag(today), { kraevSendtUge: true })
}
export async function laesNyKostuge(client, athleteId, today, { kraevSendtUge = false } = {}) {
  if (typeof athleteId !== 'string' || !athleteId || calendarDay(today) !== today) return false
  if (!client || typeof client.from !== 'function') return false
  try {
    const kommende = await client.from('kostplan_v1_plans').select('id')
      .eq('athlete_id', athleteId).eq('status', 'godkendt').gte('valid_from', today).limit(1)
    if (kommende.error || !Array.isArray(kommende.data)) return false
    if (kommende.data.length > 0) return false
    // 4338: en rettet dag (Ret denne dag, Aktivér) er en ny plan med samme startdag. Med kun 7 rækker gav dubletten 6 forskellige
    // dage, ugen blev ikke genkendt, og banneret udeblev efter ugens slut. weekEnd fjerner selv dubletter (som indkøb i 4329).
    const sendt = await client.from('kostplan_v1_plans').select('valid_from')
      .eq('athlete_id', athleteId).eq('status', 'godkendt').lte('valid_from', today).order('valid_from', { ascending: false }).limit(31)
    if (sendt.error || !Array.isArray(sendt.data)) return false
    return kostugeHul(sendt.data.map(p => p.valid_from), today, { kraevSendtUge })
  } catch {
    return false
  }
}

// Hjem og Kost: uden klient hentes appens egen (som Hjems øvrige læsere). Ethvert svar er sikkert: fejl giver false.
export async function laesNyKostugeSikkert({ athleteId, today, client } = {}) {
  try {
    return await laesNyKostuge(client ?? (await import('../../../supabase.js')).supabase, athleteId, today)
  } catch {
    return false
  }
}

// Atleten er kostklient uden træning (laesSkjulTraening) og har hul efter sidste sendte dag. Kost bruger den; Hjem kender
// allerede kostklienten og bruger laesNyKostugeSikkert.
// 4354: mandag efter en sendt uge uden ny uge kørte søndagens plan videre i Kost uden besked for atleter med træning. De får nu
// samme besked, men kun når en hel sendt uge er slut (kraevSendtUge), så en atlet uden kost aldrig ser den.
export async function laesKostHul({ athlete, today, client } = {}) {
  try {
    const database = client ?? (await import('../../../supabase.js')).supabase
    if (!(await laesSkjulTraening(database, athlete))) {
      // Kun atleter med kostpakke (godkendt plan inden for 42 dage, laesKostPakke); andre læser intet ekstra (3983's læsetal).
      const id = athlete?.id
      return { kostKlient: false, nyUge: athlete?.kostPakke === true && typeof id === 'string' && id
        ? await laesNyKostuge(database, id, today, { kraevSendtUge: true }) : false }
    }
    return { kostKlient: true, nyUge: await laesNyKostuge(database, athlete.id, today) }
  } catch {
    return { kostKlient: false, nyUge: false }
  }
}
