// 4393: weekEnd i egen lille fil, så Hjem (nyKostuge) ikke trækker indkøbsmodellen og kostdata med ved start.
// En sendt uge er 7 dagsplaner i træk; dagene efter den sidste er efter ugens slut. En enkelt plan (fx manuel aktivering)
// er ingen uge og gælder videre til den næste kommer. Ukendt eller ufuldstændig række fjerner intet.
const ISO_DAG = /^\d{4}-\d{2}-\d{2}$/
// 2373: weekEnd giver den sendte uges sidste dag, eller null når der ikke er en sendt uge (fx en enkelt plan).
export const weekEnd = validFroms => {
  const days = Array.isArray(validFroms) ? [...new Set(validFroms)].filter(d => ISO_DAG.test(String(d))).sort().reverse() : []
  if (days.length < 7) return null
  const last = days[0], time = iso => Date.parse(iso + 'T00:00:00Z')
  return days.slice(0, 7).every((d, i) => time(last) - time(d) === i * 86400000) ? last : null
}
