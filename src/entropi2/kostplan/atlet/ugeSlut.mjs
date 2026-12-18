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
// 4426 (Marc 18. dec.: retter "som der ikke er handlet ind til"): dagens plan efter en sendt uges slut. godkendte er valid_from
// for godkendte planer. Sand, når dagen ikke selv har en plan, og den seneste plan før den er sidste dag i en sendt uge. Så har
// dagen ingen plan, til næste uge er sendt. En enkelt plan (manuel aktivering) gælder videre som før.
export const efterUgensSlut = (godkendte, date) => {
  const dage = Array.isArray(godkendte) ? godkendte.filter(d => ISO_DAG.test(String(d)) && d <= date) : []
  if (!ISO_DAG.test(String(date)) || !dage.length || dage.includes(date)) return false
  const sidst = dage.reduce((a, b) => (b > a ? b : a))
  return weekEnd(dage) === sidst
}
