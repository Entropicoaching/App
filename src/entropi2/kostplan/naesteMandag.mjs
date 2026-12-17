// 4370: mandagen efter i dag (civile datoer, UTC-regning). Lille modul, så coachsiden ikke trækker atletens læsere med.
export const ugedag = today => new Date(Date.parse(today + 'T00:00:00Z')).getUTCDay()
export const naesteMandag = today => new Date(Date.parse(today + 'T00:00:00Z') + ((8 - ugedag(today)) % 7 || 7) * 86400000).toISOString().slice(0, 10)
// Torsdag til søndag varsles coachen om næste uge.
export const KOST_VARSEL_DAGE = [4, 5, 6, 0]
