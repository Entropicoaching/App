// Ordre 2800: dansk besked, naar en video ikke kan afspilles, og loft paa optagelsens stoerrelse.
// Teksten er den samme som atletens side (public/videocoach.html).
export const COACHVIDEO_STOP_BYTES = 14 * 1024 * 1024
export const COACHVIDEO_LOFT_BESKED = 'Optagelsen stoppede ved grænsen'

export function videoFejlTekst(kode) {
  const c = Number(kode) || 0   // 4 = format/kilde afvist
  return c === 4
    ? 'Formatet understøttes ikke på denne enhed (typisk HEVC). Optag i "Mest kompatibel"/H.264 (iPhone: Indstillinger > Kamera > Formater) og prøv igen.'
    : `Videoen kunne ikke læses (fejlkode ${c || '?'}). Prøv at vælge den igen.`
}

// Lytter paa video-elementets error og viser beskeden i noden. Rører ikke andet, saa skriftligt svar stadig kan sendes.
export function vedVideoFejl(video, node) {
  const vis = () => { node.hidden = false; node.textContent = videoFejlTekst(video.error?.code) }
  video.addEventListener('error', vis)
  video.addEventListener('loadstart', () => { node.hidden = true; node.textContent = '' })
  return vis
}

// Taeller bytes fra ondataavailable og siger til, naar loftet er naaet (kun én gang).
export function lavByteLoft({ maxBytes = COACHVIDEO_STOP_BYTES, onLoft = () => {} } = {}) {
  let bytes = 0, naaet = false
  return {
    laeg(size) {
      bytes += Number(size) || 0
      if (!naaet && bytes >= maxBytes) { naaet = true; onLoft() }
      return bytes
    },
    get bytes() { return bytes },
    get naaet() { return naaet },
  }
}
