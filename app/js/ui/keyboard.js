// On-screen keyboard handling (mainly iPhone Safari / home-screen app).
// iOS doesn't shrink the page when the keyboard opens: it shrinks the *visual* viewport, and if the
// field being typed in would be covered it shoves the whole screen along to show it — which carried
// pop-ups, and often the field itself, out of sight (Tom, 1 Jan). So:
//  • the moment a field in a pop-up is touched, before the keyboard starts to rise, the pop-up is
//    drawn in the part of the screen the keyboard will leave and the field is scrolled near its top.
//    Nothing is covered, so iOS has no reason to move anything;
//  • the visible area is published as CSS variables and an `html.kb-open` class (css/components.css);
//  • in a pop-up only the pop-up's own content is scrolled, never the page behind it. scrollIntoView
//    isn't used there: on iOS it drags the whole screen too.
const TYPING = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="file"]),textarea,select,[contenteditable="true"]';
const KEY = "fl10-kb"; // how tall this phone's keyboard was last time
const apple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

export function startKeyboardWatch() {
  const vv = window.visualViewport; const root = document.documentElement;
  if (!vv || root.dataset.kbWatch) return; root.dataset.kbWatch = "1";
  let open = false, guess = 0, guessTimer = 0, pageY = null, tall = 0, wide = 0;
  // The height with no keyboard. On some iOS versions innerHeight shrinks along with the visible
  // area, which hid the keyboard from us: keep the tallest seen at this width.
  const full = () => {
    if (wide !== window.innerWidth) { wide = window.innerWidth; tall = 0; }
    return (tall = Math.max(tall, window.innerHeight, root.clientHeight));
  };
  const remembered = () => { let v = 0; try { v = +localStorage.getItem(KEY) || 0; } catch (e) { /* private mode */ } const h = full(); return v > 120 && v < h * 0.7 ? v : Math.round(h * 0.42); };
  const publish = (top, h, kb) => {
    root.style.setProperty("--vv-top", `${Math.round(top)}px`);
    root.style.setProperty("--vv-h", `${Math.round(h)}px`);
    root.style.setProperty("--kb", `${kb}px`);
    root.classList.toggle("kb-open", kb > 0);
  };
  const update = () => {
    const h = full(); const kb = Math.max(0, Math.round(h - vv.height * (vv.scale || 1)));
    open = kb > 120; // anything smaller is the Safari toolbar, not a keyboard
    if (open) { guess = 0; try { if (+localStorage.getItem(KEY) !== kb) localStorage.setItem(KEY, kb); } catch (e) { /* private mode */ } publish(vv.offsetTop, vv.height, kb); }
    else if (guess) publish(vv.offsetTop, h - guess, guess);
    else publish(vv.offsetTop, vv.height, 0);
  };
  const field = () => { const a = document.activeElement; return a && a.matches && a.matches(TYPING) ? a : null; };
  const scroller = (a) => { for (let n = a.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowY; if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight + 1) return n; } return null; };
  const reveal = (a) => {
    if (!a) return; const sheet = a.closest(".sheet");
    if (!sheet) {
      const r = a.getBoundingClientRect(); const top = vv.offsetTop + 56, bottom = vv.offsetTop + vv.height - 24;
      if (r.top < top || r.bottom > bottom) a.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
      return;
    }
    const box = scroller(a); if (!box) return;
    const r = a.getBoundingClientRect(), b = box.getBoundingClientRect();
    // room above for the field's name, and below for a message under it
    const over = r.top - (b.top + 44), under = r.bottom - (b.bottom - 28);
    if (over < 0) box.scrollTop += over; else if (under > 0) box.scrollTop += Math.min(over, under + Math.max(0, b.height / 2 - r.height - 28));
  };
  const steady = () => { // put back a page iOS pushed along behind a pop-up
    const a = field(); if (!a || !a.closest(".sheet") || pageY == null) return;
    if (vv.offsetTop > 1 || Math.abs(window.scrollY - pageY) > 1) window.scrollTo(0, pageY);
  };
  let t = 0; const soon = () => { clearTimeout(t); t = setTimeout(() => { update(); steady(); update(); reveal(field()); }, 60); };
  const expect = (a) => { // a touch on a field in a pop-up: make the room now
    if (open || guess || !apple() || !a.closest(".sheet") || a.matches("select") || a.readOnly || a.disabled || a.inputMode === "none" || /^(date|time|datetime-local|month|color)$/.test(a.type)) return;
    pageY = window.scrollY; guess = remembered(); update(); reveal(a);
    clearTimeout(guessTimer); guessTimer = setTimeout(() => { if (guess) { guess = 0; update(); } }, 1200); // no keyboard came (a real one is plugged in)
  };
  vv.addEventListener("resize", () => { update(); soon(); });
  vv.addEventListener("scroll", update);
  // mousedown is the last thing before the focus, and a finger that's only scrolling never sends it
  document.addEventListener("mousedown", (e) => { const a = e.target.closest && (e.target.closest(TYPING) || e.target.closest("label")?.control); if (a && a.matches(TYPING)) expect(a); }, true);
  document.addEventListener("focusin", (e) => { if (e.target.matches && e.target.matches(TYPING)) { if (pageY == null || !open) pageY = window.scrollY; soon(); setTimeout(soon, 350); } });
  document.addEventListener("focusout", () => setTimeout(() => { if (!field() && guess) { guess = 0; update(); } }, 50));
  update();
}
