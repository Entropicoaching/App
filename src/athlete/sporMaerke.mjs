// Ordre 3937: atleten ser samme mærke som coachen (Besked eller Teknik) på coachens svar.
// Rækkerne er uændrede; sporet er kun et mærke, som i coachEnTraad.mjs (ordre 3923).
export const sporOrd = m => (m?.category || 'besked') === 'teknik' ? 'Teknik' : 'Besked'
