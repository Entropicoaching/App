import { mainLiftName } from '../../exerciseSetView.js'

// Én regel for pausen, når programmet ikke giver en gyldig: 120 s til hovedløft, 90 s til resten.
// Uret og passets oversigt bruger begge denne, så de aldrig siger forskelligt.
export const standardPauseSeconds = exercise => mainLiftName(exercise?.name) ? 120 : 90
