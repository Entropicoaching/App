// 4487 (Marc 18. dec. kl. 21:24: "individuel variation på dagen alt efter hvad der passer i livet"; kl. 20:41: højst 2
// måltider mellem 7 og 16). Atleten flytter et måltid frit fra 07:00 til 21:00 i halve timer. Giver en flytning flere end
// 2 måltider før kl. 16, siges det blødt, men flytningen gemmes alligevel.
export const FLYT_TIDER = Array.from({ length: 29 }, (_, i) => 7 * 60 + i * 30)
export const FOER16_MINUT = 16 * 60
export const MAX_FOER16 = 2

// liste: dagens måltider ({ minut, status }). Sprunget over og slået sammen er ikke et måltid.
export const foer16Antal = liste => (liste ?? []).filter(m => m.status !== 'sprunget' && m.status !== 'samlet' && m.minut < FOER16_MINUT).length

export function foer16Advarsel(liste) {
  const n = foer16Antal(liste)
  return n > MAX_FOER16 ? `Det bliver ${n} måltider før kl. 16. Planen siger højst ${MAX_FOER16}, men flytningen er gemt.` : null
}
