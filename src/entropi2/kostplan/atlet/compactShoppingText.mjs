import { formatApprovedShopping, grossLabel, maxShoppingText } from './approvedShoppingModel.mjs'
import { rowTekst, toerVisning } from './shoppingGroups.mjs'

// A separate, explicit export of already confirmed gross evidence. Never use
// purchase markers or truncate the full export. 3990: kogt ris/pasta m.m. vises som tørvægt
// via toerVisning, præcis som skærm og Print.
export function formatCompactShopping(result) {
  formatApprovedShopping(result) // Retain the existing evidence/text bound.
  if (!result.dates?.length || !result.items.length) throw new TypeError('Tom indkøbsliste')
  const label = item => { const v = toerVisning(item); return JSON.stringify([v.navn, v.toer ? '' : item.preparation]) }
  const counts = new Map()
  for (const item of result.items) counts.set(label(item), (counts.get(label(item)) ?? 0) + 1)
  const text = ['Kort indkøbsliste',
    `Valgte datoer: ${result.dates.map(date => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`).join(', ')}`,
    grossLabel,
    ...result.items.map((item, index) => {
      // Even identical names/preparations/food IDs from different evidence
      // remain ordered separate rows. Row numbers distinguish that last case.
      const identity = counts.get(label(item)) > 1 ? ` [fødevare-id: ${item.foodId}; række ${index + 1}]` : ''
      const visning = toerVisning(item)
      return visning.toer ? `${visning.navn}${identity}: ${rowTekst({ item, visning }).split(': ')[1]}`
        : `${item.names.join(' / ')}${identity}${rowTekst({ item, visning }).slice(item.names.join(' / ').length)}`
    })].join('\n')
  if (text.length > maxShoppingText) throw new TypeError('Indkøbsliste overstiger tekstgrænsen')
  return text
}
