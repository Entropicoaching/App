// 3714: writeText kan vaere pending for evigt (iOS uden tilladelse). Afvis efter 3 s;
// en sen afgoerelse ignoreres.
export const withClipboardTimeout = (start, timer) => Promise.race([new Promise(ok => ok(start())),
  new Promise((_, no) => { timer = setTimeout(no, 3e3) })]).finally(() => clearTimeout(timer))
