// Ordre 4382: "Generér næste uge" i coachens Kost & mål, når den viste uge er sendt, og intet ligger fra næste mandag.
// Ren logik, så valget af uge kan prøves i node. Ugen laves med den eksisterende regnemodel (lavFoersteUge) som udkast;
// den sendte uge røres ikke, og "Start fra sidste uge" står stadig som andet valg.
import { naesteMandag } from '../naesteMandag.mjs'
import { plusDage } from './claudeWeekModel.mjs'
import { day } from './model.mjs'

export const NAESTE_UGE = 'Næste uge ud fra kostønskerne'

// Mandagen efter i dag og ugens sidste dag, eller null. Kun når den viste uge er sendt og slutter før næste mandag;
// et udkast eller en sendt uge fra næste mandag vises i forvejen af weekModel.
export function naesteUgeValg(week, today) {
  if (!day(today) || week?.state !== 'ready' || week.status !== 'sendt' || !day(week.end)) return null
  const start = naesteMandag(today)
  if (week.end >= start) return null
  return { start, end: plusDage(start, 6) }
}
