// The page photos inside a scanned PDF. A scan is a set of JPEG pictures with a thin wrapper, so they can
// be lifted straight out without a PDF reader. A PDF made of text (not a scan) has none, and gives [].
const find = (b, word, from) => { const w = [...word].map((c) => c.charCodeAt(0)); outer: for (let i = b.indexOf(w[0], from); i >= 0 && i <= b.length - w.length; i = b.indexOf(w[0], i + 1)) { for (let k = 1; k < w.length; k++) if (b[i + k] !== w[k]) continue outer; return i; } return -1; };
const back = (b, word, from) => { const w = [...word].map((c) => c.charCodeAt(0)); outer: for (let i = from; i >= 0; i--) { for (let k = 0; k < w.length; k++) if (b[i + k] !== w[k]) continue outer; return i; } return -1; };
export const isPdf = (b) => b[0] === 37 && b[1] === 80 && b[2] === 68 && b[3] === 70;
/** bytes -> [Uint8Array of a JPEG], in the order they're in the file. Small pictures (logos) are left out. */
export function pagePhotos(b, least = 700) {
  const out = []; let at = 0;
  for (;;) {
    const s = find(b, "stream", at); if (s < 0) break; const from = s + 6 + (b[s + 6] === 13 ? 1 : 0) + (b[s + 6] === 10 || b[s + 7] === 10 ? 1 : 0); const end = find(b, "endstream", from); if (end < 0) break; at = end + 9;
    const head = String.fromCharCode(...b.subarray(Math.max(0, back(b, "obj", s), s - 4000), s)); if (!/\/Subtype\s*\/Image/.test(head) || !/DCTDecode/.test(head) || /FlateDecode/.test(head)) continue;
    const size = (k) => +(head.match(new RegExp(`/${k}\\s+(\\d+)`)) || [])[1] || 0; if (size("Width") < least || size("Height") < least) continue;
    if (b[from] === 0xff && b[from + 1] === 0xd8) out.push(b.slice(from, end));
  }
  return out;
}
