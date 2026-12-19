// Ordre 4486: egen fil, så kun coachens ugevisning (som allerede har maaltidsRegler) henter den.
import { aftenRegel, AFTEN_ANDEL_MIN, FOER_KL16_MAX } from '../maaltidsRegler.mjs'

// 4486: aftenreglen (4417/4431) målt på de dage, "Send uge" sender, med dagens egne gemte fødevarer. Kun læsning; ugen
// ændres aldrig. tekst er linjen over knappen, brud de dage, der bryder reglen. Ingen dag at måle: null.
export function aftenLinje(week) {
  if (week?.state !== 'ready' || week.status === 'sendt') return null
  const maalt = week.days.filter(d => d.state !== 'sendt' && d.mealCount > 0).map(d => {
    const kcal = d.meals.map((meal, mi) => meal.portions.reduce((sum, p, pi) => {
      const k = d.foods?.[mi]?.[pi]?.nutrientsPer100g?.energyKcal
      return sum + (Number.isFinite(k) ? k * p.grams / 100 : NaN)
    }, 0))
    return kcal.every(Number.isFinite) ? { d, ...aftenRegel(d.meals.map((meal, i) => ({ name: meal.name, kcal: kcal[i] }))) } : null
  }).filter(x => x && x.efter !== null)
  if (!maalt.length) return null
  const pct = x => Math.floor(x * 100)
  const flest = Math.max(...maalt.map(x => x.foer))
  return { tekst: `Aften: mindst ${pct(Math.min(...maalt.map(x => x.efter)))} % efter kl. 16, højst ${flest} ${flest === 1 ? 'måltid' : 'måltider'} før kl. 16`,
    brud: maalt.filter(x => !x.ok).map(({ d, efter, foer }) => ({ date: d.date, tekst: `${d.label}: ${[
      foer > FOER_KL16_MAX && `${foer} måltider før kl. 16`, efter < AFTEN_ANDEL_MIN && `${pct(efter)} % efter kl. 16`].filter(Boolean).join(', ')}` })) }
}
