import io, re
# Ordre 4152: retter TodayCard (kosttal, Se ugens maaltider, vaegt i een raekke), UgeOverblik (rul frem) og KostIDag (Ugens maaltider).
ROD = 'C:/Users/nugga/Hara-worker-worktrees/4152/'
s = ''
def rep(a, b, count=1):
    global s
    assert s.count(a) >= 1, a[:70]
    s = s.replace(a, b, count)

p = ROD + 'src/entropi2/home/today/TodayCard.mjs'; s = io.open(p, encoding='utf-8').read()
rep("import { harNyKostGem, bestilPlanMaaltid } from '../../kostplan/atlet/kostGemSignal.mjs'\n",
    "import { harNyKostGem, bestilPlanMaaltid } from '../../kostplan/atlet/kostGemSignal.mjs'\nimport { bestilSeUgen } from '../../kostplan/atlet/seUgenSignal.mjs'\nimport { kostTalLinje } from './kostTalHjem.mjs'\n")
rep("names: Array.isArray(data.names) ? data.names : null, athleteId, day: today }",
    "names: Array.isArray(data.names) ? data.names : null, kcal: data.kcal ?? null, protein: data.protein ?? null, athleteId, day: today }")
rep("  // 3550: uden kostplan lukker første gemte række Mad; beskeden om delvis kopi står derfor også uden for Mad-rækken.\n  const partialLine",
"""  // 4152 (Marc 13. dec.: "nemmere at tjekke for brugeren og mere synliggjort"): måltider, kcal og protein spist mod dagens plan
  // står på Hjem, også når alt er logget; "Se ugens måltider" åbner Kost rullet frem til Ugen (4101). Uden plan: intet nyt.
  const kostTal = planNames && mealData ? kostTalLinje({ antal: planNames.length, logget: mealData.planLogged ?? mealData.today,
    kcal: mealData.todayKcal, kcalMaal: plan.kcal, protein: mealData.todayProtein, proteinMaal: plan.protein }) : null
  const kostTalLine = () => kostTal ? h('p', { key: 'kost-tal', 'data-hjem-kost-tal': '', style: { ...hint, margin: '6px 0 0', color: '#edeae2' } }, kostTal) : null
  const seUgenKnap = () => planNames && typeof props.setTab === 'function' ? h('button', { key: 'se-ugen', type: 'button', style: { ...s.link, minHeight: 40 }, 'data-hjem-se-ugen': '',
    onClick: () => { bestilSeUgen(); latest.current.setTab?.('kost') } }, 'Se ugens måltider') : null
  // 3550: uden kostplan lukker første gemte række Mad; beskeden om delvis kopi står derfor også uden for Mad-rækken.
  const partialLine""")
rep("""    undoRow(),
    copy?.undoResult ? undoResultLine()
      : partialLine() ? partialLine()
          : (planText || copyList.length) ? h('p', { style: hint, ...(planText ? { 'data-u5-meal-plan': '' } : {}) }, planText
            || 'Spiste du andet? Ret det under Kost.') : null)
""", """    undoRow(),
    kostTalLine(),
    copy?.undoResult ? undoResultLine()
      : partialLine() ? partialLine()
          : (planText || copyList.length) ? h('p', { style: hint, ...(planText ? { 'data-u5-meal-plan': '' } : {}) }, planText
            || 'Spiste du andet? Ret det under Kost.') : null,
    seUgenKnap())
""")
rep("""    !model.missing.includes('meal') && undoRow(),
    !model.missing.includes('meal') && partialLine(),
""", """    !model.missing.includes('meal') && undoRow(),
    !model.missing.includes('meal') && partialLine(),
    // 4152: alt logget: kosttallet og vejen til Ugen står under overskriften i stedet for Mad-rækken.
    !model.missing.includes('meal') && kostTalLine(),
    !model.missing.includes('meal') && seUgenKnap(),
""")
rep("""    h('div', { style: { display: 'grid', gridTemplateColumns: canStep ? '56px minmax(0, 1fr) 56px' : 'minmax(0, 1fr)', gap: 8 } },""",
"""    // 4152: Gem står i samme række som feltet (som i Kost i dag), så vægt og dagsform fylder mindre på Hjem.
    h('div', { style: { display: 'grid', gridTemplateColumns: canStep ? '48px minmax(0, 1fr) 48px auto' : 'minmax(0, 1fr) auto', gap: 8, alignItems: 'stretch' } },""")
