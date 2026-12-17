// 3414: kcal vises som hele tal hos atlet og coach (samme regel). Gemte tal ændres ikke.
const hele = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 })
export const heleKcal = value => hele.format(value)
// 4345: dagens spist af mål i atletens Ugen og coachens Kostlog mod planen; ukendt er "?", ikke 0.
export const kcalTekst = value => Number.isFinite(value) ? heleKcal(value) : '?'
export const gramTekst = value => Number.isFinite(value) ? hele.format(Math.round(value)) : '?'
