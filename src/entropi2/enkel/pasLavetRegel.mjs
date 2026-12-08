// Ordre 3326: den ene regel for, hvornår et pas, atleten har markeret "Pas lavet" i enkel visning, tæller som adresseret.
// Sæt uden reps-tal (AMRAP, "30 sek", "3x5", "10/8/6") gemmes ikke af "Pas lavet" og skrives af atleten selv under Ret;
// de holder derfor ikke ugens check-in tilbage. Sætantal som tekst ("3x5") tæller 0 sæt, som planlagteSaet gør.
import { parseRepsPrescription } from '../../repsPrescription.js'

const antal = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 0 }

// Planens reps som ét tal: fast heltal, laveste tal i et interval ("4-6" giver 4) eller "N pr. side"; al anden tekst giver null.
export function planReps(reps) {
  const raw = String(reps ?? '').trim()
  if (/^\d+$/.test(raw)) return Number(raw)
  const p = parseRepsPrescription(raw)
  if (p.type === 'range') return p.min
  const side = raw.match(/^(\d+)\s*pr\.?\s*side$/i)
  return side ? Number(side[1]) : null
}

export const pasSaetAntal = ex => antal(ex?.sets)

// exercises: passets øvelser. slot(ex, n): 'confirmed', 'skipped', 'konflikt' eller undefined. antaget: mindst ét sæt i passet er gemt med "Pas lavet".
// Giver planlagte sæt for passet, når alle sæt med reps-tal er adresseret og passet er markeret lavet; ellers null.
export function adresseretSomPasLavet(exercises, slot, antaget) {
  if (!antaget || !Array.isArray(exercises)) return null
  let planned = 0, taelleligt = 0
  for (const ex of exercises) {
    const sets = antal(ex?.sets), tal = planReps(ex?.reps) != null
    planned += sets
    for (let n = 1; n <= sets; n++) {
      const s = slot(ex, n)
      if (s === 'konflikt') return null
      if (tal) { taelleligt++; if (s === undefined) return null }
    }
  }
  return taelleligt > 0 ? planned : null
}
