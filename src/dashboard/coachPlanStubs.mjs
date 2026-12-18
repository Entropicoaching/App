// Unrelated ProgramTab dependencies are inert in the synthetic integration render.
export { s } from './coachPlanDom.mjs'
export default function Unrelated() { return null }
export const FORECAST_FIELD_LABELS = {}
export const BLOCK_NAMES = []
export const BLOCK_PRESETS = []
export const WEEKDAYS_LONG = []
export const computePhases = () => []
export const currentWeekNo = () => null
export const withBlockPurposes = weeks => weeks
export const blockPurpose = () => ''
export const blockColor = () => ''
export const targetPrescriptionForExercise = () => ({})
export const draftExerciseForForecast = () => null
export const nextWeekStartDate = () => '2026-10-26'
export const activateOnKey = () => {}
export const cancelRecommended = () => {}
export const restoreRecommendedFocus = () => {}
export const vaelgAutoAabning = () => null
export const danskUgedag = () => 0
export const findKopieretUge = () => null
// Ordre 4384: næste træningsuge vises ikke i de gamle Program-prøver.
export const naesteTraeningsugeValg = () => null
// Ordre 4406: ugereviewets opsummering og forslag vises ikke i de gamle Program-prøver.
export const UgeReviewNaesteOpsummering = () => null
export const UgeReviewForslag4406 = () => null
// Ordre 4162: ProgramTabs opvarmningsknap; i coachPlan-prøverne er ingen øvelse opvarmning.
export const isWarmupExercise = () => false
export const toggleWarmupName = name => name
// Ordre 4197: udkastpanelets dagsliste og fejltekst; coachPlan-prøverne åbner ikke udkastet.
export const udkastDage = () => []
export const laesUdkastFejl = async () => 'Udkastet kunne ikke dannes. Prøv igen.'
// Ordre 4272: udkastet sendes uden automatisk note; coachPlan-prøverne sender ikke udkastet.
export const udkastTilAfsendelse = draft => draft
export const fjernForaeldetKgNote = (_foer, efter) => efter
export const justeringTekst = linje => linje
