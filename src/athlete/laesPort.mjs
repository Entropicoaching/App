// Ordre 3056: en læsning startes straks, men svaret gives først videre, når porten åbnes
// (atleten er sat). Lukkes porten (sessionen skiftede imens), gives svaret aldrig videre,
// så hverken gamle data eller en gammel fejlmelding vises. Uden port: læsningen som før.
export function bagPort(port, hent) {
  if (!port) return hent
  const svar = Promise.resolve(hent())
  svar.catch(() => {})
  return () => port.then(aaben => aaben ? svar : new Promise(() => {}))
}

