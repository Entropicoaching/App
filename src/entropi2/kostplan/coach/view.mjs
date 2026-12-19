import { GOALS, INTENSITIES, CONTEXT_LABELS, totals } from './model.mjs'
import { recipeChoices } from './connections.mjs'
import { suggestionReason } from '../generator/reasons.mjs'
import { control, button, primaryButton, formCss } from './formStyles.mjs'
import { micronutrientsView } from './micronutrients.mjs'
import { PlanAdvice } from '../atlet/KostplanAtlet.mjs'
import { usaedvanligPortion, vareLofter, loftTekst } from '../portioner.mjs'
import { tidsrumTekst } from '../maaltidsRegler.mjs'

const format = value => value.toLocaleString('da-DK', { maximumFractionDigits: 1 })
const macroText = value => value
  ? `${format(value.kcal)} kcal · ${format(value.protein)} g protein · ${format(value.carb)} g kulhydrat · ${format(value.fat)} g fedt`
  : 'Kan ikke beregnes. Ret gram til et tal over 0 og højst 10.000.'
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 14rem), 1fr))', gap: '0.75rem' }
const statuses = { draft: 'Kladde', active: 'Aktiv', archived: 'Tidligere aktiv' }

export function recipeChoice(h, { foods, name, mealName, disabled, onChoose, scaled = false }) {
  const recipes = recipeChoices(foods)
  if (!recipes.length) return null
  return h('label', { style: { display: 'grid', gap: '0.25rem', marginBottom: '0.75rem' } },
    `Hurtigt opskriftsvalg til ${mealName}${scaled ? ' (bevarer måltidets kcal)' : ''}`,
    h('select', { name, value: '', style: control, disabled,
      onChange: event => { if (event.currentTarget.value) onChoose(event.currentTarget.value) } },
      h('option', { value: '' }, 'Vælg opskrift'),
      ...recipes.map(recipe => h('option', { key: recipe.id, value: recipe.id }, recipe.name))))
}

// The application passes React.createElement. Hermetic tests pass a tiny element
// factory to exercise this exact view and its event handlers without a browser.
const retTekst = ret => ret.items.map(item => `${item.food.name} ${format(Number(item.grams))} g`).join(', ')
function valgView(h, meal, mi, extra, actions, locked, field) {
  const retter = [meal, ...extra]
  return h('div', { 'data-valg-retter': retter.length, style: { borderTop: '1px solid currentColor', marginTop: '0.75rem', paddingTop: '0.5rem' } },
    h('p', { style: { fontWeight: 600, margin: '0 0 0.25rem' } }, `Atleten vælger mellem ${retter.length} retter`),
    h('ol', { style: { margin: 0, paddingLeft: '1.25rem' } }, ...retter.map((ret, k) => {
      const t = totals([ret])
      return h('li', { key: k, style: { marginBottom: '0.5rem' } },
        h('span', { style: { display: 'block' } }, k === 0 ? `${retTekst(ret)} (måltidet ovenfor)` : retTekst(ret)),
        // 4439: ret 2 og 3 rettes i gram som ret 1; rettelserne sendes med retterne.
        k > 0 && h('div', { style: grid }, ...ret.items.map((item, ii) => {
          const loft = vareLofter(ret.name, ret.items.map(row => row.food?.name))[ii]
          return h('div', { key: ii, style: { display: 'grid', gap: '0.25rem' } },
            field(`grams-valg-${mi}-${k}-${ii}`, `Gram af ${item.food.name} i ret ${k + 1} i ${meal.name}`, item.grams,
              value => actions.retGram?.(mi, k, ii, value)),
            loftTekst(item.food.name, item.grams, loft) && h('span', { 'data-vare-loft': loft, style: { fontSize: '0.875em' } },
              loftTekst(item.food.name, item.grams, loft)))
        })),
        t && h('small', { style: { display: 'block' } }, `${format(t.kcal)} kcal · ${format(t.protein)} g protein`),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.25rem' } },
          h('button', { type: 'button', style: { ...button, flex: '0 0 auto', display: 'inline-block' }, disabled: locked, 'aria-label': `Fjern ret ${k + 1} i ${meal.name}`,
            onClick: () => actions.fjernRet?.(mi, k) }, 'Fjern'),
          h('button', { type: 'button', style: { ...button, flex: '0 0 auto', display: 'inline-block' }, disabled: locked, 'aria-label': `Kun ret ${k + 1} i ${meal.name}`,
            onClick: () => actions.laasRet?.(mi, k) }, 'Kun denne ret')))
    })))
}

