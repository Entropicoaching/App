import FremgangMineTal from '../tracking/atlet/FremgangMineTal.mjs'
import { createElement as h } from 'react'
import DevelopmentView from './DevelopmentView.mjs'
import { analysisModel, analysisDataHelp } from './analysisModel.mjs'
import { formatHistoryKg } from './fourWeekHistory.mjs'
import RpeHistoryView from './RpeHistoryView.mjs'
import { muscleVolume, formatVolume } from './muscleVolume.mjs'
import { analysisWeekExtras, copyAnalysisWeek } from './analysisWeekExtras.mjs'
import WeeklyReport from './ugerapport/WeeklyReport.mjs'
import MineData from '../athlete/minedata/MineData.mjs'
import { analysisMineData } from './analysisMineData.mjs'
import MineDataMedKostplan from './AnalysisMedKostplan.mjs'
import IntensityView from './intensitet/IntensityView.mjs'
import { analysisIntensity } from './analysisSnapshots.mjs'
import { weeklyIntensity } from './intensitet/intensityModel.mjs'
import { weeklyReportModel, weeklyReportHasContent } from './ugerapport/weeklyReportModel.mjs'
import { mineDataModel, hasMineData } from '../athlete/minedata/mineDataModel.mjs'
import { fremgangSnapshot } from '../tracking/atlet/fremgangSnapshot.mjs'
import { buildAthleteOverview } from '../tracking/atlet/overview.mjs'
import { readinessSections } from '../tracking/atlet/readinessSections.mjs'
import { analysisWeightProps, latestAnalysisWeightDate } from './analysisWeight.mjs'
import WeightReadStatus from './WeightReadStatus.mjs'
import { u3DataEnabled } from '../u3/flag.mjs'
import AthleteWeekCard from '../u3/AthleteWeekCard.mjs'
import { strengthLines } from '../u3/athleteWeekModel.mjs'
import { calendarDay } from '../../calendarDate.js'
import BlocksView from './blokforblok/BlocksView.mjs'
import PaaSigtView from './paasigt/PaaSigtView.mjs'
import StaevnerView from './StaevnerView.mjs'
import StartmaksView from './StartmaksView.mjs'
import { AtletRapporter } from '../rapport/RapportVisning.mjs'
import { developmentModel } from './developmentModel.mjs'
import { kostKlient as erKostKlient } from '../../athlete/kostValg.mjs'
import LaesefejlStatus from './LaesefejlStatus.mjs'
import { laesefejl } from './laesefejl.mjs'

const explanationSummaryStyle = { minHeight: 44, paddingTop: 12, paddingBottom: 12,
  boxSizing: 'border-box', cursor: 'pointer', opacity: 0.8 }

