// 4152 (Marc 13. dec.): kosten står synligt på Hjem: måltider, kcal og protein spist mod dagens plan, også når alt er logget.
// Ren tekst uden læsning. Uden plan eller uden færdige måltidsdata: null, så Hjem står som før.
const tal = v => Math.round(v).toLocaleString('da-DK')

export function kostTalLinje({ antal, logget, kcal, kcalMaal, protein, proteinMaal } = {}) {
  if (!Number.isSafeInteger(antal) || antal < 1) return null
  const dele = [`${Math.min(Math.max(0, Number(logget) || 0), antal)} af ${antal} ${antal === 1 ? 'måltid' : 'måltider'}`]
  if (Number.isFinite(kcalMaal) && kcalMaal > 0) dele.push(`${tal(Number(kcal) || 0)} af ${tal(kcalMaal)} kcal`)
  if (Number.isFinite(proteinMaal) && proteinMaal > 0) dele.push(`${tal(Number(protein) || 0)} af ${tal(proteinMaal)} g protein`)
  return dele.join(' · ')
}
