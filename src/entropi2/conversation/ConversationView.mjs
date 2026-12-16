import { antalOrd } from '../antalOrd.mjs'
import { ulaesteTalTraad } from '../coach/ulaesteTal.mjs'
import { taelCoachBeskeder } from '../coach/ulaesteEnTaelling.mjs'
import { feedbackText, videoLabels, videoSetLine, videoFilmet, videoSvarId, samleVideoSvar, conversationDate, messageText } from './conversationModel.mjs'
import { weeklyConversationSummary } from './uge/weeklyConversationSummary.mjs'
import { conversationWeek } from './conversationWeek.mjs'
import { ownQuickRepliesView } from './ownQuickRepliesView.mjs'
import { athleteQuestion, athleteAnswers, athleteVideoAcknowledged } from './athleteConversation.mjs'
import { athleteSharingView } from './athleteSharingView.mjs'
import { trackOf, sendKeyAction } from '../../dashboard/coachEnTraad.mjs'
import { gemOgNaesteKlar, efterSvar } from '../coach/gemOgNaeste.mjs'

const copenhagen = new Intl.DateTimeFormat('da-DK', {
  timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})
const danishDate = new Intl.DateTimeFormat('da-DK', {
  timeZone: 'Europe/Copenhagen', day: 'numeric', month: 'short',
})
const dateParts = date => Object.fromEntries(copenhagen.formatToParts(date).map(p => [p.type, p.value]))
const calendarDay = parts => Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day))

export function formatConversationTime(value, now = new Date()) {
  const date = conversationDate(value)
  if (!date) return ''
  const parts = dateParts(date), today = dateParts(now)
  // Compare Copenhagen calendar dates, not 24-hour durations across DST changes.
  const difference = calendarDay(today) - calendarDay(parts)
  const prefix = difference === 0 ? 'i dag' : difference === 86400000 ? 'i går' : danishDate.format(date)
  return `${prefix} ${parts.hour}:${parts.minute}`
}