// Explicit opt-in only. Assembly must supply entropi2 === true and the existing
// AthleteView props. Importing this module changes no existing entry or flag.
export default function Analysis(props = {}) {
  if (props.entropi2 !== true) return null
  props = analysisWeightProps(props)
  // Ordre 3627: læsefejl fra laesninger.js; værten giver ikke fremgangError videre. Under nyt forsøg gælder loading.
  if (!props.fremgangError && !props.fremgangLoading && laesefejl('fremgang', props.athlete?.id)) props = { ...props, fremgangError: true }
  const now = props.now ?? new Date()
  // Ordre 2118 (Marc 24. nov.: "kost kan købes alene"): kostpakke, ingen uge i appen og ingen løftehistorik. Så vises ingen
  // løfte- eller programtekst, og vejen videre er Kost, ikke et tomt Program. Også mens historikken hentes, så teksten ikke blinker frem.
  const kostklient = erKostKlient(props.athlete, props.currentWeek != null ||
    (props.fremgangLogs?.length ?? 0) > 0 || (props.exerciseLogs?.length ?? 0) > 0)
  // U3: kun med flaget og en klient fra AthleteView. Ellers er Fremgang uændret.
  const u3 = u3DataEnabled(props.u3Data) && !!props.u3Client && props.athlete?.id != null
  // A failed/loading read cannot turn retained history into fresh secondary data.
  const strengthUnavailable = props.fremgangError || props.fremgangLoading || props.exerciseLogsError || props.exerciseLogsLoading
  // Ordre 1661: samme stilstandsvurdering som Din udvikling; "Hvad går godt?" roser ikke de løft.
  const trends = u3 && !strengthUnavailable ? strengthLines(props.fremgangLogs, calendarDay(now)) : null
  const stilleLoeft = (trends ?? []).filter(t => t.plateau === true || t.drop === true).map(t => t.label)
  const { answers, rpeHistory, personalRecords: records, setTab } = analysisModel({ ...props, stilleLoeft }, now)
  const volume = muscleVolume(props, now)
  const extras = analysisWeekExtras({ ...props,
    fremgangLogs: props.fremgangError || props.fremgangLoading ? undefined : props.fremgangLogs,
    exerciseLogs: props.exerciseLogsError || props.exerciseLogsLoading ? undefined : props.exerciseLogs,
  }, now)
  const mineProps = analysisMineData(props, now)
  const mineModel = mineDataModel(mineProps)
  const hasWeightStatus = Object.hasOwn(props, 'weightStatus')
  // The visible weight notice owns this error; avoid repeating it inside Mine data.
  const mineViewProps = hasWeightStatus && mineProps.weights.state !== 'ready'
    ? { ...mineProps, weights: { state: 'unavailable', rows: [] } } : mineProps
  const showMineData = hasMineData(mineDataModel(mineViewProps), false)
  const showReport = weeklyReportHasContent(weeklyReportModel(props, now))
  const showIntensity = weeklyIntensity(analysisIntensity(props), now).weeks.some(week => week.classified > 0)
  const trackingProps = { enabled: true, athleteId: props.athlete?.id, now,
    snapshot: props.trackingSnapshot, onRetry: props.onRetryTracking }
  const tracking = fremgangSnapshot(trackingProps)
  const trackingModel = tracking.status === 'unavailable' ? null : buildAthleteOverview(tracking, { enabled: true })
  const readiness = readinessSections(tracking, { enabled: true })
  const showTracking = readiness ? !!(readiness.sleep || readiness.restitution)
    : trackingModel?.status === 'error' || trackingModel?.status === 'loading' ||
      trackingModel?.weeks?.some(week => week.wellbeing.some(field => field.count > 0))
  const visibleAnswers = answers.filter(answer => answer.value && (answer.key === 'focus' || !strengthUnavailable))
  const visibleRecords = !strengthUnavailable && records.lifts.length > 0
  const volumeWeeks = strengthUnavailable ? [] : volume.weeks.map(week => ({ ...week,
    groups: week.groups.filter(group => group.sets > 0) })).filter(week => week.groups.length > 0)
  const showRpe = !strengthUnavailable && rpeHistory.series.some(row => row.points.some(point => point.count > 0))
  const showMore = extras.progress || (!strengthUnavailable && extras.load) || extras.share || showRpe ||
    visibleRecords || volumeWeeks.length > 0 || visibleAnswers.length > 0
  const showSecondary = showReport || showMineData || showIntensity || showMore
  return h('section', { 'aria-label': 'Din analyse', 'data-entropi2-analysis': true,
    style: { color: '#edeae2', background: '#141410', padding: 20, maxWidth: 480,
      width: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere', fontFamily: "'IBM Plex Sans', Arial, sans-serif" } },
  // Ordre 2035f: samme overskriftsstørrelse som Hjem (designretning A).
  h('h1', { style: { fontFamily: "'Playfair Display', Georgia, serif", fontSize: 28, lineHeight: '32px', margin: '8px 0 20px' } }, 'Din analyse'),
  // Ordre 4408: coachens sendte månedsrapporter, nyeste åben; kun atleten selv (ikke coachens forhåndsvisning). Under U3-flaget
  // som Stævner og ugekortet, så slukket flag giver uændret Analysis og ingen læsning.
  ...(u3 && props.readOnly !== true ? [h(AtletRapporter, { client: props.u3Client, athleteId: props.athlete.id,
    ...(props.rapportLaes ? { laes: props.rapportLaes } : {}) })] : []),
  ...(u3 ? [h(AthleteWeekCard, { client: props.u3Client, athlete: props.athlete, now, weightLogs: props.weightLogs, allWeeks: props.allWeeks, historicalMealLogs: props.historicalMealLogs })] : []),
  // Ordre 2867: stævneresultater staar oeverst, saa atleten ser dem uden at rulle forbi diagrammerne.
  // Ordre 1705: stævneresultater, coachen har registreret; kun læsning med atletens id, intet uden rækker.
  // Under U3-flaget som ugekortet og blokkene, så slukket flag giver uændret Analysis og ingen læsning.
  ...(u3 && !kostklient ? [h(StaevnerView, { client: props.u3Client, athleteId: props.athlete.id, rows: props.meetResults }),
    ...(laesefejl('staevner', props.athlete.id) ? [h(LaesefejlStatus, { art: 'staevner', athleteId: props.athlete.id, label: 'Stævner',
      tekst: 'Dine stævneresultater kunne ikke hentes.' })] : [])] : []),
  // U3b: retningen pr. hovedløft står i "Din udvikling", så e1RM kun vises ét sted.
  !kostklient && h(DevelopmentView, { ...props, now, ...(trends ? { u3Trends: trends } : {}) }),
  // Ordre 3627: Din udvikling viser selv fejlteksten; her kun nyt forsøg.
  !kostklient && laesefejl('fremgang', props.athlete?.id) && h(LaesefejlStatus, { art: 'fremgang', athleteId: props.athlete?.id, label: 'Din udvikling' }),
  // Ordre 1713: coachens startmaks fra atletens egen række; foldet som udgangspunkt, når egne e1RM findes.
  !kostklient && h(StartmaksView, { athlete: props.athlete, ownNumbers: !!strengthUnavailable ||
    developmentModel(props, now).lifts.some(lift => lift.observed > 0) }),
  // Ordre 1543: tendens i procent, ugens plan og næste top; foldet ind og uden tal fra "Din udvikling".
  !kostklient && h(PaaSigtView, { ...props, now }),
  ...(hasWeightStatus ? [h(WeightReadStatus, { state: mineProps.weights.state,
    latestDate: latestAnalysisWeightDate(mineProps.weights, mineProps.athleteId, mineModel.end, mineModel.start),
    retry: props.retryWeight })] : []),
  showTracking && h(FremgangMineTal, trackingProps),
  showSecondary && h('details', { 'data-analysis-secondary': true },
    h('summary', { style: { minHeight: 44, paddingTop: 12, cursor: 'pointer', boxSizing: 'border-box' } }, 'Ugerapport og flere analyser'),
  showReport && h(WeeklyReport, { ...props, now }),
  showMineData && h('details', { 'data-analysis-mine-data': true, style: { marginBottom: 16 } },
    h('summary', { style: { minHeight: 44, paddingTop: 12, cursor: 'pointer', boxSizing: 'border-box' } }, 'Mine data'),
    // Kostdage mod planen læses kun med atletens egen klient; ellers står Mine data som før.
    props.u3Client && props.readOnly !== true
      ? h(MineDataMedKostplan, { mineProps: mineViewProps, athlete: props.athlete, client: props.u3Client, now })
      : h(MineData, { ...mineViewProps, showRecords: false })),
  showIntensity && h('details', { 'data-analysis-intensity': true, style: { marginBottom: 16 } },
    h('summary', { style: { minHeight: 44, paddingTop: 12, cursor: 'pointer', boxSizing: 'border-box' } }, 'Intensitet pr. uge'),
    h(IntensityView, { entropi2: true, exerciseLogs: analysisIntensity(props), asOf: now })),
  extras.progress && h('p', { 'data-analysis-progress': true, style: { lineHeight: 1.6 } }, extras.progress),
  !strengthUnavailable && extras.load && h('p', { 'data-analysis-load': true, style: { lineHeight: 1.6 } }, extras.load),
  extras.share && h('details', { 'data-analysis-share': true, style: { marginTop: 12, marginBottom: 12 } },
    h('summary', { style: { cursor: 'pointer', minHeight: 44, display: 'list-item', paddingTop: 12, boxSizing: 'border-box' } }, 'Del ugen'),
    h('pre', { style: { whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontFamily: 'inherit', lineHeight: 1.6 } }, extras.share),
    props.readOnly !== true && h('button', { type: 'button', 'data-analysis-copy': true, 'aria-live': 'polite',
      style: { minHeight: 44, padding: '0.5rem 1rem', color: '#171815', background: '#d8b16b', border: 0, borderRadius: 4 },
      onClick: event => copyAnalysisWeek(event, extras.share) }, 'Del ugen')),
  showRpe && h(RpeHistoryView, { history: rpeHistory }),
  visibleRecords && h('section', { 'aria-label': 'Dine rekorder', 'data-analysis-records': true,
    style: { padding: 20, marginBottom: 16, border: '1px solid #414139', borderRadius: 12, background: '#1c1c18' } },
    h('h2', { style: { fontSize: '1.15rem' } }, 'Dine rekorder'),
    // Marc 3. nov.: forklaringen foldes ind; rekorderne staar oeverst.
    h('details', { style: { marginTop: 8 } }, h('summary', { style: explanationSummaryStyle }, 'Sådan tælles det'), h('p', null, records.message), h('p', { style: { lineHeight: 1.6 } }, records.note)),
    records.lifts.length > 0 && h('ul', { style: { paddingLeft: 20, lineHeight: 1.6 } },
      ...records.lifts.map(row => {
        const heavy = row.heaviest, best = row.bestEstimate
        const date = day => `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(0, 4)}`
        return h('li', { key: row.lift },
          h('strong', null, row.lift),
          h('p', null, `Tungeste sæt: ${formatHistoryKg(heavy.weight)} kg × ${heavy.reps} · ${date(heavy.date)}.`),
          h('p', null, `Bedste e1RM: ${formatHistoryKg(best.value)} kg e1RM fra ${formatHistoryKg(best.weight)} kg × ${best.reps} · ${date(best.date)}.`))
      })),
    ),
  volumeWeeks.length > 0 && h('section', { 'aria-label': 'Volumen pr. muskelgruppe', 'data-analysis-volume': true,
    style: { padding: 12, marginBottom: 16, border: '1px solid #414139', borderRadius: 12, background: '#1c1c18', minWidth: 0 } },
    h('h2', { style: { fontSize: '1.15rem' } }, 'Volumen pr. muskelgruppe'),
    h('details', { style: { marginTop: 8 } }, h('summary', { style: explanationSummaryStyle }, 'Sådan tælles det'), h('p', { style: { lineHeight: 1.6 } }, volume.message)),
    ...volumeWeeks.map(week => h('table', { key: week.start,
      style: { width: '100%', tableLayout: 'fixed', borderCollapse: 'collapse', marginBottom: 20, fontSize: '0.85rem' } },
      h('caption', { style: { textAlign: 'left', paddingBottom: 8 } }, week.label),
      h('thead', null, h('tr', null,
        ...['Muskelgruppe', 'Sæt', 'Tonnage (kg)'].map((label, i) => h('th', { key: label, scope: 'col',
          style: { width: i === 0 ? '40%' : i === 1 ? '15%' : '45%', textAlign: i === 0 ? 'left' : 'right', padding: '6px 2px', verticalAlign: 'top' } }, label)))),
      h('tbody', null, ...week.groups.map(row => h('tr', { key: row.group },
        h('th', { scope: 'row', style: { textAlign: 'left', padding: '6px 2px', fontWeight: 400 } }, row.group),
        h('td', { style: { textAlign: 'right', padding: '6px 2px' } }, formatVolume(row.sets)),
        h('td', { style: { textAlign: 'right', padding: '6px 2px' } }, formatVolume(row.tonnage)))))))),
  ...visibleAnswers.map(a => h('section', { key: a.key, 'aria-label': a.title,
    style: { padding: 20, marginBottom: 16, border: '1px solid #414139', borderRadius: 12, background: '#1c1c18' } },
  h('h2', { style: { fontSize: '1.15rem' } }, a.title),
  a.value && h('p', { 'data-analysis-value': a.key, style: { fontSize: '1.5rem' } }, a.value),
  h('p', { style: { lineHeight: 1.6 } }, a.message),
  (props.readOnly !== true || a.destination === 'program') && typeof setTab === 'function' && h('button', { type: 'button', 'data-analysis-destination': a.destination,
    style: { minHeight: 44, padding: '0.5rem 1rem', color: '#171815', background: '#d8b16b', border: 0, borderRadius: 4 },
    onClick: () => setTab(a.destination) }, a.action)))),
  ...(u3 && !kostklient ? [h(BlocksView, { client: props.u3Client, athleteId: props.athlete.id, now, source: 'athlete',
    foldProps: { style: { marginBottom: 16 } } })] : []),
  !kostklient && h('details', { 'data-analysis-help': true },
    h('summary', { style: { minHeight: 44, paddingTop: 12, cursor: 'pointer', boxSizing: 'border-box' } }, 'Om datagrundlaget'),
    h('p', { style: { lineHeight: 1.6 } }, analysisDataHelp)),
  kostklient && typeof setTab === 'function' && h('button', { type: 'button', 'data-analysis-destination': 'kost',
    style: { minHeight: 44, padding: '0.5rem 1rem', color: '#171815', background: '#d8b16b', border: 0, borderRadius: 4 },
    onClick: () => setTab('kost') }, 'Åbn kost'),
  !kostklient && !answers[2].value && typeof setTab === 'function' && h('button', { type: 'button', 'data-analysis-destination': 'program',
    style: { minHeight: 44, padding: '0.5rem 1rem', color: '#171815', background: '#d8b16b', border: 0, borderRadius: 4 },
    onClick: () => setTab('program') }, 'Åbn program'))
}
