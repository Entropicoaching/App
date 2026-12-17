// 4393: dagensMaal i egen lille fil, så Hjems kort (TodayCard) ikke trækker hele Kost i dag-modellen og opskrifterne med ved start.
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null

export function dagensMaal(snapshot) {
  const kcal = positive(snapshot?.targets?.kcal) ?? positive(snapshot?.profileTargets?.kcal)
  const plan = positive(snapshot?.targets?.protein), profil = positive(snapshot?.profileTargets?.protein)
  const protein = plan && profil && Math.abs(plan - profil) <= profil * 0.05 ? profil : plan ?? profil
  return { kcal, protein }
}