export function coachPlanView(h, snapshot, actions) {
  if (!snapshot) return null
  const s = snapshot, busy = Boolean(s.busy), locked = busy || s.activationPending
  const context = Object.entries(CONTEXT_LABELS).filter(([key]) =>
    typeof s.context[key] === 'string' && s.context[key].trim())
  const active = s.history.plans.find(plan => plan.date === s.date && plan.status === 'active')
  const field = (name, title, value, handler) => h('label', { key: name, style: { display: 'grid', gap: '0.25rem' } }, title,
    h('input', { name, style: control, value, type: 'text', inputMode: 'decimal', disabled: busy,
      onChange: event => handler(event.currentTarget.value) }))
  return h('section', { className: 'e2-coach-plan', 'aria-label': 'Coachens kostplan', 'aria-busy': busy,
    style: { maxWidth: '46rem', width: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere', padding: '1rem' } },
  h('style', { dangerouslySetInnerHTML: { __html: formCss } }),
  h(s.localDraftOnly ? 'h3' : 'h2', null, s.localDraftOnly ? 'Dagsplan' : 'Kostplan'),
  h('p', null, `${s.athleteName} · ${s.date}`),
  s.localDraftOnly && h('p', { role: 'status', 'aria-live': 'polite' },
    s.activationState === 'checking' ? 'Kontrollerer atletens aktive plan…'
    : s.activationState === 'error' ? 'Atletens aktive plan er ukendt, fordi kontrollen fejlede.'
    : s.activationState === 'unconfirmed' ? 'Kontrollen virkede, men godkendelsen blev ikke bekræftet.'
    : s.activationState === 'unavailable' ? 'Aktivering er ikke tilgængelig. Kladden er kun lokal.'
    : s.publishedVersion === s.version ? 'Den gemte kladde svarer til atletens bekræftede aktive plan.'
    : s.activePlan ? 'Atleten har en aktiv plan. Denne kladde er ikke bekræftet som den aktive version.'
    : 'Ingen aktiv plan blev fundet for atleten og datoen.'),
  s.localDraftOnly && s.activationPending && h('p', { role: 'alert' },
    s.canRetryActivation ? 'En aktivering er uafklaret. Rettelser er låst, indtil status er bekræftet.'
      : 'En aktivering er uafklaret. Rettelser er låst, indtil status er bekræftet. Kontrollér aktivering igen før en eventuel genprøvning.'),
  // 3657: a failed approval in this session can be resent with the same reserved draft.
  // After a recheck the existing activate button resends the same operation instead.
  s.canRetryActivation && h('div', { 'data-aktiver-igen': true },
    h('p', null, 'Aktiveringen fejlede, og atleten har ikke fået planen. Kladden er bevaret. Et nyt forsøg sender den samme kladde; der oprettes ingen ekstra version.'),
    !s.canPublish && h('button', { type: 'button', style: button, disabled: busy, onClick: () => actions.retryActivation?.() }, 'Aktivér igen')),
  !(s.localDraftOnly && s.publishedVersion === s.version) && h('p', null, s.localDraftOnly ? s.canPublish || s.activationError ? 'Lokal kladde' : 'Lokal kladde · ikke delt med atleten' : active ? 'Atleten har en aktiv dagsplan. Dine rettelser bliver først synlige efter ny aktivering.'
    : s.history.state === 'ready' ? 'Ingen aktiv dagsplan for denne dato. Atleten kan bruge kcal-trackeren.'
      : 'Status for atletens aktive dagsplan er endnu ikke tilgængelig.'),
  s.activePlan?.date === s.date && h(PlanAdvice, { text: s.activePlan.portionGuidance }),
  h('label', { style: { display: 'grid', gap: '0.25rem' } }, 'Planens råd (valgfrit)',
    h('textarea', { name: 'portionGuidance', style: control, rows: 5, maxLength: 4000,
      value: s.portionGuidance ?? '', disabled: locked,
      onChange: event => actions.setAdvice(event.currentTarget.value) })),
  h('details', { 'data-u9-forklaring': '' }, h('summary', { style: { cursor: 'pointer', minHeight: 44 } }, 'Forklaring'), h('p', null, 'Coachens tekst om fx væske, vitaminer, mineraler og måltidstiming. Gemmes med denne dato og aktiveres kun ved dit eksplicitte valg. Højst 4000 tegn.')),
  h('form', { onSubmit: event => { event.preventDefault(); if (!s.localDraftOnly || s.meals.length) actions.generate() } },
    h('fieldset', { disabled: locked, style: { minWidth: 0, margin: 0, padding: '0.75rem' } },
      h('legend', null, 'Dagens mål'),
      h('div', { style: grid },
        h('label', null, 'Mål', h('select', { name: 'goal', style: control, value: s.form.goal,
          onChange: event => actions.set('goal', event.currentTarget.value) },
        ...Object.entries(GOALS).map(([value, title]) => h('option', { key: value, value }, title)))),
        h('label', null, 'Intensitet', h('select', { name: 'intensity', style: control, value: s.form.intensity,
          disabled: busy || s.form.goal === 'maintain',
          onChange: event => actions.set('intensity', Number(event.currentTarget.value)) },
        ...INTENSITIES.map(value => h('option', { key: value, value }, `${value} %`)))),
        field('maintenanceKcal', s.gramGenerator ? 'Vedligeholdelsesenergi (kcal, valgfrit estimat)' : 'Vedligeholdelsesenergi (kcal)', s.form.maintenanceKcal, value => actions.set('maintenanceKcal', value)),
        s.calculated && field('proteinPct', 'Proteinprocent af energi (tom = beregnet)', s.form.proteinPct ?? '', value => actions.set('proteinPct', value)),
        !s.calculated && field('protein', 'Proteinmål (g)', s.form.protein, value => actions.set('protein', value)),
        !s.calculated && field('fat', 'Fedtmål (g)', s.form.fat, value => actions.set('fat', value))),
      h('p', null, 'Vælg dagens mål.'),
      (!s.localDraftOnly || s.meals.length > 0) && h('button', { type: 'submit', style: primaryButton }, s.gramGenerator ? 'Generér forslag' : s.meals.length ? 'Generér ny dagsplan' : 'Generér dagsplan'))),
  h('details', null,
    h('summary', { style: { minHeight: 44, cursor: 'pointer' } }, 'Om forslaget'),
    h('p', null, s.gramGenerator
        ? 'Målene beregnes fra profilens alder, kropsvægt og dit valgte mål. Tom vedligehold bruger modellens foreløbige vægtestimat. Kun eksplicit oplyst træningsbelastning bruges. Uden dette input bruger modellen en hviledag som standard; det er ikke bekræftet træningsdata. Dagsform og historik er ikke koblet ind. Gennemgå portionerne før lokal gemning.'
        : s.calculated
        ? 'Forslaget bruger atletens beregningsgrundlag. Træning, dagsform og modellens gulve kan ændre procentmålet. Coachen skal gennemgå og aktivere planen.'
        : 'Bulk lægger den valgte procent til, cut trækker den fra. Vedligehold bruger 0 %. Kulhydrat udfylder resten af energimålet.'),
    h('p', null, s.gramGenerator
        ? 'Dine fødevarevalg og min./maks. går forud. Lad et måltid stå tomt for forslag fra katalogets prioriterede fødevarer. Tomme måltider får foreløbige grænser på 5–300 g pr. fødevare, i trin på 5 g. Kontrollér rå/kogt tilstand, tolerancer og præferencer; ikke alle fødevarekilder er verificeret.'
        : 'Kontrollér rå/kogt tilstand og næringsindhold; ikke alle fødevarekilder er verificeret.'),
    h('p', null, s.gramGenerator
      ? 'Forslaget fordeler gram inden for portionsgrænserne. Du kan rette fødevarer, grænser og gram før gemning. En ny generering bevarer fødevarevalgene og bruger grænserne igen.'
      : 'Måltidsskabelonen skaleres efter energi og afrundes til hele gram. Kontrollér fødevarer, tilberedning og fordeling før gemning.'),
    s.gramGenerator && h('p', null, 'Afvigelse er plan minus mål. Tolerance er det største af 5 % af målet og henholdsvis 50 kcal, 5 g protein, 10 g kulhydrat og 3 g fedt. Det er en planlægningsregel. Der optimeres på dagens sum; måltidernes fordeling skal gennemgås.'),
    s.gramGenerator && h('p', null, 'Tomme måltider får prioriterede katalogvarer efter måltidets navn: morgenmad, frokost, aftensmad eller mellemmåltid. Varerne roterer efter dagens valg; samme input giver samme forslag. Andre måltidsnavne bruger makroindhold og rotation. Udvalget kan begrænse variationen. Træningstid, allergier og præferencer er ikke koblet ind.'),
    s.gramFeedback && h('p', null, `Dagens tolerance: ±${format(s.gramFeedback.tolerance.kcal)} kcal · ±${format(s.gramFeedback.tolerance.protein)} g protein · ±${format(s.gramFeedback.tolerance.carb)} g kulhydrat · ±${format(s.gramFeedback.tolerance.fat)} g fedt.`)),
  s.suggestion && !s.planTargets && h('p', null, `Forslag til dagens mål: ${macroText(s.suggestion)}`),
  (context.length > 0 || s.proposal?.reasons.length > 0) && h('details', null,
    h('summary', { style: { minHeight: 44, cursor: 'pointer' } }, context.length ? 'Grundlag og tidligere erfaringer' : 'Beregningsgrundlag'),
    h('p', null, s.calculated ? 'Beregningsgrundlaget bruges kun for den valgte atlet og dato. Frie kontekstnoter indgår ikke automatisk i beregningen.'
      : 'Coachen angiver udgangspunktet og tilpasser det efter atletens data. Procentforslaget vurderer ikke disse oplysninger automatisk.'),
    s.proposal && h('ul', null, ...s.proposal.reasons.map(reason => h('li', { key: reason.code }, reason.text))),
    h('dl', null, ...context.flatMap(([key, title]) => [
      h('dt', { key: `${key}-title` }, title), h('dd', { key }, s.context[key]),
    ]))),
  s.manualImport && h('p', { role: 'status' }, 'Manuel måltidskladde · gram er indlæst præcist. Gennemgå måltider og beregnede summer før gemning. Generér forslag erstatter kladden med tre automatiske måltider. Generér ny dagsplan skalerer gram efter energi.'),
  s.error && h('p', { role: 'alert' }, s.error),
  s.activationError && h('p', { role: 'alert' }, s.activationError),
  s.proposal?.warnings.map((warning, index) => h('p', { key: index, role: 'status' }, warning)),
  (busy || s.message || s.meals.length > 0) && h('p', { role: 'status', 'aria-live': 'polite' }, busy
    ? s.busy === 'save' ? 'Gemmer kladde…' : 'Aktiverer planen…'
    : s.message ?? (s.meals.length ? s.dirty ? 'Rettelserne er ikke gemt.' : s.saved?.status === 'active' ? 'Denne plan er aktiv.' : 'Kladde gemt.' : '')),
  s.meals.length > 0 && h('section', { 'aria-label': 'Dagsplan til gennemgang' },
    h('h3', null, 'Dagsplan til gennemgang'),
    h('p', null, 'Gennemgå fødevarer og portioner før gemning.'),
    s.gramFeedback && h('p', { role: 'status', 'aria-live': 'polite' }, s.gramFeedback.message),
    // 3854 valg A: planens sum ligger inden for 5 % af målet; vis begge tal, så 156 mod 160 ikke ser ud som en fejl.
    s.totals && s.planTargets && Math.round(s.totals.protein) !== Math.round(s.planTargets.protein)
      && h('p', { role: 'status' }, `Plan ${format(s.totals.protein)} g, dit mål ${format(s.planTargets.protein)} g`),
    s.planTargets ? h('div', { style: { overflowX: 'auto' } }, h('table', { style: { width: '100%', textAlign: 'left' } },
      h('caption', null, 'Dagens plan og mål'),
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Indhold'), h('th', { scope: 'col' }, 'Plan'), h('th', { scope: 'col' }, 'Mål'),
        s.gramGenerator && h('th', { scope: 'col' }, 'Afvigelse'))),
      h('tbody', null, ...[['kcal', 'Energi', 'kcal'], ['protein', 'Protein', 'g'], ['carb', 'Kulhydrat', 'g'], ['fat', 'Fedt', 'g']]
        .map(([key, title, unit]) => h('tr', { key }, h('th', { scope: 'row' }, title),
          h('td', null, s.totals ? `${format(s.totals[key])} ${unit}` : 'Kan ikke beregnes'),
          h('td', null, `${format(s.planTargets[key])} ${unit}`),
          s.gramGenerator && h('td', null, s.gramFeedback
            ? `${s.gramFeedback.deviation[key] > 0 ? '+' : ''}${format(s.gramFeedback.deviation[key])} ${unit}` : 'Kan ikke beregnes'))))))
      : h('p', { role: 'status' }, s.gramGenerator
        ? 'Mål eller portionsgrænser er ændret. Generér et nyt forslag før gemning.'
        : 'Målene er ændret. Generér en ny dagsplan før gemning.'),
    ...s.meals.map((meal, mi, _, lofter = vareLofter(meal.name, meal.items.map(item => item.food.name))) => h('fieldset', { key: meal.id, disabled: locked,
      style: { minWidth: 0, margin: '1rem 0', padding: '0.75rem' } },
    h('legend', null, meal.name),
    // 4417: måltidets tidsrum (maaltidsTider), så coachen ser, at aftenen bærer mest.
    tidsrumTekst(s.meals, mi) && h('span', { 'data-tidsrum': '', style: { display: 'block', fontSize: '0.85em' } }, tidsrumTekst(s.meals, mi).replace(/^ · /, '')),
    s.proteinDistribution && h('small', {
      'aria-label': `Proteinfordeling i ${meal.name}: ${s.proteinDistribution.meals[mi].belowThreshold === null ? 'ukendt' : s.proteinDistribution.meals[mi].belowThreshold ? 'under pejlemærke' : 'pejlemærke nået'}. Pejlemærke ${format(s.proteinDistribution.thresholdG)} g ud fra profilvægten.`,
    }, `Proteinfordeling: ${s.proteinDistribution.meals[mi].belowThreshold === null ? 'ukendt' : s.proteinDistribution.meals[mi].belowThreshold ? 'under pejlemærke' : 'pejlemærke nået'}`),
    !s.manualImport && !s.gramGenerator && recipeChoice(h, { foods: s.foods, name: `recipe-${mi}`, mealName: meal.name, disabled: busy,
      scaled: true, onChoose: recipeId => actions.chooseRecipe(mi, recipeId) }),
    ...meal.items.map((item, ii) => h('div', { key: ii, style: { ...grid, marginBottom: '0.75rem' } },
      h('label', null, `Fødevare ${ii + 1} i ${meal.name}`, h('select', {
        name: `food-${mi}-${ii}`, style: control, value: item.food.id,
        onChange: event => actions.editFood(mi, ii, event.currentTarget.value),
      }, ...s.foods.map(food => h('option', { key: food.id, value: food.id }, food.name)))),
      field(`grams-${mi}-${ii}`, `Gram af ${item.food.name} i ${meal.name}`, item.grams,
        value => actions.editGrams(mi, ii, value)),
      // 4223: rolig advarsel ved gram uden for det normale spænd; coachen må stadig gemme.
      // 4261: over vareloftet kan gram ikke komme (controller.editGrams); på loftet siger linjen hvorfor.
      loftTekst(item.food.name, item.grams, lofter[ii]) ? h('span', { 'data-vare-loft': lofter[ii], style: { gridColumn: '1 / -1', fontSize: '0.875em' } },
        loftTekst(item.food.name, item.grams, lofter[ii]))
        : usaedvanligPortion(item.food.name, item.grams) && h('span', { 'data-usaedvanlig': true, style: { gridColumn: '1 / -1', fontSize: '0.875em' } },
          usaedvanligPortion(item.food.name, item.grams)),
      s.gramGenerator && suggestionReason(item.food.id, item.food.nutrition?.prioritetBegrundelse)
        && h('small', { style: { gridColumn: '1 / -1' } },
          suggestionReason(item.food.id, item.food.nutrition.prioritetBegrundelse)))),
    !s.manualImport && s.gramGenerator && h('details', null,
      h('summary', { style: { minHeight: 44, cursor: 'pointer' } }, `Portionsgrænser i ${meal.name}`),
      h('p', null, 'Grænser bruges ved næste generering. Vælg min./maks. i trin på 5 g fra 5 til 1.000 g.'),
      ...meal.items.map((item, ii) => h('div', { key: ii, style: grid },
        ...[['minGrams', 'Mindst'], ['maxGrams', 'Højst']].map(([key, title]) =>
          field(`${key}-${mi}-${ii}`, `${title} gram af ${item.food.name} i ${meal.name}`, item[key] ?? '',
            value => actions.editBounds(mi, ii, key, value))),
        // 4261: min/max kan ikke stå over vareloftet (controller.editBounds); linjen siger hvorfor.
        loftTekst(item.food.name, item.maxGrams, lofter[ii]) && h('span', { 'data-vare-loft': lofter[ii], style: { gridColumn: '1 / -1', fontSize: '0.875em' } },
          loftTekst(item.food.name, item.maxGrams, lofter[ii]))))),
    h('p', null, macroText(totals([meal]))),
    // 4430: retterne atleten kan vælge imellem i dette måltid. Ret 1 er måltidet ovenfor.
    s.valg?.[mi]?.length > 0 && valgView(h, meal, mi, s.valg[mi], actions, locked, field),
    // 4447: kunne Generér ikke lave en ret mere i måltidet, står grunden her (atleten får kun denne ret).
    !s.valg?.[mi]?.length && !s.fravalgt?.[mi] && typeof s.valgGrund?.[mi] === 'string' && h('p', { 'data-valg-grund': true,
      style: { borderTop: '1px solid currentColor', marginTop: '0.75rem', paddingTop: '0.5rem', fontWeight: 600 } }, s.valgGrund[mi]),
    // 4439: efter "Kun denne ret" kan coachen fortryde og få retterne og ret 1s gram tilbage.
    !s.valg?.[mi]?.length && s.fravalgt?.[mi] && h('div', { 'data-valg-laast': true, style: { borderTop: '1px solid currentColor', marginTop: '0.75rem', paddingTop: '0.5rem' } },
      h('p', { style: { margin: '0 0 0.25rem' } }, 'Atleten får kun denne ret i måltidet.'),
      h('button', { type: 'button', style: { ...button, flex: '0 0 auto', display: 'inline-block' }, disabled: locked,
        'aria-label': `Fortryd kun én ret i ${meal.name}`, onClick: () => actions.fortrydLaas?.(mi) }, 'Fortryd: giv atleten valget igen')))),
    micronutrientsView(h, s.meals),
    s.proteinDistribution && h('details', null,
      h('summary', { style: { minHeight: 44, cursor: 'pointer' } }, 'Om proteinfordelingen'),
      h('p', null, `Markeringen bruger profilvægten ${format(s.proteinDistribution.weightKg)} kg og 0,3 g/kg pr. måltid som planlægningspejlemærke. Det er hverken et individuelt minimum eller et loft. Dagens proteinmål ændres ikke; ingen fødevarer tilføjes automatisk.`)),
    // 4494: 4471s linje over Aktivér; står ikke, når planen allerede er aktiveret.
    s.aktiverLinje && (!s.localDraftOnly || s.canPublish) && s.publishedVersion !== s.version
      && h('p', { 'data-valg-linje': true, style: { margin: 0, fontSize: 14 } }, s.aktiverLinje),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '0.75rem' } },
      h('button', { type: 'button', style: button, disabled: locked || !s.canSaveAdapter || !s.planTargets || !s.totals
        || s.saved?.status === 'active' && !s.dirty, onClick: () => actions.save() }, 'Gem som kladde'),
      (!s.localDraftOnly || s.canPublish) && h('button', { type: 'button', style: button, disabled: s.localDraftOnly ? busy || !s.canSaveAdapter || !s.planTargets || !s.totals
        || s.canPublish && (!s.saved || s.dirty || s.publishedVersion === s.version)
        : busy || !s.canActivateAdapter || !s.saved || s.saved.status !== 'draft' || s.dirty || !s.planTargets || !s.totals,
        onClick: () => actions.activate() }, 'Aktivér for atleten')),
    !s.canSaveAdapter && h('p', null, 'Gemning er ikke tilgængelig. Kladden er kun på skærmen.'),
    !s.localDraftOnly && !s.canActivateAdapter && h('p', null, 'Aktivering er ikke tilgængelig.')),
  !s.localDraftOnly && h('details', null,
    h('summary', { style: { minHeight: 44, cursor: 'pointer' } }, 'Tidligere planer og atletens respons'),
    s.history.state !== 'ready' && h('p', { role: s.history.state === 'error' ? 'alert' : 'status' },
      s.history.state === 'error' ? 'Tidligere planer og respons kunne ikke hentes. Oversigten kan være ufuldstændig.' : 'Tidligere planer og respons er endnu ikke indlæst.'),
    s.history.state === 'ready' && !s.history.plans.length && h('p', null, 'Ingen tidligere planer eller respons.'),
    ...s.history.plans.map(plan => h('article', { key: plan.id },
      h('h3', null, `${plan.date} · ${statuses[plan.status]} · ${GOALS[plan.goal]}`),
      h('p', null, macroText(totals(plan.meals))),
      h('ul', null, ...plan.meals.map(meal => h('li', { key: meal.id }, `${meal.name}: `,
        meal.items.map(item => `${format(Number(item.grams))} g ${item.food.name}`).join(', ')))),
      micronutrientsView(h, plan.meals),
      ...s.history.responses.filter(row => row.planId === plan.id).map((row, index) => h('p', { key: index }, `${row.date} · Atletens respons: ${row.text}`)),
      !s.history.responses.some(row => row.planId === plan.id) && h('p', null, 'Ingen respons fra atleten endnu.')))))
}