// Explicit expansion is the view acknowledgement. No scroll read effects. For the coach, an
// unread message shown expanded after load is also an acknowledgement (ordre 1707).
export function mountConversation(root, controller, { enabled = false, now = () => new Date() } = {}) {
  if (enabled !== true) return () => {}
  const doc = root.ownerDocument, expanded = new Set(), autoSeen = new Set()
  let disposed = false, templateError = '', templates = [], composition = '', clearedTimedId = null
  const node = (tag, text) => { const el = doc.createElement(tag); if (text) el.textContent = text
    if (['button', 'select', 'textarea', 'input'].includes(tag)) Object.assign(el.style, {
      minHeight: '44px', maxWidth: '100%', boxSizing: 'border-box', border: '1px solid #59564c',
      borderRadius: '10px', padding: '12px 16px', background: '#1c1c18', color: '#edeae2',
      font: 'inherit',
    })
    return el }
  const button = (text, fn) => {
    const b = node('button', text); b.type = 'button'; b.style.minHeight = '44px'
    b.addEventListener('click', fn); return b
  }
  const title = node('h1', 'Samtale'), status = node('p'), list = node('ol'), compose = node('section')
  // Ordre 2035f: samme overskrift som Hjem (designretning A), ikke appens 36 px.
  Object.assign(title.style, { fontFamily: "'Playfair Display', Georgia, serif", fontSize: '28px', lineHeight: '1.15', fontWeight: '400', margin: '8px 0 16px' })
  status.setAttribute('role', 'status'); compose.setAttribute('aria-label', 'Skriv en besked')
  status.style.marginBottom = '12px'
  // Ordre 2890: ved rulning til svarfeltet standser det over atletens faste bundmenu (57 px plus safe-area, BundNav.jsx).
  compose.style.scrollMarginBottom = 'calc(72px + env(safe-area-inset-bottom, 0px))'
  // Keep list semantics without spending the message width on timeline numbers.
  list.setAttribute('role', 'list')
  Object.assign(list.style, { textAlign: 'left', paddingInlineStart: '0', listStyle: 'none' })
  const input = node('textarea'); input.value = ''; input.maxLength = 10000
  let latestState, letterBusy = false, letterRetry = false
  const letterStatus = node('p'); letterStatus.setAttribute('role', 'status')
  const letter = button('Lav udkast til ugebrev', async () => {
    if (disposed || letter.disabled || !latestState || latestState.draft.trim()) return
    const athleteId = latestState.athleteId
    letterBusy = true; letter.disabled = true
    letter.textContent = 'Henter ugebrev …'
    letterStatus.setAttribute('role', 'status'); letterStatus.textContent = 'Henter ugebrev og ugens grundlag …'
    try {
      const model = await controller.weeklyLetter()
      if (disposed) return
      const state = controller.snapshot()
      if (state.role !== 'coach' || state.athleteId !== athleteId || state.error || !state.loaded
        || state.loading || state.busy || state.operation?.status === 'error')
        throw Error('Samtalen er ændret. Opdatér og prøv igen.')
      if (state.draft.trim()) {
        letterStatus.textContent = 'Din tekst er bevaret. Tøm beskedfeltet, før du laver et nyt udkast.'
      } else if (model.state === 'ready') {
        if (controller.draft(model.text) === false) throw Error('Beskedfeltet er låst.')
        // Ordre 1886: kosten mod den godkendte kostplan nævnes kun, når den er med i udkastet.
        const kost = model.context?.some(c => c.id === 'nutrition')
        letterStatus.textContent = `${model.from} – ${model.asOf}. Udkastet bygger kun på registreret søvn, energi, motivation, stress og ømhed${kost ? ' samt måltidslog mod den godkendte kostplan' : ''}. Øvrige data er ukendte.${model.nutritionUnavailable ? ' Ugens kost kunne ikke hentes og er ikke med.' : ''} Redigér teksten, og tryk selv Send.`
        input.focus?.()
      } else if (model.state === 'empty') {
        letterStatus.textContent = 'Der er endnu ikke et sikkert grundlag for et ugebrev. Ingen kendte registreringer af søvn, energi, stress eller ømhed i de seneste 7 dage.'
      } else throw Error('Udkastet kunne ikke dannes.')
      letterRetry = false
    } catch {
      if (!disposed) {
        letterRetry = true
        letterStatus.setAttribute('role', 'alert')
        letterStatus.textContent = 'Udkastet kunne ikke dannes. Din tekst er bevaret. Prøv ugebrev igen.'
      }
    } finally {
      letterBusy = false
      if (!disposed) updateLetter(latestState)
    }
  })
  const letterTools = node('div')
  letterTools.append(letter, letterStatus)
  const updateLetter = state => {
    letter.textContent = letterBusy ? 'Henter ugebrev …' : letterRetry ? 'Prøv ugebrev igen' : 'Lav udkast til ugebrev'
    letter.disabled = Boolean(letterBusy || state.busy || state.loading || !state.loaded || state.error
      || state.operation?.status === 'error' || state.draft.trim())
    letter.title = state.draft.trim() ? 'Tøm beskedfeltet først. Din tekst bliver ikke overskrevet.' : ''
  }
  input.setAttribute('aria-label', 'Din besked'); input.style.width = '100%'; input.style.boxSizing = 'border-box'
  input.setAttribute('placeholder', 'Skriv en besked')
  // Marc 3. nov.: knapperne under beskedfeltet staar med luft imellem, ikke klistret sammen.
  const actions = node('div')
  Object.assign(actions.style, { display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '8px' })
  input.addEventListener('input', () => controller.draft(input.value))
  // Ordre 3928: coachen skriver i flere linjer; Enter laver ny linje, kun Ctrl/Cmd+Enter sender. Atletens felt er uændret.
  input.addEventListener('keydown', e => {
    if (latestState?.role !== 'coach' || sendKeyAction(e) !== 'send') return
    e.preventDefault()
    if (!send.disabled) controller.send()
  })
  const send = button('Send', () => controller.send()), retry = button('Prøv afsendelse igen', () => controller.retry())
  Object.assign(send.style, { background: '#d8b16b', color: '#141410' })
  // Ordre 3933: Gem og næste sender svaret og åbner næste atlet, der kræver coachen. Kun når rækken blev åbnet fra Kræver dig eller Beskeder.
  const ingenFlere = node('p', 'Ingen flere lige nu'); ingenFlere.setAttribute('role', 'status'); ingenFlere.hidden = true
  const gem = button('Gem og næste', async () => {
    if (disposed || gem.disabled) return
    const athleteId = latestState?.athleteId
    if (await controller.send() !== true || disposed) return
    if (efterSvar(athleteId) === 'ingen') ingenFlere.hidden = false
  })
  Object.assign(gem.style, { background: '#d8b16b', color: '#141410' })
  const reload = button('Hent igen', () => controller.refresh())
  // Ordre 2035f: sekundære veje som tekstlinks, så kun Send ligner en knap.
  const linkStyle = { background: 'transparent', border: '0', padding: '0', color: '#c8923a', textDecoration: 'underline', textUnderlineOffset: '3px', cursor: 'pointer', font: 'inherit' }
  Object.assign(reload.style, linkStyle, { display: 'block', marginBottom: '8px' })
  // Ordre 2850 (fund 13): video og delt sæt er ét valg, "Film et sæt"; videoknappen ligger i det foldede valg.
  const hasShare = typeof controller.shareSet === 'function'
  const upload = button(hasShare ? 'Åbn video' : 'Film et sæt', () => controller.upload())
  upload.title = 'Åbn videodeling fra passet og tilføj en kort note.'
  const sharing = hasShare ? athleteSharingView({ node, button, controller, upload }) : null
  const quick = node('div'), quickStatus = node('p')
  Object.assign(quick.style, { display: 'flex', flexWrap: 'wrap', gap: '8px' })
  const renderQuick = () => quick.replaceChildren(...templates.map(row => button(row.name, () => {
    if (disposed) return
    try {
      if (controller.selectTemplate) {
        if (!controller.selectTemplate(row.name)) return
        templates = controller.templates()
        renderQuick()
      } else controller.draft(row.text)
      input.focus?.()
    } catch (e) { quickStatus.textContent = e.message }
  })))
  const loadQuick = button('Standardsvar', () => {
    try { templates = controller.templates(); templateError = '' }
    catch (e) { templates = []; templateError = e.message }
    renderQuick()
    quickStatus.textContent = templateError || (templates.length ? 'Vælg et svar, ret teksten og tryk Send. Mest brugte vises først.' : 'Ingen svar endnu. Tryk Mine hurtigsvar og Nyt hurtigsvar for at gemme dine egne.')
  })
  Object.assign(loadQuick.style, { background: 'transparent', color: '#d8d4ca', border: '1px solid #3a3a36', borderRadius: '8px', padding: '0 14px' })
  const videoSelect = node('select'); videoSelect.setAttribute('aria-label', 'Video til tidsfeedback')
  videoSelect.value = ''
  const seconds = node('input'); seconds.type = 'number'; seconds.min = 0; seconds.max = 7199.99; seconds.step = '0.01'; seconds.value = ''
  seconds.setAttribute('aria-label', 'Tidspunkt i sekunder')
  const timed = button('Send tidsfeedback', () => controller.send({ analysisId: videoSelect.value,
    seconds: seconds.value.trim() ? Number(seconds.value) : NaN }))
  Object.assign(timed.style, { background: '#d8b16b', color: '#141410' })
  const coach = node('section'); coach.setAttribute('aria-label', 'Coachens svar')
  const ownReplies = ownQuickRepliesView({ node, button, controller, input })
  const timeFeedback = node('div')
  Object.assign(timeFeedback.style, { display: 'flex', flexWrap: 'wrap', gap: '8px' })
  timeFeedback.append(videoSelect, seconds, timed)
  coach.append(loadQuick, quickStatus, quick, ownReplies.root, timeFeedback)
  compose.append(input, send)
  // Ordre 2370 (fund 9): samme sidemargen som Hjem og Program (ingen ekstra 20 px ved siden af appens egen).
  Object.assign(root.style, { background: '#141410', color: '#edeae2', padding: '20px 0',
    fontFamily: "'IBM Plex Sans', Arial, sans-serif", lineHeight: '1.5', colorScheme: 'dark',
    maxWidth: '480px', textAlign: 'left', boxSizing: 'border-box', overflowWrap: 'anywhere' })
  let firstUnread = null
  const jump = button('Spring til første ulæste', () => {
    if (disposed || !firstUnread) return
    const reduceMotion = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
    firstUnread.scrollIntoView?.({ block: 'start', behavior: reduceMotion ? 'instant' : 'smooth' })
    firstUnread.focus?.({ preventScroll: true })
  })
  jump.hidden = true
  const write = button('Skriv til din coach', () => {
    if (disposed || write.hidden || write.disabled || input.disabled) return
    const reduceMotion = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
    input.focus?.({ preventScroll: true })
    input.scrollIntoView?.({ block: 'center', behavior: reduceMotion ? 'instant' : 'smooth' })
  })
  write.hidden = true
  Object.assign(write.style, linkStyle, { display: 'block', marginBottom: '8px' })
  // Ordre 2895 (2892 fund 6): coachens svarfelt ligger under hele tråden; linket øverst springer direkte til feltet.
  const toReply = button('Skriv svar ↓', () => {
    if (disposed || toReply.hidden || input.disabled) return
    const reduceMotion = doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true
    input.scrollIntoView?.({ block: 'center', behavior: reduceMotion ? 'instant' : 'smooth' })
    input.focus?.({ preventScroll: true })
  })
  toReply.hidden = true
  Object.assign(toReply.style, linkStyle, { display: 'none', marginBottom: '8px' })
  const week = node('div'), weekLine = node('p'), weekDetails = node('details')
  week.setAttribute('aria-label', 'Ugens samtale')
  const weekToggle = node('summary', 'Ugens detaljer'), weekCounts = node('p')
  weekToggle.style.minHeight = '44px'; weekToggle.style.cursor = 'pointer'
  weekDetails.open = false
  weekDetails.append(weekToggle, weekCounts)
  week.append(weekLine, weekDetails)
  root.replaceChildren(title, week, write, toReply, status, jump, reload, list, compose)
  const unsubscribe = controller.subscribe(state => {
    if (disposed) return
    latestState = state
    updateLetter(state)
    ownReplies.update(state)
    sharing?.update(state)
    // Only the coach's complete, scoped snapshot may produce week counters.
    week.hidden = true
    weekDetails.hidden = true
    weekCounts.textContent = ''
    weekLine.textContent = ''
    if (state.role === 'coach' && state.loaded && !state.loading && !state.error) {
      try {
        const counts = weeklyConversationSummary({ enabled: true, athleteId: state.athleteId,
          ...conversationWeek(now()),
          messages: state.thread.filter(item => item.kind === 'message').map(item => item.value),
          analyses: state.thread.filter(item => item.kind === 'video').map(item => item.value),
        })
        // Ordre 2857: nul i alle tal ved siden af ulaeste beskeder modsiger listen (de er ikke fra denne uge); skjul resuméet da.
        week.hidden = counts.totalMessages === 0 && counts.videoFeedback === 0
          && state.thread.some(item => item.unreadCoach)
        // Ordre 3993: ubesvaret regnes af samme funktion som ulæst og forsidens tal, så en besked ikke tælles to veje.
        const ubesvaret = taelCoachBeskeder(state.thread.filter(item => item.kind === 'message').map(item => item.value)).ubesvaret
        weekLine.textContent = `Denne uge · ${counts.totalMessages} ${antalOrd(counts.totalMessages, 'besked', 'beskeder')} · ${ubesvaret} ${antalOrd(ubesvaret, 'ubesvaret', 'ubesvarede')} · ${counts.videoFeedback} video-feedback`
        weekDetails.hidden = counts.totalMessages === 0 && counts.videoFeedback === 0
        if (!weekDetails.hidden)
          weekCounts.textContent = `${counts.athleteMessages} fra atleten · ${counts.coachMessages} fra coachen. Ubesvarede er atletbeskeder uden en senere coachbesked i ugen. Video-feedback tælles efter delingstidspunktet.`
      } catch { /* No trustworthy weekly basis: keep the optional summary hidden. */ }
    }
    if (weekDetails.hidden) weekDetails.open = false
    title.textContent = state.role === 'coach' ? 'Samtale med atleten' : 'Din coach'
    // Ordre 3934: coachens ulæste tæller kun det, der ikke har fået et senere coachsvar i tråden; tælleren følger Send.
    const lastCoachIndex = state.role === 'coach' ? state.thread.findLastIndex(item => item.kind === 'message' && item.value.sender_role === 'coach') : -1
    const unread = state.role === 'athlete' ? state.thread.filter(item => item.unreadAthlete).length : ulaesteTalTraad(state.thread).ialt
    // Marc 3. nov. (keep it simple): antallet ulaeste staar paa spring-knappen; statuslinjen siger kun det, der mangler.
    status.textContent = state.error || (state.loading || !state.loaded ? 'Henter samtalen…' : state.thread.length ? '' : 'Ingen beskeder endnu.')
    reload.textContent = state.loading ? 'Henter…' : 'Hent igen'
    // Ordre 2370: Hent igen er teknisk og vises kun, når noget gik galt.
    reload.hidden = !state.error; reload.style.display = reload.hidden ? 'none' : 'block'
    status.hidden = !status.textContent
    status.setAttribute('role', state.error ? 'alert' : 'status')
    input.value = state.draft
    const locked = state.busy || state.operation?.status === 'error'
    input.disabled = Boolean(locked); send.disabled = Boolean(locked || !state.draft.trim())
    const gemKlar = state.role === 'coach' && gemOgNaesteKlar(state.athleteId)
    gem.hidden = !gemKlar; gem.disabled = send.disabled
    if (state.draft.trim()) ingenFlere.hidden = true
    // Ordre 2370: feltet står lige under; det ekstra link var en tredje opfordring til at skrive.
    write.hidden = true; write.style.display = 'none'; write.disabled = input.disabled
    toReply.hidden = !(state.role === 'coach' && state.loaded && state.thread.length > 1); toReply.style.display = toReply.hidden ? 'none' : 'block'
    retry.hidden = state.operation?.status !== 'error'; retry.disabled = state.busy
    const traening = state.role === 'athlete' && state.skjulTraening !== true
    upload.hidden = !traening; coach.hidden = state.role !== 'coach'
    // Attach privileged tools and retry only when applicable; do not rely on CSS hiding.
    const nextComposition = `${state.role}:${retry.hidden}:${traening}:${gemKlar}`
    if (composition !== nextComposition) {
      composition = nextComposition
      actions.replaceChildren(send, ...(gemKlar ? [gem] : []), ...(retry.hidden ? [] : [retry]), ...(traening && !sharing ? [upload] : []), ingenFlere)
      compose.replaceChildren(...(state.role === 'coach' && controller.weeklyLetter ? [letterTools] : []),
        input, actions, ...(state.role === 'coach' ? [coach] : sharing && traening ? [sharing.root] : []))
    }
    loadQuick.disabled = Boolean(locked); timed.disabled = Boolean(locked || !state.draft.trim())
    if (state.operation?.status === 'sent' && state.operation.row.category === 'teknik'
      && state.operation.row.id !== clearedTimedId) {
      clearedTimedId = state.operation.row.id
      videoSelect.value = ''; seconds.value = ''
    }
    // Ordre 2370: deaktiveret Send har læsbar tekst på almindelig flade i stedet for en dæmpet gul knap.
    for (const primary of [send, gem, timed]) Object.assign(primary.style, primary.disabled
      ? { background: '#1c1c18', color: '#a8a498', opacity: '1', cursor: 'not-allowed' }
      : { background: '#d8b16b', color: '#141410', opacity: '1', cursor: 'pointer' })
    const selected = videoSelect.value
    videoSelect.replaceChildren(node('option', 'Vælg video'))
    videoSelect.children[0].value = ''
    const videoItems = state.thread.filter(item => item.kind === 'video')
    const labels = videoLabels(videoItems.map(item => item.value))
    videoItems.forEach((item, index) => {
      const option = node('option', labels[index]); option.value = item.value.id; videoSelect.append(option)
    })
    videoSelect.value = selected
    // Ordre 4151 (H rettelse 6): to klip med samme løft, tid og sæt skelnes i tråden som i Vælg video: "Video (2)".
    const videoSuffix = new Map(videoItems.map((v, i) => [v.key, (labels[i].match(/ \(\d+\)$/) || [''])[0]]))
    const isUnread = item => Boolean(state.role === 'athlete' ? item.unreadAthlete : item.unreadCoach && state.thread.indexOf(item) > lastCoachIndex)
    const question = state.role === 'athlete' && state.loaded && !state.loading && !state.error
      && typeof controller.answerQuestion === 'function' ? athleteQuestion(state.thread) : null
    // U2: tråden står altid efter tidspunkt, så et svar står under det, det svarer
    // på, og en læsning aldrig flytter en besked. Ulæste markeres og nås med springknappen.
    // Ordre 4195: et svar på et klip (tidssvar, kvittering) står lige under klippet; resten står efter tidspunkt.
    const ordered = samleVideoSvar(state.thread)
    const videoKeyOf = new Map(videoItems.map(v => [v.value.id, v.key]))
    const svarUnder = item => item.kind === 'message' ? videoKeyOf.get(videoSvarId(item.value)) || null : null
    // Ordre 1707 (Marc 18. nov.: "selv når jeg har set en besked står notifikations talet der stadig"):
    // coachens ulæste beskeder står foldet ud med hele teksten, og først når teksten står i listen,
    // gemmes de som læst. Video kræver stadig, at coachen åbner den. Atletens side er uændret.
    const shown = state.role === 'coach' && state.loaded && !state.loading && !state.error
      ? ordered.filter(item => item.kind === 'message' && item.unreadCoach && !autoSeen.has(item.key)).map(item => item.key) : []
    for (const key of shown) { autoSeen.add(key); expanded.add(key) }
    firstUnread = null
    jump.hidden = unread === 0; jump.disabled = unread === 0
    jump.textContent = `${unread} ${antalOrd(unread, 'ulæst', 'ulæste')} · Spring til første ulæste`
    // The list is rebuilt on every update. Restore only the toggle that owns
    // focus at this update, never steal focus back after an async read.
    const focusedKey = Array.from(list.children).find(li => li.children[0] === doc.activeElement)?.dataset.key
    let focusedToggle = null
    // Ordre 2538: kun atletens nyeste egne besked kan få "Læst", og kun når coachen har læst den.
    const newestOwn = state.role === 'athlete' ? state.thread.findLast(item => item.kind === 'message' && item.value.sender_role === 'athlete') : null
    // Ordre 3917: coachen ser "Læst" på alle sine beskeder og "Læst" på alle delte videosvar, når atleten har et tidsstempel (read_at, athlete_seen_at).
    const coachSeesReceipts = state.role === 'coach'
    // Ordre 3934: ét ord for læst. Coachens seneste eget svar viser "Læst" eller "Ikke læst endnu", også lige efter Send.
    const newestCoachOwn = coachSeesReceipts && lastCoachIndex >= 0 ? state.thread[lastCoachIndex] : null
    list.replaceChildren(...ordered.map(item => {
      const li = node('li'), row = item.value
      li.dataset.key = item.key; li.style.whiteSpace = 'pre-wrap'; li.style.marginBottom = '20px'
      const unread = state.role === 'athlete' ? item.unreadAthlete : item.unreadCoach
      if (state.role === 'athlete') {
        li.dataset.unread = String(Boolean(unread))
        Object.assign(li.style, { borderInlineStart: `3px solid ${unread ? '#d8b16b' : 'transparent'}`,
          paddingInlineStart: '8px' })
      }
      const label = [item.kind === 'video' ? `Video${videoSuffix.get(item.key) || ''}` : row.sender_role === 'coach' ? 'Coach' : state.role === 'coach' ? (controller.afsenderNavn?.() || 'Atlet') : 'Atlet',
        formatConversationTime(item.at), unread ? 'Ulæst' : '', item === newestOwn && item.readByCoach || coachSeesReceipts && item.readByAthlete ? 'Læst' : '',
        item === newestCoachOwn && !item.readByAthlete ? 'Ikke læst endnu' : ''].filter(Boolean).join(' · ')
      const toggle = button(label, async () => {
        if (disposed) return
        expanded.add(item.key)
        // Content is attached before any read write is attempted.
        content.hidden = false; preview.hidden = true; toggle.setAttribute('aria-expanded', 'true')
        await controller.seen(item.key)
      })
      if (item.key === focusedKey) focusedToggle = toggle
      // Ordre 3928: coachens tråd er én liste; mærket viser kun, om indlægget er Besked eller Teknik (video er altid Teknik).
      // Ordre 3939: atleten ser samme mærke på coachens beskeder og videosvar; atletens egne beskeder får intet.
      const track = state.role === 'coach' || item.kind === 'video' || row.sender_role === 'coach' ? (item.kind === 'video' ? 'teknik' : trackOf(row)) : ''
      if (isUnread(item) && !firstUnread) firstUnread = toggle
      // Metadata remains a full-width, keyboard-focusable 44px opening target.
      Object.assign(toggle.style, { textAlign: 'left', width: '100%', minWidth: '0',
        border: '0', borderRadius: '0', padding: '8px 0', background: 'transparent',
        color: '#b6b2a8', fontSize: '0.875rem', lineHeight: '1.5', whiteSpace: 'normal', cursor: 'pointer' })
      toggle.setAttribute('aria-expanded', String(expanded.has(item.key)))
      const text = item.kind === 'video' ? feedbackText(row, state.role) : messageText(row)
      const content = node('div', text)
      content.hidden = !expanded.has(item.key)
      // Ordre 3933: coachens "Se video" står uden for den foldede post, så videoen åbnes med ét tryk.
      const seVideo = item.kind === 'video' && state.role === 'coach' ? button('Se video', () => controller.open(item.key)) : null
      if (item.kind === 'video' && !seVideo) content.append(button('Åbn videofeedback', () => controller.open(item.key)))
      // Ordre 2769: under coachens delte videosvar kvitterer atleten med ét tryk; bagefter står der Sendt.
      if (item.kind === 'video' && state.role === 'athlete' && row.status === 'shared') {
        const done = athleteVideoAcknowledged(state.thread, row.id)
        const receipt = button(done ? 'Sendt ✓' : 'Forstået, jeg prøver det', async () => {
          if (disposed || receipt.disabled) return
          await controller.acknowledgeVideo(item.key)
        })
        receipt.dataset.videoKvittering = done ? 'sendt' : 'klar'
        receipt.disabled = Boolean(done || locked || state.draft.trim())
        content.append(receipt)
      }
      const characters = Array.from(text)
      const preview = node('p', characters.slice(0, 120).join('') + (characters.length > 120 ? '…' : ''))
      preview.hidden = expanded.has(item.key)
      const setLine = item.kind === 'video' ? videoSetLine(row) : ''
      // Ordre 4195: tidspunktet i rækken er delingen; klippets eget tidspunkt står under øvelse og kg, når det er et andet.
      const filmet = item.kind === 'video' && row.created_at !== item.at ? videoFilmet(row) : ''
      const filmetNode = filmet ? node('p', filmet) : null
      if (filmetNode) {
        filmetNode.dataset.videoFilmet = item.key
        Object.assign(filmetNode.style, { margin: '0 0 4px', color: '#b6b2a8', fontSize: '0.875rem' })
      }
      if (setLine) {
        const setNode = node('p', setLine); setNode.dataset.videoSet = item.key
        Object.assign(setNode.style, { margin: '0 0 4px', color: '#d9d4c8', overflowWrap: 'anywhere' })
        li.append(toggle, setNode, ...(filmetNode ? [filmetNode] : []), content, preview)
      } else li.append(toggle, ...(filmetNode ? [filmetNode] : []), content, preview)
      // Ordre 4195: atleten ser på klippet, at der ligger ulæste svar lige under det.
      const nyeSvar = item.kind === 'video' && state.role === 'athlete'
        ? ordered.filter(other => svarUnder(other) === item.key && other.unreadAthlete).length : 0
      if (nyeSvar) {
        const nytNode = node('p', `${nyeSvar} ${antalOrd(nyeSvar, 'nyt svar', 'nye svar')} fra coachen ↓`); nytNode.dataset.nyeSvar = String(nyeSvar)
        Object.assign(nytNode.style, { margin: '0 0 4px', color: '#d8b16b', fontWeight: '600' })
        li.append(nytNode)
      }
      const parent = svarUnder(item)
      if (parent) {
        li.dataset.videoSvar = parent
        const svarMaerke = node('p', 'Svar på videoen'); svarMaerke.dataset.videoSvarMaerke = parent
        Object.assign(svarMaerke.style, { order: '-3', margin: '0', fontSize: '0.75rem', color: '#b6b2a8' })
        Object.assign(li.style, { display: 'flex', flexDirection: 'column', marginInlineStart: '16px', marginTop: '-12px',
          borderInlineStart: state.role === 'athlete' && unread ? '3px solid #d8b16b' : '1px solid #3a3a36', paddingInlineStart: '8px' })
        toggle.style.order = '-2'
        li.append(svarMaerke)
      }
      if (seVideo) li.append(seVideo)
      if (track) {
        // Mærket står sidst i DOM-en (listens opbygning er uændret) og vises lige under metadatalinjen via order.
        const mark = node('span', track === 'teknik' ? 'Teknik' : 'Besked'); mark.dataset.sporMaerke = track
        Object.assign(li.style, { display: 'flex', flexDirection: 'column' })
        toggle.style.order = '-2'
        Object.assign(mark.style, { order: '-1', alignSelf: 'flex-start', fontSize: '0.75rem', color: '#c8923a', border: '1px solid #3a3a36', borderRadius: '8px', padding: '0 8px', marginBottom: '4px' })
        li.append(mark)
      }
      if (question?.key === item.key) {
        const replies = node('div')
        replies.setAttribute('aria-label', 'Hurtige svar til coachens spørgsmål')
        Object.assign(replies.style, { display: 'flex', flexWrap: 'wrap', gap: '8px' })
        replies.append(node('p', state.draft.trim()
          ? 'Din besked er bevaret. Send eller tøm den for at bruge hurtigsvar.' : 'Send svar med ét tryk:'))
        for (const answer of athleteAnswers(question)) {
          const reply = button(answer, async () => {
            if (disposed || reply.disabled) return
            await controller.answerQuestion(item.key, answer)
            if (!disposed) input.focus?.()
          })
          reply.disabled = Boolean(locked || state.draft.trim())
          replies.append(reply)
        }
        li.append(replies)
      }
      return li
    }))
    if (state.operation && state.operation.status !== 'sent') {
      const pending = node('li', `${messageText(state.operation.row)}\n${state.operation.status === 'error' ? 'Ikke bekræftet. Prøv igen med samme besked.' : 'Sender…'}`)
      pending.dataset.pending = state.operation.row.id; list.append(pending)
    }
    focusedToggle?.focus?.({ preventScroll: true })
    if (shown.length) Promise.resolve().then(async () => {
      // Ordre 3402: stop ved første fejl, så næste læsning ikke sletter fejlteksten. Den fejlede venter på tryk
      // (ordre 1707); de ikke prøvede frigives og skrives, når fejlen er væk.
      for (const [i, key] of shown.entries()) {
        if (disposed) return
        if (await controller.seen(key) === false) { for (const rest of shown.slice(i + 1)) autoSeen.delete(rest); return }
      }
    })
  })
  return () => { disposed = true; sharing?.dispose(); ownReplies.dispose(); unsubscribe(); controller.dispose(); root.replaceChildren() }
}
