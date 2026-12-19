import { s } from '../../athleteShared.js'
import { farve, skrift, str, afstand, klods } from '../../tema/byggeklodser.mjs'
// Ordre 2035f (Marc 23. nov.: "ui lidt mindre rodet for atleten"): designretning A, valgt 13. nov.:
// serif kun i overskrifter og mindre end før, radius 12, ingen skygge, ét amber kort pr. skærm.
// Ordre 4605: kort, knapper, overskrifter og farver kommer fra de fælles byggeklodser (src/tema/byggeklodser.mjs).
export const homeStyles = {
  page: { ...s.wrap, background: farve.bg, color: farve.tekst, minHeight: 0, maxWidth: 480, margin: '0 auto', padding: '20px 0', boxSizing: 'border-box', overflowWrap: 'anywhere', fontFamily: skrift.tekst },
  card: { ...klods.kort },
  eyebrow: { ...klods.etiket },
  title: { ...klods.sektionsOverskrift, fontSize: str.titel, lineHeight: 1.15, margin: `${afstand.s}px 0 ${afstand.xl}px` },
  heading: { ...klods.sektionsOverskrift },
  text: { fontSize: str.broed, lineHeight: 1.5, color: farve.tekst2, whiteSpace: 'pre-wrap' },
  // Dæmpet linje under et kort (fx ugens pas), uden eget kort.
  muted: { fontSize: str.lille, lineHeight: 1.4, color: farve.tekst2, margin: `0 0 ${afstand.l}px` },
  primary: { ...klods.knapPrimaer, marginTop: afstand.l },
  secondary: { ...klods.knapSekundaer, marginTop: afstand.s },
  // Sekundær vej som tekstlink: ingen kant, så kun hovedhandlingen ligner en knap.
  link: { background: 'transparent', border: 0, padding: 0, minHeight: 44, width: '100%', textAlign: 'left', cursor: 'pointer',
    fontSize: str.broed, color: farve.amber, fontFamily: 'inherit', textDecoration: 'underline', textUnderlineOffset: 3 },
  links: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: afstand.m },
}
