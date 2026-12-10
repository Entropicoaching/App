// Ordre 2669 (Marc 30. nov.: "derburde være et stører fokus på at få hele appen og kosten op og kører"):
// atletens samtale viser coachens korte besked med hele teksten i forhåndsteksten. Så er den læst,
// uden tryk på linjen "Coach · Ulæst", og Hjem og tællingen følger med. En længere besked er afkortet
// med "…" og kræver stadig tryk. Hver besked skrives højst én gang pr. samtale, ikke ved hvert gentegn.
import { messageText } from './conversationModel.mjs'

// Samme grænse som visningens forhåndstekst (ConversationView): op til 120 tegn står hele teksten.
export const FULD_TEKST = 120

export const visesHelt = item => item?.kind === 'message' && item.value?.sender_role === 'coach'
  && typeof messageText(item.value) === 'string' && Array.from(messageText(item.value)).length <= FULD_TEKST

export function laesFuldTekst(controller, schedule = fn => { Promise.resolve().then(fn) }) {
  const skrevet = new Set()
  return controller.subscribe(state => {
    if (state?.role !== 'athlete' || !state.available || !state.loaded || state.loading || state.error) return
    const keys = state.thread.filter(item => item.unreadAthlete && visesHelt(item) && !skrevet.has(item.key))
      .map(item => item.key)
    if (!keys.length) return
    for (const key of keys) skrevet.add(key)
    // Ordre 3402: fejler en skrivning, venter den fejlede på tryk (som ordre 1707), men de ikke prøvede
    // frigives og skrives, når fejlen er væk (state.error vogter mod løkke), i stedet for at stå ulæste.
    schedule(async () => {
      for (const [i, key] of keys.entries()) if (await controller.seen(key) === false) {
        for (const rest of keys.slice(i + 1)) skrevet.delete(rest)
        return
      }
    })
  })
}

// Kun den levende samtale (ConversationEntry) bruger denne; en skrivebeskyttet visning med samme fabrik skriver intet.
export const medFuldTekstLaesning = factory => () => {
  const controller = factory()
  laesFuldTekst(controller)
  return controller
}
