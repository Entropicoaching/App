// Ordre 3850: "RPE 8" i planen forklares ved feltet; andre intensiteter står uændret.
export const NO_WEIGHT_LINE = 'Din coach har ikke sat en vægt. Vælg en vægt, du kan løfte med de gentagelser.'

const PLANNED_RPE = /^RPE\s*(\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?)(.*)$/i

export function intensityLine(intensity) {
  const match = PLANNED_RPE.exec(String(intensity).trim())
  if (!match) return `Intensitet: ${intensity}`
  return `Planlagt RPE ${match[1].replace(/\s+/g, '')}${match[2]} (hvor hårdt sættet skal føles, 10 = maks)`
}
