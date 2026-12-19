import { templateIngredientEditor } from './skabeloner/editor.mjs'
import { antalOrd } from '../antalOrd.mjs'
import { mountUgeplan } from './ugeplan/mount.mjs'
import { unitsForFood, mealKey, foodPortion } from './controller.mjs'
import { startAdvice, weightSummary, displayNumber, remainingToday } from './startModel.mjs'
import { historyDays, historyMacros, macroAverages } from './historyDays.mjs'
import { weekText } from './weekText.mjs'
import { weeklyTrend } from './weeklyTrend.mjs'
import { mealLabel } from './mealLabel.mjs'
import { mealProtein, eveningProtein } from './dailyProtein.mjs'
import { isDayReceipt } from '../../mealEvidence.mjs'
import { parseInputNumber } from '../../athlete/kostNumbers.mjs'
import { erAnslaaet, dagHarAnslaaet } from './anslaaet.mjs'
import { vaegtVurdering, sidsteVaegt, VAEGT_TJEK_TEKST, VAEGT_SPOERG_TEKST } from '../../vaegtGraense.mjs'
import { calendarDay } from '../../calendarDate.js'
import { manualFields, manualDraftErrors } from './manualDraft.mjs'
import { foodChoices, foodIdentity, ownFoodLabel } from './foodSearch.mjs'
// Shared presentation text for diary and weight reads; no read/write ownership here.
const readText = {
  retry: 'Hent igen', pending: 'Henter…',
  diaryLoading: 'Henter kostloggen…', diaryError: 'Kostloggen kunne ikke hentes.',
  weightLoading: 'Henter vejningerne…', weightError: 'Vejningerne kunne ikke hentes.',
}
let mountSequence = 0

// Mount inside an assembly-owned host; load nutrition.css separately. No global DOM.
// The caller disposes/remounts on athlete/date change. No shared entry is changed.
// One meal's numbers, shared by the diary and the history lines; invalid numbers keep the check text.
export function mealNutritionText(row) {
  const valid = typeof row.meal === 'string' && row.meal.trim()
    && ['kcal', 'protein', 'carb', 'fat'].every(key => parseInputNumber(row[key]) !== null)
  // 4450: skønnede kulhydrat og fedt (spist ude) står som "ca." og "anslået".
  const ca = valid && erAnslaaet(row) ? 'ca. ' : ''
  return valid ? `${displayNumber(parseInputNumber(row.kcal))} kcal · ${displayNumber(parseInputNumber(row.protein))} g protein · ${ca}${displayNumber(parseInputNumber(row.carb))} g kulhydrat · ${ca}${displayNumber(parseInputNumber(row.fat))} g fedt${ca ? ' (anslået)' : ''}` : 'Kontrollér næringsværdierne for dette måltid.'
}

// ISO week number of a calendar week's Monday (weekStart is an ISO date).
function isoWeekNumber(weekStart) {
  const thursday = new Date(Date.parse(weekStart + 'T00:00:00Z') + 3 * 86400000)
  const firstThursday = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4))
  return 1 + Math.floor((thursday - firstThursday) / 86400000 / 7 + ((firstThursday.getUTCDay() + 6) % 7) / 7)
}

// One line per calendar week: average kcal/protein per logged day and days with goals reached (null = unknown or no goal, shown as nothing).
function weekAverageText(week, macros) {
  const label = 'Uge ' + isoWeekNumber(week.weekStart) + ': '
  if (!week.loggedDays) return label + 'ingen log'
  const { kcal, protein } = week.averages
  if (kcal === null || protein === null) return label + 'snit kan ikke vises'
  // 3170: én logget dag er ikke et snit (weekText siger 'for få dage til et gennemsnit'); tallene står som dagens.
  const parts = [`${week.loggedDays === 1 ? '1 dag logget · ' : 'snit '}${displayNumber(kcal)} kcal`, `${displayNumber(protein)} g protein`]
  if (macros) parts.push(`${displayNumber(macros.carb)} g kulhydrat`, `${displayNumber(macros.fat)} g fedt`)
  const reached = [['kcal-mål', week.reached.kcal], ['proteinmål', week.reached.protein]].filter(([, days]) => days !== null)
  const dayText = days => days + (days === 1 ? ' dag' : ' dage')
  if (reached.length === 1) parts.push('mål nået ' + dayText(reached[0][1]))
  else if (reached.length) parts.push(reached.map(([name, days]) => name + ' nået ' + dayText(days)).join(' · '))
  return label + parts.join(' · ')
}

// Pure label for a history day: reached.kcal/protein are true, false or null (unknown, shown as nothing).
export function historyReachedText(reached) {
  const known = [['kcal', reached.kcal], ['protein', reached.protein]].filter(([, value]) => value !== null)
  if (!known.length) return ''
  if (known.every(([, value]) => value === known[0][1]) && known.length === 2) return known[0][1] ? 'Mål nået' : 'Under mål'
  return known.map(([key, value]) => `${key} ${value ? 'nået' : 'under'}`).join(' · ')
}

// 2942 (Marc 4. dec., fund 3 ja): "Din uge" som linjer, så Kost kan vise den øverst i Uge og indkøb. Samme tekst som før.
export function dinUgeLinjer(s) {
  if (!s?.historyRows?.length) return null
  const targets = s.profileTargets || s.targets
  // 3194: kun uger med mindst én logget dag; trendlinjen kun ved to uger eller flere, ellers gentager den ugelinjerne.
  const weeks = weeklyTrend(s.historyRows, targets, s.date).filter(week => week.loggedDays > 0)
  return {
    tekst: weekText(s.historyRows, targets, s.date, { compact: true }),
    trend: weeks.length >= 2 ? 'Loggede dage pr. kalenderuge: ' + weeks.map(week => week.loggedDays).join(' → ') + ' · ældste først, denne uge indtil nu.' : null,
    uger: weeks.length
      ? weeks.map(week => weekAverageText(week, macroAverages(s.historyRows, week.weekStart, week.weekEnd < s.date ? week.weekEnd : s.date)))
      : ['Ingen log de seneste fire uger.'],
  }
}

