// 3414: kcal vises som hele tal hos atlet og coach (samme regel). Gemte tal ændres ikke.
const hele = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 })
export const heleKcal = value => hele.format(value)