rep("""      canStep ? h('button', { type: 'button', style: step, 'aria-label': '0,1 kg mere', disabled: busy, onClick: () => nudge(0.1) }, '+0,1') : null),
    h('button', { type: 'button', style: { ...primary, marginTop: 8 }, disabled: busy || !parsed.kg, onClick: saveWeight },
      pending?.kind === 'weight' ? 'Gemmer…' : parsed.kg ? (vurdering === 'spoerg' && askedWeight === formatKg(parsed.kg) ? VAEGT_SPOERG_TEKST : `Gem ${formatKg(parsed.kg)} kg`) : 'Gem vægt'),""",
"""      canStep ? h('button', { type: 'button', style: step, 'aria-label': '0,1 kg mere', disabled: busy, onClick: () => nudge(0.1) }, '+0,1') : null,
      h('button', { type: 'button', style: { ...primary, marginTop: 0, width: 'auto', minWidth: 0, padding: '0 12px', whiteSpace: 'nowrap' }, disabled: busy || !parsed.kg, onClick: saveWeight },
        pending?.kind === 'weight' ? 'Gemmer…' : parsed.kg ? (vurdering === 'spoerg' && askedWeight === formatKg(parsed.kg) ? VAEGT_SPOERG_TEKST : `Gem ${formatKg(parsed.kg)} kg`) : 'Gem vægt')),""")
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)

p = ROD + 'src/entropi2/kostplan/atlet/UgeOverblik.mjs'; s = io.open(p, encoding='utf-8').read()
rep("import MealRecipe from './MealRecipe.mjs'\n", "import MealRecipe from './MealRecipe.mjs'\nimport { tagSeUgen } from './seUgenSignal.mjs'\n")
rep("const { useEffect, useState } = React\n", "const { useEffect, useRef, useState } = React\n")
rep("export function UgeOverblikView({ raekker, today, bred = false, hour = 12 }) {\n  const [fane, setFane] = useState(() => startFane(hour))\n  const [valgt, setValgt] = useState(null)\n",
"""// 4152: har Hjem bestilt "Se ugens måltider", ruller Ugen sig frem én gang, når den er tegnet.
const rulFrem = el => { if (typeof el?.scrollIntoView === 'function') el.scrollIntoView({ block: 'start', behavior: 'smooth' }) }

export function UgeOverblikView({ raekker, today, bred = false, hour = 12, rul = rulFrem }) {
  const [fane, setFane] = useState(() => startFane(hour))
  const [valgt, setValgt] = useState(null)
  const sektion = useRef(null)
  const harRaekker = !!(raekker && raekker.length)
  useEffect(() => { if (harRaekker && sektion.current && tagSeUgen()) rul(sektion.current) }, [harRaekker, rul])
""")
rep("return h('section', { 'aria-label': 'Ugen', 'data-uge-overblik': '', style: card },",
    "return h('section', { ref: sektion, 'aria-label': 'Ugen', 'data-uge-overblik': '', style: card },")
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)

p = ROD + 'src/entropi2/kostplan/atlet/KostIDag.mjs'; s = io.open(p, encoding='utf-8').read()
rep("export default function KostIDag({ tracker, controller, planHenter = false, athleteId, date, weight = {}, water, onCustom, nyPlan, customNote, client, skjulVaegt = false, ingenPlan = false }) {",
    "export default function KostIDag({ tracker, controller, planHenter = false, athleteId, date, weight = {}, water, onCustom, nyPlan, customNote, client, skjulVaegt = false, ingenPlan = false, seUgen = false }) {")
rep("""    maalLinje(log) && h('p', { 'data-kost-i-dag-maal': '', style: { margin: '2px 0 0', opacity: 0.85 } }, maalLinje(log)),
    vaegtBlok,""",
"""    maalLinje(log) && h('p', { 'data-kost-i-dag-maal': '', style: { margin: '2px 0 0', opacity: 0.85 } }, maalLinje(log)),
    // 4152 (Marc 13. dec.): Ugen (4101) ligger under hele kortet; ét tryk her ruller den frem i stedet for en lang rulning.
    seUgen && !ingenPlan && h('button', { type: 'button', 'data-kost-se-ugen': '', style: { ...control, minHeight: 40, marginTop: 6, padding: '4px 12px' }, onClick: () => rulTilUgen() }, 'Ugens måltider'),
    vaegtBlok,""")
rep("ingenPlan: noPlanToday && !nyUge,", "ingenPlan: noPlanToday && !nyUge, seUgen: !!ugeOverblik,")
m = re.search(r"^import .*kostGemSignal\.mjs'\n", s, re.M)
assert m, 'kostGemSignal import'
s = s[:m.end()] + "import { rulTilUgen } from './seUgenSignal.mjs'\n" + s[m.end():]
io.open(p, 'w', encoding='utf-8', newline='\n').write(s)
print('ok')
