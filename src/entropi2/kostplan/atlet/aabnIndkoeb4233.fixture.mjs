// 4233: på atletens Kost står indkøb lukket som én knap "Indkøb (N varer)". Prøver, der bruger listen gennem hele Kost-ruten,
// åbner den først med samme tryk som atleten. Gør intet, hvis listen allerede er åben eller knappen ikke findes.
import { act } from 'react'
import { all, propsOf, tick } from '../../nutrition/diaryTemplate.fixture.mjs'

export async function aabnIndkoeb(host) {
  const knap = all(host, '[data-indkoeb-knap] button').find(n => n.getAttribute('aria-expanded') === 'false')
  if (knap) await act(async () => { propsOf(knap).onClick(); await tick() })
}
