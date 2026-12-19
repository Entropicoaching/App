import { byggeklodserCss } from '../tema/byggeklodser.mjs'
// CSS indlæses først i browseren, så Node-prøver der importerer appens filer ikke rammer .css.
let loaded = false
export function loadEntropi2Styles() {
  if (loaded || typeof document === 'undefined') return
  loaded = true
  void import('./nutrition/nutrition.css')
  void import('./entropi2.css')
  // Ordre 2035f: atletens ro (venstrestilling og én skrift i Program) i egen fil; entropi2.css er låst af prøver.
  void import('./atletRo.css')
  // Ordre 4605: de fælles byggeklodser (hjørner) på Kost; Pas får sine i sessionView.
  const klodser = document.createElement('style')
  klodser.setAttribute('data-byggeklodser-4605', '')
  klodser.textContent = byggeklodserCss.kost
  document.head.append(klodser)
}
