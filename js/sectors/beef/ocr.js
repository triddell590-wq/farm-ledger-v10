// Reading text from a photo, on the phone (works offline). Same engine as v9.14: the Tesseract
// worker, core and English data live in ocr/ on the site and the service worker keeps them.
// ocr/ is ~13 MB, so it isn't in the app's own offline copy (that is fetched again every update):
// the service worker keeps it in a saved copy of its own, once (service-worker.js OCR_CACHE).
const LocalOCR = (() => {
  let w = null, ready = null, seq = 0, pending = {};
  const simd = () => { try { return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11])); } catch (e) { return false; } };
  function call(msg, transfer) {
    return new Promise((res, rej) => { const id = ++seq; pending[id] = { res, rej }; w.postMessage(Object.assign({ id }, msg), transfer || []); });
  }
  async function blobUrl(path) { const r = await fetch(path); if (!r.ok) throw new Error(path + " " + r.status); return URL.createObjectURL(await r.blob()); }
  function start() {
    if (ready) return ready;
    ready = (async () => {
      const [workerUrl, coreUrl, langRes] = await Promise.all([
        blobUrl("ocr/ocr-worker.js"),
        blobUrl(simd() ? "ocr/tesseract-core-simd-lstm.wasm.js" : "ocr/tesseract-core-lstm.wasm.js"),
        fetch("ocr/eng.traineddata"),
      ]);
      if (!langRes.ok) throw new Error("language data " + langRes.status);
      const lang = await langRes.arrayBuffer();
      w = new Worker(workerUrl);
      w.onmessage = (e) => { const p = pending[e.data.id]; if (!p) return; delete pending[e.data.id]; e.data.ok ? p.res({ text: e.data.text || "", tsv: e.data.tsv || "" }) : p.rej(new Error(e.data.error)); };
      w.onerror = (e) => { e.preventDefault && e.preventDefault(); Object.values(pending).forEach((p) => p.rej(new Error("reader crashed"))); pending = {}; w = null; ready = null; };
      await call({ type: "init", coreUrl, lang }, [lang]);
      return true;
    })();
    ready.catch(() => { if (w) { try { w.terminate(); } catch (e) {} } w = null; ready = null; });
    return ready;
  }
  // the reader holds tens of MB; let it go a minute after the last read so the phone has memory
  // free for its own camera app next time
  let idle = null, busy = 0;
  const stop = () => { if (w) { try { w.terminate(); } catch (e) {} } w = null; ready = null; pending = {}; };
  return {
    /** image: ArrayBuffer (JPEG/PNG). -> { text, tsv } */
    async recognize(buf, opts = {}) {
      clearTimeout(idle); busy++;
      try { await start(); return await call({ type: "recognize", image: buf, ...opts }, [buf]); }
      finally { if (!--busy) idle = setTimeout(stop, 60000); }
    },
    stop,
  };
})();
/** Read one prepared picture: { text, tsv }. opts: { psm, whitelist } */
export const recognize = (buf, opts) => LocalOCR.recognize(buf, opts);
/** A phone photo can be 12+ megapixels; shrink it (long side 2400 px, plenty for reading text)
 *  before handing it over, and free the decoded picture straight after. */
async function smaller(file) {
  if (!window.createImageBitmap) return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const bm = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const k = Math.min(1, 2400 / Math.max(bm.width, bm.height)); const cv = document.createElement("canvas");
    cv.width = Math.round(bm.width * k); cv.height = Math.round(bm.height * k);
    cv.getContext("2d").drawImage(bm, 0, 0, cv.width, cv.height);
    const url = cv.toDataURL("image/jpeg", 0.9); cv.width = cv.height = 0; return url;
  } finally { bm.close && bm.close(); }
}
export async function readPhoto(file) {
  const buf = await (await fetch(await smaller(file))).arrayBuffer();
  return (await LocalOCR.recognize(buf)).text;
}
/** Ask for a photo (camera on phones). Resolves with a File or null. */
export async function choosePhoto() {
  const { pickFiles } = await import("../../services/photo-image.js"); // the same tidy picker as photos
  return (await pickFiles({ camera: true, multiple: false }))[0] || null;
}