export function mountNutrition(host, controller, { onCoach, onNavigate, clock = () => new Date(), mountWeekPlan = mountUgeplan, clipboard, kompakt = false, dinUgeUdenfor = false, ...weightProps } = {}) {
  if (!controller) return () => {} // default OFF: do not even touch the host.
  const doc = host.ownerDocument
  const contentId = 'e2-nutrition-content-' + (++mountSequence)
  let sequence = 0, destroyed = false, manual = {}, selection = null, amount = '100', unit = '0', foodQuery = ''
  let manualAttempted = false, manualOpen = false
  amount = String(controller.foodAmount(0))
  let weightPending = false, weightReadPending = false, weightError = '', weightAsk = ''
  let planHost, planKey, currentPlanFold, disposePlan = () => {}, planMounted = false
  const clearPlan = () => {
    disposePlan(); disposePlan = () => {}; planHost = undefined; planKey = undefined
    currentPlanFold = undefined; planMounted = false
  }
  const ingredientDrafts = new Map()
  let editing = null, removing = null, ownMealName = ''
  const intent = () => 'nutrition-' + (++sequence)
  const node = (tag, cls, text) => {
    const n = doc.createElement(tag)
    if (cls) n.className = cls
    if (text != null) n.textContent = String(text)
    return n
  }
  const append = (parent, tag, cls, text) => { const n = node(tag, cls, text); parent.append(n); return n }
  const button = (parent, text, fn, disabled = false) => {
    const b = append(parent, 'button', 'cta', text); b.type = 'button'; b.disabled = disabled
    b.addEventListener('click', fn); return b
  }
  const action = meal => controller.log(meal, intent())
  const field = (parent, label, value, change, type = 'text') => {
    const l = append(parent, 'label', '', label), input = append(l, 'input')
    input.type = type; input.value = value; input.required = true
    input.setAttribute('data-focus', 'field-' + label)
    if (type === 'text' && label !== 'Måltid') input.inputMode = 'decimal'
    input.addEventListener('input', e => change(e.target.value))
    return input
  }
  const inHost = target => {
    for (let n = target; n; n = n.parentElement) if (n === host) return true
    return false
  }
  const canFocus = target => {
    if (!target || !inHost(target) || target.isConnected === false || target.disabled) return false
    for (let n = target; n; n = n.parentElement) {
      if (n.hidden || n.getAttribute('hidden') !== null) return false
      const parent = n.parentElement
      if (parent?.tagName.toLowerCase() === 'details' && !parent.open && n !== parent.children[0]) return false
    }
    return true
  }
  const focusControl = key => {
    const controls = [...host.querySelectorAll('[data-focus]')]
    const target = controls.find(n => n.getAttribute('data-focus') === key)
    const fallback = controls.find(n => n.getAttribute('data-focus') === 'diary-summary')
    if (canFocus(target)) target.focus()
    else if (canFocus(fallback)) fallback.focus()
  }
  // The tracker stays mounted while the frame previews a future day. Check
  // ancestors at click AND promise completion, including the preview fieldset.
  const fridaVisible = () => {
    if (destroyed || host.isConnected === false) return false
    const date = controller.snapshot().date
    let checkedDate = false
    for (let n = host; n; n = n.parentElement) {
      if (n.hidden || n.inert || n.getAttribute?.('hidden') != null
        || n.getAttribute?.('inert') != null || n.disabled || n.readOnly
        || n.getAttribute?.('aria-disabled') === 'true' || n.style?.display === 'none') return false
      // Native select.value changes before React commits the hidden subtree.
      if (!checkedDate && n !== doc.body) {
        const dates = [...(n.querySelectorAll?.('select') || [])].filter(el => el.getAttribute('aria-label') === 'Vælg plandato')
        if (dates.some(el => el.value !== date)) return false
        if (dates.length) checkedDate = true
      }
    }
    return date === calendarDay(clock())
  }
  const draw = () => {
    if (destroyed) return
    const s = controller.snapshot()
    const isToday = s.date === calendarDay(clock())
    // 4288 (Marc 15. dec.: "kode det gamle væk så det hele styres fra et sted"): med Kost i dag øverst (kompakt, i dag) står vægt,
    // hurtiglog, nyt måltid, dagbogens Ret og Fjern og historikken kun i Kost i dag. Her bliver skabeloner, eget måltid, favoritter og Ugeplan.
    const nytKort = kompakt === true && isToday
    // Preserve focus on state updates; all user data enters the DOM as textContent.
    const active = inHost(doc.activeElement) ? doc.activeElement : null
    const focusKeys = []
    for (let n = active; n && n !== host; n = n.parentElement) {
      const target = n.tagName.toLowerCase() === 'details' ? n.children[0] : n
      const key = target?.getAttribute('data-focus')
      if (key) focusKeys.push(key)
    }
    const selectionRange = active && typeof active.selectionStart === 'number'
      ? [active.selectionStart, active.selectionEnd, active.selectionDirection] : null
    const openDetails = [...host.querySelectorAll('details')].filter(n => n.open).map(n => n.getAttribute('data-focus'))
    const manualFold = [...host.querySelectorAll('details')].find(n => n.getAttribute('data-focus') === 'log-form')
    // A diary refresh temporarily removes the form. Keep its disclosure state
    // with this mount's raw draft, never in storage or another athlete/day.
    if (manualFold) manualOpen = manualFold.open
    const app = node('div', 'e2-nutrition')
    const skip = append(app, 'a', 'skip', 'Gå til indhold')
    skip.setAttribute('data-focus', 'skip')
    skip.setAttribute('href', '#' + contentId)
    const main = append(app, 'main')
    main.setAttribute('id', contentId); main.setAttribute('tabindex', '-1')
    main.setAttribute('data-focus', 'main')
    if (s.loaded) {
      const fast = append(main, 'section', 'card'); fast.setAttribute('data-kost-del', 'hurtig')
      if (!nytKort) append(fast, 'h2', '', 'Log hurtigt')
      const templateState = s.mealTemplates
      // One shared limit across sources, using the controller's existing identity.
      // Keep every remaining choice reachable without adding duplicate log buttons.
      const quickKeys = new Set(), choices = []
      for (const [title, items, prefix] of [
        ['Gentag i går', s.yesterday, 'yesterday'],
        ['Favoritter', s.favorites, 'fav'],
        ['Seneste måltider', s.recent, 'recent'],
      ].filter(() => !nytKort)) items.forEach((meal, i) => {
        const key = mealKey(meal)
        if (quickKeys.has(key)) return
        quickKeys.add(key); choices.push({ title, meal, prefix, i })
      })
      const quick = (parent, items) => {
        let section, previousPrefix
        for (const { title, meal, prefix, i } of items) {
          if (prefix !== previousPrefix) {
            section = append(parent, 'section', 'space'); append(section, 'h2', '', title)
            previousPrefix = prefix
          }
          const row = append(section, 'div', 'space stack')
          const label = prefix === 'yesterday' ? 'Log igen: ' : prefix === 'recent' ? 'Gentag dette måltid: ' : 'Log '
          const b = button(row, label + meal.meal, () => action(meal), s.pending)
          b.setAttribute('data-focus', prefix + '-log-' + i)
        }
      }
      quick(fast, choices.slice(0, 3))
      if (choices.length > 3) {
        const more = append(fast, 'details', 'space'); more.setAttribute('data-focus', 'more-meals')
        append(more, 'summary', '', 'Flere måltider').setAttribute('data-focus', 'more-meals-summary')
        quick(more, choices.slice(3))
      }
      const availableTemplates = (templateState?.templates || []).filter(item => !quickKeys.has(mealKey(item.meal)))
      const templates = node('details', 'space')
      templates.setAttribute('data-focus', 'templates')
      const templateSummary = append(templates, 'summary')
      templateSummary.setAttribute('data-focus', 'templates-summary')
      append(templateSummary, 'h2', '', 'Skabeloner')
      for (const [i, item] of availableTemplates.entries()) {
        const b = button(templates, 'Log skabelon: ' + item.name, () => controller.logTemplate(item.id, intent()), s.pending)
        b.setAttribute('data-focus', 'template-log-' + i)
      }
      for (const [index, item] of (templateState?.templates || []).entries()) {
        if (item.source === 'database') continue
        if (!ingredientDrafts.has(item.id)) ingredientDrafts.set(item.id, { ingredients: structuredClone(item.ingredients || []) })
        templates.append(templateIngredientEditor(doc, item, ingredientDrafts.get(item.id), {
          disabled: s.pending, focusKey: `template-ingredients-${index}`,
          onSave: ingredients => {
            const draft = ingredientDrafts.get(item.id)
            ingredientDrafts.delete(item.id)
            if (!controller.setTemplateIngredients(item.id, ingredients)) ingredientDrafts.set(item.id, draft)
            draw()
          },
        }))
      }
      if (templateState?.suggestions.length) {
        const suggestions = append(templates, 'details', 'space')
        suggestions.setAttribute('data-focus', 'template-suggestions')
        append(suggestions, 'summary', '', 'Forslag fra ofte loggede måltider').setAttribute('data-focus', 'template-suggestions-summary')
        for (const [i, item] of templateState.suggestions.entries()) {
          const b = button(suggestions, 'Gem skabelon: ' + item.name, () => controller.acceptTemplate(item.id), s.pending)
          b.setAttribute('data-focus', 'template-accept-' + i)
        }
      }
      if (templateState?.error) { const p = append(fast, 'p', 'space', templateState.error); p.setAttribute('role', 'alert') }
      // 4288: nyt måltid (egne tal og fødevarer) logges kun i Kost i dag.
      const details = append(nytKort ? node('div') : fast, 'details', 'space'); details.setAttribute('data-focus', 'log-form')
      details.open = manualOpen
      append(details, 'summary', '', 'Notér et måltid').setAttribute('data-focus', 'log-form-summary')
      const inner = append(details, 'div')
      const form = append(inner, 'form', 'stack')
      // Own all validation so native required-field blocking cannot hide the
      // other missing nutrients. Updating feedback does not replace inputs.
      form.noValidate = true
      const inputs = new Map()
      const feedback = node('p', 'small')
      const feedbackId = contentId + '-manual-feedback'
      feedback.setAttribute('id', feedbackId)
      feedback.setAttribute('data-focus', 'manual-feedback')
      feedback.setAttribute('role', 'status'); feedback.setAttribute('aria-live', 'polite')
      const validate = () => {
        const errors = manualDraftErrors(manual)
        const missing = errors.filter(e => e.missing).map(e => e.label)
        const invalid = errors.filter(e => !e.missing).map(e => e.label)
        feedback.textContent = [missing.length ? 'Mangler: ' + missing.join(', ') + '.' : '',
          invalid.length ? 'Angiv gyldige værdier: ' + invalid.join(', ') + '.' : ''].filter(Boolean).join(' ')
        for (const [k, input] of inputs) {
          const error = errors.some(e => e.key === k)
          input.setAttribute('aria-invalid', String(manualAttempted && error))
          input.setAttribute('aria-describedby', error ? feedbackId : '')
        }
        return errors
      }
      for (const [k, label] of manualFields) {
        const input = field(form, label, manual[k] ?? '', v => {
          if (destroyed || controller.snapshot().pending || !inHost(form)) return
          manual[k] = v; validate()
        })
        input.disabled = s.pending
        if (k === 'meal') input.inputMode = 'text'
        inputs.set(k, input)
      }
      append(form, 'p', 'small muted', 'Angiv kendte værdier. Brug 0 kun når værdien er kendt som nul.')
      form.append(feedback); validate()
      const save = button(form, s.pending ? 'Gemmer…' : 'Gem måltid', () => {}, s.pending); save.className += ' cta-primary'; save.type = 'submit'; save.setAttribute('data-focus', 'save')
      form.addEventListener('submit', async e => {
        e.preventDefault()
        if (destroyed || controller.snapshot().pending || !inHost(form)) return
        manualAttempted = true
        const errors = validate()
        if (errors.length) { inputs.get(errors[0].key).focus(); return }
        if (await action({ ...manual }) && !destroyed) { manual = {}; manualAttempted = false; draw() }
      })
      // 4288: Frida-valget bliver (også med Kost i dag øverst); fødevarerne søges så under Nyt måltid i Kost i dag.
      if (isToday && s.fridaLog?.writable) {
        const group = append(nytKort ? fast : inner, 'div', 'stack space')
        if (s.fridaLog.status !== 'enabled') {
          const enable = button(group, s.fridaLog.status === 'loading' ? 'Henter Frida-fødevarer…'
            : s.fridaLog.status === 'error' ? 'Prøv Frida-fødevarer igen' : 'Brug Frida-fødevarer i loggen', () => {
            if (!inHost(enable) || !fridaVisible() || controller.snapshot().pending) return
            void controller.enableFridaFoods(fridaVisible)
          }, s.pending || s.fridaLog.status === 'loading')
          enable.setAttribute('data-focus', 'enable-frida-log')
        }
        if (s.fridaLog.message) {
          const status = append(group, 'p', 'small muted', s.fridaLog.message)
          status.setAttribute('data-focus', 'frida-log-status')
          status.setAttribute('role', s.fridaLog.status === 'error' ? 'alert' : 'status')
          status.setAttribute('aria-live', 'polite')
        }
        if (s.fridaLog.status === 'enabled' && s.extendedFridaLog) {
          const extra = s.extendedFridaLog
          if (extra.status !== 'enabled') {
            // Capability belongs to this mounted root, even if the same host is reused.
            const canExtend = () => fridaVisible() && [...host.querySelectorAll('[data-focus]')]
              .some(n => n.getAttribute('data-focus') === 'main' && n.getAttribute('id') === contentId)
            const enable = button(group, extra.status === 'loading' ? 'Henter 80 flere Frida-fødevarer…'
              : extra.status === 'error' ? 'Prøv 80 flere Frida-fødevarer igen' : 'Tilføj 80 flere Frida-fødevarer', () => {
              if (!inHost(enable) || !canExtend() || controller.snapshot().pending) return
              void controller.enableExtendedFridaFoods(canExtend)
            }, s.pending || extra.status === 'loading')
            enable.style.minHeight = '44px'
            enable.setAttribute('data-focus', 'enable-extended-frida-log')
          }
          if (extra.message) {
            const status = append(group, 'p', 'small muted', extra.message)
            status.setAttribute('data-focus', 'extended-frida-log-status')
            status.setAttribute('role', extra.status === 'error' ? 'alert' : 'status')
            status.setAttribute('aria-live', 'polite')
          }
        }
        append(group, 'p', 'small muted', 'Frida-referenceværdier beregner kcal og makroer. Kostloggen gemmer makroer; valget registrerer ikke indtag af mikronæringsstoffer eller dokumenteret behovsdækning.')
      }
      if (s.foods.length && !nytKort) {
        const foodForm = append(inner, 'form', 'stack space')
        if (selection === null) selection = foodIdentity(s.foods[0])
        const choices = foodChoices(s.foods, foodQuery, selection)
        // Retained controls must never mutate a newer render or athlete/day.
        const livePortion = () => {
          if (destroyed || ![...host.querySelectorAll('form')].includes(foodForm)) return false
          const current = controller.snapshot()
          if (current.fridaLog?.status !== 'off' && !fridaVisible()) return false
          return current.loaded && !current.pending && current.athleteId === s.athleteId && current.date === s.date
        }
        const searchLabel = append(foodForm, 'label', '', 'Søg i fødevarer')
        const search = append(searchLabel, 'input')
        search.type = 'search'; search.value = foodQuery; search.disabled = s.pending
        search.setAttribute('data-focus', 'food-search')
        search.setAttribute('aria-controls', contentId + '-foods')
        search.setAttribute('aria-describedby', contentId + '-food-search-status')
        search.addEventListener('input', e => {
          if (!livePortion()) return
          foodQuery = e.target.value; draw()
        })
        button(foodForm, 'Ryd søgning', () => {
          if (!livePortion()) return
          foodQuery = ''; draw(); focusControl('food-search')
        }, s.pending || !foodQuery).setAttribute('data-focus', 'clear-food-search')
        append(foodForm, 'p', 'small muted', 'Søg i det kendte fødevarekatalog. Vælg en fødevare, og log selv din portion.')
        const status = append(foodForm, 'p', 'small muted', choices.matches.length
          ? choices.matches.length + ' fødevarer matcher søgningen.' + (choices.pinned ? ' Dit valgte produkt vises også.' : '')
          : 'Ingen fødevarer matcher søgningen. Ryd søgningen eller søg igen for at logge.')
        status.setAttribute('id', contentId + '-food-search-status')
        status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite')
        const foodLabel = append(foodForm, 'label', '', 'Fødevare')
        const select = append(foodLabel, 'select')
        select.setAttribute('id', contentId + '-foods'); select.disabled = s.pending
        select.setAttribute('data-focus', 'food-choice')
        if (choices.selectedIndex < 0) {
          const opt = append(select, 'option', '', 'Vælg en fødevare igen'); opt.value = ''; opt.disabled = true
          append(foodForm, 'p', 'small muted', 'Det valgte produkt er ændret eller ikke entydigt i kataloget. Vælg en fødevare igen.')
        }
        choices.indices.forEach(i => {
          const reference = controller.foodReference?.(i)
          const label = s.foods[i].name + ownFoodLabel(s.foods[i]) + (reference ? ' · Frida-reference (' + reference.id + ')' : '')
          const opt = append(select, 'option', '', label + (choices.pinned && i === choices.selectedIndex ? ' (valgt · uden for søgningen)' : ''))
          opt.value = String(i)
        })
        select.value = choices.selectedIndex < 0 ? '' : String(choices.selectedIndex)
        select.addEventListener('change', e => {
          if (!livePortion() || !choices.indices.some(i => String(i) === e.target.value)) return
          const index = Number(e.target.value), chosen = s.foods[index]
          if (foodIdentity(chosen) === selection && choices.selectedIndex >= 0) return
          const identity = foodIdentity(chosen)
          const current = foodChoices(controller.snapshot().foods, foodQuery, identity)
          if (current.selectedIndex < 0) return
          selection = identity; unit = '0'; amount = String(controller.foodAmount(current.selectedIndex)); draw()
        })
        const food = s.foods[choices.selectedIndex]
        const reference = controller.foodReference?.(choices.selectedIndex)
        let preview
        const showPortion = () => {
          if (!preview) return
          const value = foodPortion(food, amount, Number(unit))
          preview.textContent = value
            ? `${value.kcal} kcal · ${value.protein} g protein · ${value.carb} g kulhydrat · ${value.fat} g fedt`
            : 'Angiv en gyldig mængde med kendte makroværdier.'
        }
        if (reference) {
          const source = append(foodForm, 'details', 'small space')
          source.setAttribute('data-focus', 'frida-source-' + reference.id)
          append(source, 'summary', '', 'Kilde til valgt Frida-fødevare').setAttribute('data-focus', 'frida-source-summary')
          for (const text of [reference.id, reference.name, reference.preparation, reference.citation, reference.verification,
            'Pr. 100 g spiselig del i den navngivne tilstand. Referencegennemsnit, ikke eksakt mærkevare eller individuel måling. Ingen omregning til rå indkøbsvægt.'])
            append(source, 'p', 'small muted', text)
          if (s.extendedFridaLog?.status === 'enabled' && choices.selectedIndex >= s.foods.length - 80) {
            const per100 = append(source, 'p', 'small',
              `Pr. 100 g: ${food.kcal100} kcal · ${food.protein100} g protein · ${food.carb100} g kulhydrat · ${food.fat100} g fedt`)
            per100.setAttribute('data-focus', 'extended-frida-per100')
          }
          preview = append(foodForm, 'p', 'small')
          preview.setAttribute('data-focus', 'frida-portion-values'); preview.setAttribute('role', 'status')
          showPortion()
        }
        const blocked = s.pending || choices.selectedIndex < 0 || !choices.matches.length
        field(foodForm, 'Mængde', amount, v => { if (livePortion() && !blocked) { amount = v; showPortion() } }).disabled = blocked
        const unitLabel = append(foodForm, 'label', '', 'Enhed'), unitSelect = append(unitLabel, 'select')
        unitSelect.disabled = blocked
        unitSelect.setAttribute('data-focus', 'unit-choice')
        unitsForFood(food).forEach((u, i) => { const opt = append(unitSelect, 'option', '', u.label); opt.value = String(i) })
        unitSelect.value = unit; unitSelect.addEventListener('change', e => { if (livePortion() && !blocked) { unit = e.target.value; draw() } })
        const steps = append(foodForm, 'div', 'gram-steps')
        steps.setAttribute('role', 'group'); steps.setAttribute('aria-label', 'Justér mængde i gram')
        for (const step of [10, 50, 100]) for (const delta of [-step, step]) {
          const b = button(steps, (delta > 0 ? '+' : '−') + step + ' g', () => {
            if (!livePortion() || blocked) return
            const n = parseInputNumber(amount), u = unitsForFood(food)[Number(unit)]
            if (!(n > 0) || !u) return
            const grams = Math.max(1, Math.round((n * u.grams + delta) * 1000) / 1000)
            if (!Number.isFinite(grams)) return
            amount = String(grams); unit = '0'; draw()
          }, blocked)
          b.setAttribute('data-focus', 'gram-step-' + delta)
          b.setAttribute('aria-label', (delta > 0 ? 'Tilføj ' : 'Træk ') + step + ' gram' + (delta < 0 ? ' fra' : ''))
        }
        append(foodForm, 'p', 'small muted', 'Gramknapperne justerer mængden. Log portion gemmer måltidet.')
        if (s.portionError) { const p = append(foodForm, 'p', 'small', s.portionError); p.setAttribute('role', 'alert') }
        const add = button(foodForm, 'Log portion', () => {}, blocked); add.className += ' cta-primary'; add.type = 'submit'
        add.setAttribute('data-focus', 'log-portion')
        foodForm.addEventListener('submit', e => {
          e.preventDefault()
          if (!livePortion() || blocked) return
          const current = foodChoices(controller.snapshot().foods, foodQuery, selection)
          if (current.selectedIndex < 0 || !current.matches.length) return
          return controller.logFood(current.selectedIndex, amount, Number(unit), intent())
        })
      }
      if (templateState?.templates.length || templateState?.suggestions.length) fast.append(templates)
      if (nytKort && !fast.children.length) fast.remove()
    }
    const weightStatus = weightProps.weightStatus
    const weightReady = weightStatus?.athleteId === s.athleteId && weightStatus.state === 'ready'
    const weightReadError = weightStatus?.athleteId === s.athleteId && weightStatus.state === 'error'
    const weightLoading = weightStatus?.athleteId === s.athleteId && weightStatus.state === 'loading'
    const weightEmpty = weightReady && Array.isArray(weightProps.weightLogs) && weightProps.weightLogs.length === 0
    const summary = weightSummary(weightReady ? weightProps.weightLogs : [], s.athleteId, s.date)
    const weightConnected = !nytKort && isToday && typeof weightProps.logWeight === 'function' && typeof weightProps.onWeightInput === 'function'
    const weighing = node('section', 'card'); weighing.setAttribute('data-kost-del', 'vaegt')
    // 2858: med det nye Kost i dag øverst (kompakt, i dag) skjules overskrift og målkort. 4288: Din vægt står så kun i Kost i dag.
    if (!nytKort && (summary.latest || weightReady || weightLoading || weightReadError || weightConnected || weightError)) {
      main.append(weighing)
      append(weighing, 'h2', '', 'Din vægt')
    }
    // Marc 3. nov.: dansk dato i stedet for ISO, og kun én tom-tekst, når der ingen vejninger er.
    const dag = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso)); return m ? `${Number(m[3])}. ${['jan.', 'feb.', 'mar.', 'apr.', 'maj', 'jun.', 'jul.', 'aug.', 'sep.', 'okt.', 'nov.', 'dec.'][Number(m[2]) - 1]}` : String(iso) }
    weighing.setAttribute('aria-busy', String(weightLoading || weightReadPending))
    if (weightLoading) {
      const p = append(weighing, 'p', 'muted space', readText.weightLoading)
      p.setAttribute('role', 'status'); p.setAttribute('aria-live', 'polite')
    }
    if (summary.latest || weightEmpty) append(weighing, 'p', 'muted space', summary.latest
      ? `Seneste vægt: ${displayNumber(summary.latest.weight)} kg · ${dag(summary.latest.date)}` : 'Ingen vejninger endnu')
    if (weightReady && !summary.latest && !weightEmpty) append(weighing, 'p', 'muted space', 'Ingen vejninger at vise for den valgte dag.')
    if (weightReadError) {
      const p = append(weighing, 'p', 'space', readText.weightError); p.setAttribute('role', 'alert')
      const retry = weightProps.retryWeight
      if (typeof retry === 'function') {
        const b = button(weighing, weightReadPending ? readText.pending : readText.retry, async () => {
          if (destroyed || weightReadPending || weightProps.weightStatus !== weightStatus || weightProps.retryWeight !== retry) return
          weightReadPending = true; draw()
          try { await retry() }
          catch { /* The owner retains the read error; the button permits another attempt. */ }
          finally { weightReadPending = false; draw() }
        }, weightReadPending)
        b.setAttribute('data-focus', 'retry-weight')
      }
    }
    if (summary.latest) append(weighing, 'p', 'muted', summary.average !== null
      ? `Ugegennemsnit: ${displayNumber(summary.average)} kg · ${summary.days} ${antalOrd(summary.days, 'vejedag', 'vejedage')} (seneste 7 dage)`
      : 'Ingen vejninger de seneste 7 dage')
    if (summary.comparison !== null) append(weighing, 'p', 'muted', summary.comparison)
    if (weightConnected) {
      const form = append(weighing, 'form', 'stack space')
      const input = field(form, 'Vægt (kg)', weightProps.weightInput ?? '', value => {
        weightProps = { ...weightProps, weightInput: value }
        weightProps.onWeightInput(value)
      })
      input.disabled = weightPending || weightProps.savingWeight === true
      const save = button(form, input.disabled ? 'Gemmer vægt…' : weightAsk && weightAsk === String(weightProps.weightInput) ? VAEGT_SPOERG_TEKST : 'Gem vægt', () => {}, input.disabled)
      save.className += ' cta-primary'; save.type = 'submit'; save.setAttribute('data-focus', 'save-weight')
      form.addEventListener('submit', async e => {
        e.preventDefault()
        if (destroyed || weightPending || weightProps.savingWeight === true || s.date !== calendarDay(clock())) return
        const value = parseInputNumber(weightProps.weightInput)
        if (!(value > 0)) { weightError = 'Angiv en gyldig vægt over 0 kg.'; draw(); return }
        // Ordre 3234: under 30 eller over 250 kg gemmes ikke; over 3 kg fra sidste vejning spørges ét tryk ("Gem alligevel?").
        const vurdering = vaegtVurdering(value, sidsteVaegt(weightProps.weightLogs, s.date))
        if (vurdering === 'tjek') { weightAsk = ''; weightError = `${VAEGT_TJEK_TEKST}. Vægten skal være mellem 30 og 250 kg.`; draw(); return }
        if (vurdering === 'spoerg' && weightAsk !== String(weightProps.weightInput)) {
          weightAsk = String(weightProps.weightInput); weightError = `${displayNumber(value)} kg er langt fra sidst. ${VAEGT_SPOERG_TEKST}`; draw(); return
        }
        weightAsk = ''
        weightPending = true; weightError = ''; draw()
        try {
          // Existing logWeight is zero-argument and returns void, even on failure.
          // The owner controls feedback, input clearing and refreshed weight rows.
          await weightProps.logWeight()
        } catch { weightError = 'Vægten blev ikke gemt. Prøv igen.' }
        finally { weightPending = false; draw() }
      })
    }
    if (weightError) { const p = append(weighing, 'p', 'space', weightError); p.setAttribute('role', 'alert') }
    const top = nytKort ? node('div') : main
    const intro = append(top, 'div', 'intro'); intro.setAttribute('data-kost-del', 'intro')
    // Marc 3. nov.: datoen staar allerede i topbjaelken.
    append(intro, 'p', 'eyebrow', isToday ? 'Kost i dag' : 'Kost · den valgte dag')
    append(intro, 'h1', '', isToday ? 'Dit næste måltid' : 'Din kostdagbog')
    append(intro, 'p', 'muted', 'Brug dine mål uden at logge. Dagbogen er valgfri.')
    const hero = append(top, 'section', 'card hero'); hero.setAttribute('data-kost-del', 'maal')
    const planReference = s.targetReference?.source === 'approved-plan'
    append(hero, 'h2', '', isToday ? (planReference ? 'Dagens plan' : 'Dagens mål') : 'Mål for den valgte dag')
    append(hero, 'p', 'muted', planReference ? 'Aktiv plans indhold · godkendte portioner.' : 'Profilens mål.')
    if (['idle', 'loading'].includes(s.targetReference?.state)) append(hero, 'p', 'small muted', 'Dagsplanen hentes. Målgrundlaget opdateres, når læsningen er bekræftet.')
    if (['load-error', 'unavailable', 'disposed'].includes(s.targetReference?.state)) append(hero, 'p', 'small muted',
      planReference ? 'Planen kunne ikke genlæses. Senest bekræftede indhold vises.' : 'Planreferencen er ikke tilgængelig. Profilens mål vises, hvis de er angivet.')
    const advice = startAdvice(s.targets)
    // Display approved content including zero; advice/progress still require a positive goal.
    const content = planReference ? s.targets : advice
    if (Number.isFinite(content.kcal)) append(hero, 'p', 'space', `Energi: ${displayNumber(content.kcal)} kcal`)
    if (Number.isFinite(content.protein)) append(hero, 'p', 'space', `Protein: ${displayNumber(content.protein)} g`)
    if (advice.tips.length) {
      const help = append(hero, 'details', 'space'); help.setAttribute('data-focus', 'general-meal-help')
      append(help, 'summary', '', 'Generel hjælp til måltider').setAttribute('data-focus', 'general-meal-help-summary')
      append(help, 'p', 'muted', 'Et generelt eksempel, som du kan tilpasse med din coach. Det er ikke en individuel måltidsplan.')
      const tips = append(help, 'ul', 'list')
      advice.tips.forEach(tip => append(tips, 'li', '', tip))
    }
    if ((!Number.isFinite(content.kcal) || !Number.isFinite(content.protein)) && typeof onCoach !== 'function') append(hero, 'p', 'muted space', 'Aftal dine kostmål med din coach.')
    if (typeof onCoach === 'function') button(hero, 'Tal med din coach', onCoach).setAttribute('data-focus', 'coach')
    // Keep feedback outside the fold, including failures from meal actions.
    const diary = node('details', 'card')
    diary.setAttribute('data-focus', 'diary')
    const diarySummary = append(diary, 'summary')
    diarySummary.setAttribute('data-focus', 'diary-summary')
    // 4288: dagbogens Ret og Fjern står i Kost i dag (Logget i dag); her samles dagens måltider til favorit eller skabelon.
    append(s.loaded ? diarySummary : main, 'h2', s.loaded ? '' : 'section-head', nytKort ? 'Saml dagens måltider' : isToday ? 'Dagens dagbog' : 'Dagbog for den valgte dag')
    const status = append(main, 'p', 'space', s.phase === 'load-error' ? readText.diaryError : s.message)
    status.setAttribute('role', s.phase.endsWith('error') ? 'alert' : 'status')
    status.setAttribute('aria-live', 'polite')
    main.setAttribute('aria-busy', String(s.pending || s.phase === 'loading'))
    if (s.phase === 'idle' || s.phase === 'loading') append(main, 'p', 'muted', readText.diaryLoading)
    if (s.phase === 'load-error') button(main, readText.retry, () => controller.load()).setAttribute('data-focus', 'retry-diary')
    if (s.loaded) {
      // Marc 3. nov.: uden maaltider stod "Ingen maaltider registreret i dag." to gange;
      // fordelingen vises kun, naar der er noget at fordele (dagbogen siger det tomme).
      const knownProtein = mealProtein(s.logs).filter(meal => meal.protein !== null)
      if (knownProtein.length) {
        const distribution = append(diary, 'section', 'space')
        append(distribution, 'h3', '', 'Protein pr. måltid')
        const list = append(distribution, 'ul', 'list')
        for (const meal of knownProtein) append(list, 'li', '', `${meal.meal}: ${displayNumber(meal.protein)} g protein`)
      }
      const ul = append(diary, 'ul', 'list')
      if (s.needsRefresh) {
        append(diary, 'p', 'muted', 'Hent dagbogen igen for at kunne rette eller fjerne det nye måltid.')
        button(diary, readText.retry, () => controller.load(), s.pending).setAttribute('data-focus', 'refresh-diary')
      }
      if (!s.logs.length) append(ul, 'li', 'muted', isToday ? 'Ingen måltider registreret i dag.' : 'Ingen måltider registreret den valgte dag.')
      for (const [index, row] of s.logs.entries()) {
        const li = append(ul, 'li')
        const label = mealLabel(row.meal)
        const partLabel = append(li, 'label', 'meal-part')
        const part = append(partLabel, 'input')
        part.type = 'checkbox'; part.checked = s.selectedParts.includes(index); part.disabled = s.pending
        part.setAttribute('aria-label', 'Vælg del ' + (index + 1) + ': ' + label)
        part.setAttribute('data-focus', 'meal-part-' + index)
        part.addEventListener('change', () => controller.toggleMealPart(index))
        append(partLabel, 'span', '', 'Vælg til eget måltid')
        append(li, 'strong', '', label)
        append(li, 'small', '', mealNutritionText(row))
        if (s.mealTemplates?.diaryIds.includes(row.id)) {
          const saveTemplate = button(li, 'Gem som skabelon: ' + label, () => {
            if (destroyed || !inHost(saveTemplate)) return
            controller.saveMealAsTemplate(row.id)
          }, s.pending)
          saveTemplate.setAttribute('data-focus', 'save-template-' + row.id)
          if (s.templateSave?.rowId === row.id) {
            const feedback = append(li, 'p', 'small space', s.templateSave.message)
            feedback.setAttribute('role', s.templateSave.status === 'error' ? 'alert' : 'status')
            feedback.setAttribute('aria-live', 'polite')
          }
        }
        if (!nytKort && s.editableIds?.includes(row.id)) {
          const edit = button(li, 'Ret måltid: ' + label, () => {
            if (destroyed || controller.snapshot().pending) return
            editing = { id: row.id, intent: intent(), meal: row.meal,
              ...Object.fromEntries(['kcal', 'protein', 'carb', 'fat'].map(k => [k, row[k] ?? ''])) }
            removing = null; draw()
            focusControl('edit-Måltid')
          }, s.pending)
          edit.setAttribute('data-focus', 'edit-' + row.id)
        }
        if (!nytKort && s.removableIds?.includes(row.id)) {
          const remove = button(li, 'Fjern måltid: ' + label, () => {
            if (destroyed || controller.snapshot().pending) return
            removing = { id: row.id, intent: intent() }; editing = null; draw()
            focusControl('cancel-remove')
          }, s.pending)
          remove.setAttribute('data-focus', 'remove-' + row.id)
        }
        if (editing?.id === row.id && s.editableIds?.includes(row.id)) {
          const draft = editing, form = append(li, 'form', 'stack space')
          form.setAttribute('aria-label', 'Ret måltid: ' + label)
          for (const [k, label] of [['meal', 'Måltid'], ['kcal', 'Energi (kcal)'], ['protein', 'Protein (g)'], ['carb', 'Kulhydrat (g)'], ['fat', 'Fedt (g)']]) {
            const input = field(form, label, draft[k], v => { draft[k] = v })
            input.setAttribute('data-focus', 'edit-' + label); input.disabled = s.pending
          }
          append(form, 'p', 'small muted', 'Angiv kendte værdier. Brug 0 kun når værdien er kendt som nul.')
          const save = button(form, 'Gem ændring', () => {}, s.pending); save.className += ' cta-primary'; save.type = 'submit'
          save.setAttribute('data-focus', 'save-edit')
          button(form, 'Annuller rettelse', () => { editing = null; draw() }, s.pending).setAttribute('data-focus', 'cancel-edit')
          form.addEventListener('submit', async e => {
            e.preventDefault()
            if (destroyed || editing !== draft) return
            if (await controller.update(draft.id, { ...draft }, draft.intent)) {
              const ownedFocus = inHost(doc.activeElement)
              editing = null; draw()
              if (ownedFocus) focusControl('edit-' + row.id)
            }
          })
        }
        if (removing?.id === row.id && s.removableIds?.includes(row.id)) {
          const confirmation = removing, group = append(li, 'div', 'stack space')
          append(group, 'p', '', 'Vil du fjerne måltidet ' + label + '?')
          button(group, 'Ja, fjern måltid', async () => {
            if (destroyed || removing !== confirmation) return
            if (await controller.remove(row.id, confirmation.intent, true)) { removing = null; draw() }
          }, s.pending).setAttribute('data-focus', 'confirm-remove')
          const cancel = button(group, 'Behold måltid', () => {
            removing = null; draw()
            focusControl('remove-' + row.id)
          }, s.pending)
          cancel.setAttribute('data-focus', 'cancel-remove')
        }
      }
      if (s.logs.length >= 2) {
        const own = append(diary, 'form', 'card stack')
        own.setAttribute('aria-label', 'Gem eget måltid')
        append(own, 'h2', '', 'Gem eget måltid')
        append(own, 'p', 'muted', 'Vælg mindst to af dagens måltider og gem dem samlet i Favoritter.')
        append(own, 'p', '', s.selectedParts.length + ' dele valgt')
        const name = field(own, 'Navn på eget måltid', ownMealName, v => { ownMealName = v })
        name.inputMode = 'text'; name.maxLength = 60; name.disabled = s.pending
        const save = button(own, 'Gem i Favoritter', () => {}, s.pending || s.selectedParts.length < 2)
        save.className += ' cta-primary'; save.type = 'submit'; save.setAttribute('data-focus', 'save-own-meal')
        own.addEventListener('submit', e => {
          e.preventDefault()
          if (destroyed) return
          controller.saveOwnMeal(ownMealName)
        })
      }
      const remaining = remainingToday(s.totals, s.targets)
      const goals = node('section', 'card')
      if (s.totals && (s.logs.length || remaining)) main.append(goals)
      if (s.logs.length && s.totals) {
        append(goals, 'p', 'eyebrow', isToday ? 'Dagens registreringer og mål' : 'Registreringer og mål for den valgte dag')
        append(goals, 'h2', '', 'Registreret indtag')
        // 2858: dagens energi står allerede øverst i Kost i dag; her bliver kun protein.
        for (const [key, label, unitName] of [['kcal', 'Energi', 'kcal'], ['protein', 'Protein', 'g']].filter(([key]) => !(nytKort && key === 'kcal'))) {
          const target = s.targets[key] > 0 ? s.targets[key] : null
          append(goals, 'p', 'muted space', `${label}: ${displayNumber(s.totals[key])} ${unitName}`)
          if (target && s.totals && s.logs.length) {
            const progress = append(goals, 'progress'); progress.max = target; progress.value = Math.min(target, s.totals[key])
            progress.setAttribute('aria-label', label + (planReference ? ', registreret i forhold til aktiv plans indhold' : ', registreret i forhold til aftalt mål'))
          }
        }
        for (const [key, label] of [['carb', 'Kulhydrat'], ['fat', 'Fedt']]) {
          if (Number.isFinite(s.totals[key])) append(goals, 'p', 'muted space', `${label}: ${displayNumber(s.totals[key])} g`)
        }
      }
      // Med en godkendt plan viser kortet Dagens kostplan allerede samme linje (1659).
      if (remaining && !planReference) {
        const parts = []
        if (remaining.kcal !== null) parts.push(displayNumber(remaining.kcal) === '0' ? 'Energi nået' : `${displayNumber(remaining.kcal)} kcal`)
        if (remaining.protein !== null) parts.push(displayNumber(remaining.protein) === '0' ? 'Protein nået' : `${displayNumber(remaining.protein)} g protein`)
        append(goals, 'p', 'muted space', (isToday ? 'Tilbage i dag: ' : 'Tilbage til målet den valgte dag: ') + parts.join(' · '))
      }
      const evening = isToday ? eveningProtein(remaining, clock()) : null
      if (evening) append(goals, 'p', 'muted space', evening)
      if (s.logs.length && s.totals) append(goals, 'p', 'small muted space', 'Registreringer viser ikke nødvendigvis hele ' + (isToday ? 'dagens' : 'den valgte dags') + ' indtag. Ingen samlet kostvurdering.')
      // Intake and remaining goals stay reachable before the collapsed diary.
      main.append(diary)
      // Keep the existing library controls below the diary, without duplicate log buttons.
      const library = (title, items, prefix) => {
        if (!items.length) return
        const section = append(main, 'section', 'card'); append(section, 'h2', '', title)
        // Samme navn flere gange: kcal skiller rækkerne ad (ordre 2604).
        const names = items.map(item => item.meal)
        items.forEach((meal, i) => {
          const row = append(section, 'div', 'space stack')
          const favorite = s.favoriteKeys.includes(mealKey(meal))
          const name = names.filter(n => n === meal.meal).length > 1 && Number.isFinite(meal.kcal) ? meal.meal + ' · ' + displayNumber(meal.kcal) + ' kcal' : meal.meal
          const f = button(row, favorite ? 'Fjern favorit: ' + name : 'Gem favorit: ' + name, () => controller.toggleFavorite(meal), s.pending)
          f.setAttribute('aria-pressed', String(favorite))
          f.setAttribute('data-focus', prefix + '-favorite-' + i)
        })
      }
      library('Dine favoritter', s.favorites, 'fav')
      library('Måltidsbibliotek', s.recent.filter(meal => !s.favoriteKeys.includes(mealKey(meal))), 'recent')
      if (s.favoriteError) { const p = append(main, 'p', 'space', s.favoriteError); p.setAttribute('role', 'alert') }
      const weekly = append(main, 'section', 'card')
      // 2942: med Kost i dag øverst står Din uge først i Uge og indkøb (KostDayFrame); her kun Ugeplan.
      const uge = nytKort && dinUgeUdenfor === true ? null : dinUgeLinjer(s)
      if (uge) {
        append(weekly, 'h2', '', 'Din uge')
        append(weekly, 'p', 'muted space', uge.tekst)
        if (uge.trend) append(weekly, 'p', 'small muted space', uge.trend)
        if (uge.uger.length) {
          const list = append(weekly, 'ul', 'small muted space')
          list.setAttribute('data-focus', 'week-averages')
          uge.uger.forEach(text => append(list, 'li', '', text))
        }
      }
      const planInputs = controller.weekPlanInputs()
      const key = JSON.stringify({ ...planInputs, storage: undefined })
      if (!planHost || key !== planKey) {
        clearPlan(); planHost = node('div'); planKey = key
      }
      const plan = append(weekly, 'details', 'space')
      plan.setAttribute('data-focus', 'week-plan')
      append(plan, 'summary', '', 'Ugeplan').setAttribute('data-focus', 'week-plan-summary')
      plan.append(planHost)
      currentPlanFold = plan
      const openPlan = () => {
        if (destroyed || currentPlanFold !== plan || !plan.open || planMounted) return
        planMounted = true
        disposePlan = mountWeekPlan(planHost, { ...planInputs, clipboard })
      }
      plan.addEventListener('toggle', openPlan)
      if (openDetails.includes('week-plan')) { plan.open = true; openPlan() }
      // 4288: Se historik står i Kost i dag.
      const hb = nytKort ? null : button(main, 'Se historik', () => controller.toggleHistory(), s.pending)
      hb?.setAttribute('aria-expanded', String(s.history)); hb?.setAttribute('data-focus', 'history')
      if (s.history && !nytKort) {
        const section = append(main, 'section', 'card'); append(section, 'h2', '', 'Historik · seneste 30 dage')
        append(section, 'p', 'small muted', 'Sammenligning bruger profilens nuværende mål, ikke historiske planmål.')
        const days = historyDays(s.historyRows, s.profileTargets || s.targets)
        const macros = historyMacros(s.historyRows)
        const dateFormat = new Intl.DateTimeFormat('da-DK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
        if (!days.length) append(section, 'p', 'muted', 'Ingen registreringer i perioden.')
        for (const day of days) {
          const group = append(section, 'section', 'space')
          const heading = append(group, 'h3')
          const date = append(heading, 'time', '', dateFormat.format(new Date(day.date + 'T00:00:00Z')))
          date.setAttribute('datetime', day.date)
          append(group, 'p', 'muted', day.kcal === null || day.protein === null
            ? 'Næringsdata skal kontrolleres'
            : `${displayNumber(day.kcal)} kcal · ${displayNumber(day.protein)} g protein`)
          const dayMacros = macros.get(day.date)
          if (dayMacros && day.kcal !== null) {
            append(group, 'p', 'muted', dagHarAnslaaet(s.historyRows, day.date)
              ? `Kulhydrat ca. ${displayNumber(dayMacros.carb)} g · fedt ca. ${displayNumber(dayMacros.fat)} g (anslået)`
              : `Kulhydrat ${displayNumber(dayMacros.carb)} g · fedt ${displayNumber(dayMacros.fat)} g`)
              .setAttribute('data-focus', 'history-macros')
          }
          const reachedText = historyReachedText(day.reached)
          if (reachedText) {
            const status = append(group, 'p', 'small', reachedText)
            // Kost has one dark palette: gold when every known goal is reached, ink otherwise (both well above 4.5:1 on the surface).
            status.setAttribute('style', 'color:' + (reachedText === 'Mål nået' ? 'var(--gold)' : 'var(--ink)'))
            status.setAttribute('data-focus', 'history-reached')
          }
          const list = append(group, 'ul', 'list')
          s.historyRows.filter(row => row.date === day.date && !isDayReceipt(row)).forEach(row =>
            append(list, 'li', '', mealLabel(row.meal) + ' · ' + mealNutritionText(row)))
        }
      }
    }
    // 4288: Kost i dag har sin egen Fortryd.
    if (s.undo && !nytKort) {
      const undo = append(app, 'section', 'undo-bar')
      undo.setAttribute('role', 'status'); undo.setAttribute('aria-live', 'polite')
      append(undo, 'p', 'small', 'Gemt: ' + s.undo.meal + ' · Fortryd inden 5 sekunder')
      const b = button(undo, 'Fortryd', () => controller.undoLog(s.undo.token, intent()), s.pending)
      b.setAttribute('data-focus', 'undo-log')
    }
    if (!s.loaded) clearPlan()
    // Marc 3. nov. (keep it simple): overskriften foerst; vejningen bliver oeverst som bestilt i
    // APP-KOST-START1 ("vaegttrenden er det vigtigste tal"), derefter dagens maal og valgfri logning.
    const kids = [...main.children], del = n => n.getAttribute?.('data-kost-del')
    const first = ['intro', 'vaegt', 'maal', 'hurtig'].map(k => kids.find(n => del(n) === k)).filter(Boolean)
    main.replaceChildren(...first, ...kids.filter(n => !first.includes(n)))
    host.replaceChildren(app)
    for (const n of host.querySelectorAll('[data-focus]')) {
      const key = n.getAttribute('data-focus')
      if (n.tagName.toLowerCase() === 'details' && openDetails.includes(key)) n.open = true
    }
    // Restore folds before testing visibility. Never take focus from another host,
    // a detached view, or restore into a closed fold / disabled pending action.
    const targets = [...host.querySelectorAll('[data-focus]')]
    for (const key of focusKeys) {
      const target = targets.find(n => n.getAttribute('data-focus') === key)
      if (!canFocus(target)) continue
      target.focus({ preventScroll: true })
      if (key === focusKeys[0] && selectionRange && typeof target.setSelectionRange === 'function') target.setSelectionRange(...selectionRange)
      break
    }
  }
  const unsubscribe = controller.subscribe(draw)
  draw()
  controller.load()
  const cleanup = () => { destroyed = true; clearPlan(); unsubscribe(); controller.dispose(); host.replaceChildren() }
  // Update weight props without remounting the diary or losing a meal draft.
  cleanup.updateWeight = props => {
    if (destroyed) return
    weightProps = { ...weightProps, ...props }; draw()
  }
  // UI-only entry into this mount's existing form. No redraw, load, opt-in or
  // draft mutation. The optional outer fold must contain this exact host.
  cleanup.openFoodLog = outer => {
    const s = controller.snapshot()
    if (destroyed || !s.loaded || !s.fridaLog?.writable || s.pending
      || !['ready', 'saved', 'save-error'].includes(s.phase)
      || weightPending || weightProps.savingWeight === true || !fridaVisible()) return false
    const controls = [...host.querySelectorAll('[data-focus]')]
    const main = controls.find(n => n.getAttribute('data-focus') === 'main')
    if (main?.getAttribute('id') !== contentId || main.parentElement?.parentElement !== host) return false
    const fold = controls.find(n => n.getAttribute('data-focus') === 'log-form')
    const target = controls.find(n => n.getAttribute('data-focus') === 'food-search')
      || controls.find(n => n.getAttribute('data-focus') === 'field-Måltid')
    if (!fold || !target || !fold.contains(target) || target.disabled) return false
    if (outer && (outer.tagName.toLowerCase() !== 'details' || !outer.contains(host))) return false
    if (outer) outer.open = true
    fold.open = true
    manualOpen = true
    if (!canFocus(target)) return false
    target.focus()
    return true
  }
  return cleanup
}
