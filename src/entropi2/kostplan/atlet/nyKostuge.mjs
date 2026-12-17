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
// 4354: kraevSendtUge kræver, at en hel sendt uge findes; uden nogen sendt plan er der intet hul (atlet med træning uden kost).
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
    if (sendt.data.length === 0) return !kraevSendtUge
    return weekEnd(sendt.data.map(p => p.valid_from)) !== null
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
      const id = athlete?.id
      return { kostKlient: false, nyUge: typeof id === 'string' && id ? await laesNyKostuge(database, id, today, { kraevSendtUge: true }) : false }
    }
    return { kostKlient: true, nyUge: await laesNyKostuge(database, athlete.id, today) }
  } catch {
    return { kostKlient: false, nyUge: false }
  }
}
