export const FILM_GUIDE_KEY = 'videocoach:filmguide:seen:v1';

// Injected DOM/storage only; storage failure must never hide the guide or block upload.
export function mountFilmGuide(button, panel, arrow, storageProvider, options = {}) {
  let storage;
  let seen = false;
  try {
    storage = storageProvider();
    seen = storage.getItem(FILM_GUIDE_KEY) === '1';
  } catch { /* First-visit fallback when storage is unavailable. */ }
  const render = expanded => {
    panel.hidden = !expanded;
    button.setAttribute('aria-expanded', String(expanded));
    arrow.textContent = expanded ? '▾' : '▸';
  };
  render(options.foldedByDefault ? false : !seen);
  // Mark the visit after rendering: first visit stays open, later mounts start closed.
  try { storage?.setItem(FILM_GUIDE_KEY, '1'); } catch { /* Best effort. */ }
  const toggle = event => { event.stopPropagation(); render(panel.hidden); };
  // Native type=button supplies Enter/Space activation; no duplicate key handler.
  button.addEventListener('click', toggle);
  return () => button.removeEventListener('click', toggle);
}

export const FILM_GUIDE_FOLDED_LABEL = 'Sådan filmer du (6 punkter)';

export const FILM_GUIDE_HTML = "<button type=\"button\" id=\"film-guide-toggle\" class=\"film-guide-toggle\" aria-expanded=\"true\" aria-controls=\"film-guide-panel\">Sådan filmer du<span id=\"film-guide-arrow\" aria-hidden=\"true\">▾</span></button>\n<div id=\"film-guide-panel\">\n<h1>Sådan filmer du dit løft</h1>\n<p class=\"intro\">Gælder squat, bænkpres og dødløft.</p>\n<ol>\n  <li><strong>Film fra siden.</strong>\n    Stil telefonen ved siden af dig, så den filmer stangen fra siden.</li>\n  <li><strong>Afstand og højde.</strong>\n    Stå 3 til 4 meter væk, med telefonen i højde med stangen eller hoften.</li>\n  <li><strong>Hele stang og skive i billedet.</strong>\n    Få hele kroppen med, og zoom ikke undervejs. Intet må dække skiven, for den bruger vi som målestok.</li>\n  <li><strong>Godt lys.</strong>\n    Tænd lyset i rummet, og undgå vindue lige bag dig.</li>\n  <li><strong>Stabil telefon.</strong>\n    Brug stativ, eller læn den mod noget tungt. Den må ikke flytte sig.</li>\n  <li><strong>Hele løftet.</strong>\n    Start optagelsen, før du tager stangen. Stop først et par sekunder efter, at du har sat den tilbage.</li>\n</ol>\n<p class=\"note\">Analysen er et skøn ud fra videoen, ikke et facit.</p></div>";

// Both portal entry points use this public page. Never evaluate storage outside the provider.
export function mountUploadFilmGuide(doc, storageProvider, options = {}) {
  let host = doc.getElementById('athFilmGuide');
  if (!host) {
    const drop = doc.getElementById('dropHint');
    if (!drop) return () => {};
    host = doc.createElement('section');
    host.id = 'athFilmGuide';
    drop.insertBefore(host, drop.firstChild);
  }
  host.innerHTML = FILM_GUIDE_HTML;
  if (options.foldedByDefault) host.querySelector('#film-guide-toggle').firstChild.textContent = FILM_GUIDE_FOLDED_LABEL;
  const stop = event => event.stopPropagation();
  host.addEventListener('click', stop);
  const dispose = mountFilmGuide(host.querySelector('#film-guide-toggle'),
    host.querySelector('#film-guide-panel'), host.querySelector('#film-guide-arrow'), storageProvider, options);
  return () => { dispose(); host.removeEventListener('click', stop); };
}
