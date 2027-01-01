// Three faults Tom hit on the iPhone (1 Jan 2027): typing in a pop-up shoved the screen out of sight,
// Open on a notice loaded its page behind the pop-up list, and Print did nothing.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import * as H from "./harness.mjs";
import { seedBeef } from "./beef-seed.mjs";
const IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
let env, p, lid;
before(async () => {
  env = await H.setup();
  const context = await env.browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: IOS });
  await context.addInitScript(() => {
    const vv = new EventTarget(); let h = 844, top = 0, shrink = false; const real = Object.getOwnPropertyDescriptor(window, "innerHeight");
    Object.defineProperties(vv, { height: { get: () => h }, offsetTop: { get: () => top }, width: { get: () => innerWidth }, offsetLeft: { get: () => 0 }, scale: { get: () => 1 } });
    Object.defineProperty(window, "visualViewport", { get: () => vv, configurable: true });
    Object.defineProperty(window, "innerHeight", { get: () => (shrink ? h : real.get.call(window)), configurable: true });
    window.__kb = (open, { pan = 0, inner = false } = {}) => { h = open ? 844 - 336 : 844; top = open ? pan : 0; shrink = inner; vv.dispatchEvent(new Event("resize")); vv.dispatchEvent(new Event("scroll")); };
    window.print = () => { window.__printed = true; };
    window.__shared = []; navigator.canShare = () => true; navigator.share = async (d) => { if (window.__refuse) { window.__refuse = false; throw new DOMException("tap", "NotAllowedError"); } window.__shared.push(d); };
  });
  p = await H.phone(env, { context, verified: true }); await H.signUp(p); await H.onboard(p, { types: ["beef"] }); lid = await seedBeef(p);
});
after(async () => { await env.close(); });
const inSight = (sel, bottom) => p.evaluate(([sel, bottom]) => { const a = [...document.querySelectorAll(sel)].pop(); const r = a.getBoundingClientRect(); const b = a.closest(".sheet-body").getBoundingClientRect(); return { ok: r.top >= b.top && r.bottom <= Math.min(b.bottom, bottom), top: r.top, bottom: r.bottom, body: [b.top, b.bottom] }; }, [sel, bottom]);

for (const inner of [false, true]) test(`a field low down a pop-up is in sight before the keyboard rises, and stays there${inner ? " (iOS that shrinks innerHeight)" : ""}`, async () => {
  await H.go(p, `/l/${lid}/today`); await H.settle(p, 400); await p.evaluate(() => window.scrollTo(0, 120)); const y = await p.evaluate(() => scrollY);
  await p.evaluate(async () => { const { openSheet } = await import("./js/ui/sheet.js"); const b = document.createElement("div"); b.innerHTML = Array.from({ length: 9 }, (_, i) => `<div class="field"><label for="k${i}">Field ${i}</label><input id="k${i}" name="k${i}" type="text"></div>`).join(""); const f = document.createElement("button"); f.className = "btn"; f.textContent = "Save"; openSheet({ title: "Long one", body: b, footer: f }); });
  await H.settle(p, 500);
  for (const i of [6, 8, 0]) {
    await p.locator(`#k${i}`).tap(); // no keyboard event yet: this is the moment iOS decides whether to shove the screen
    const now = await inSight(`#k${i}`, 844 - 300); assert.ok(now.ok, `field ${i} at once: ${JSON.stringify(now)}`);
    await p.evaluate((inner) => window.__kb(true, { inner }), inner); await H.settle(p, 500);
    const later = await inSight(`#k${i}`, 844 - 336); assert.ok(later.ok, `field ${i} with the keyboard: ${JSON.stringify(later)}`);
    assert.ok(await p.evaluate(() => document.documentElement.classList.contains("kb-open")));
    assert.ok((await p.locator(".sheet-foot .btn").last().boundingBox()).y < 844 - 336, "Save still shows");
    assert.equal(await p.evaluate(() => scrollY), y, "the page behind hasn't moved");
  }
  await p.evaluate(() => { document.activeElement.blur(); window.__kb(false); }); await H.settle(p, 300);
  assert.ok(!(await p.evaluate(() => document.documentElement.classList.contains("kb-open")))); await p.locator(".sheet [data-sheet-cancel]").last().click(); await H.settle(p, 400);
});

test("Open on a notice in the pop-up list shows its page, with the list put away", async () => {
  await H.go(p, "/farm/today"); await H.settle(p, 1200);
  await p.getByRole("button", { name: /more things? to know/ }).click(); await H.settle(p, 500);
  const a = p.locator(".sheet .a-actions a").last(); const href = await a.getAttribute("href"); await a.click(); await H.settle(p, 1000);
  assert.equal(await p.locator(".sheet").count(), 0, "the list is closed"); assert.equal(await p.evaluate(() => location.hash.split("#")[1]), href.split("#")[1]);
  assert.ok(await p.locator(".screen").last().isVisible());
  // a tapped phone notification does the same
  await p.evaluate(async () => { const { openSheet } = await import("./js/ui/sheet.js"); openSheet({ title: "Anything", body: document.createElement("p") }); }); await H.settle(p, 400);
  await p.evaluate(async (l) => (await import("./js/ui/sheet.js")).openScreen(`#/l/${l}/paperwork`), lid); await H.settle(p, 800);
  assert.equal(await p.locator(".sheet").count(), 0); assert.match(p.url(), /paperwork$/);
});

test("Print on an iPhone makes a PDF and opens the share screen", async () => {
  const save = async (n) => { const { bytes, name, type } = await p.evaluate(async () => { const f = window.__shared.at(-1).files[0]; return { bytes: [...new Uint8Array(await f.arrayBuffer())], name: f.name, type: f.type }; }); const b = Buffer.from(bytes); assert.equal(b.subarray(0, 5).toString(), "%PDF-"); assert.equal(type, "application/pdf"); if (process.env.SHOT_DIR) await writeFile(`${process.env.SHOT_DIR}/${n}.pdf`, b); return { b, name, pages: +/\/Count (\d+)/.exec(b.toString("latin1"))[1] }; };
  await H.go(p, `/l/${lid}/paperwork/medicine`); await H.settle(p, 600); await p.locator("[data-print]").last().click(); await H.settle(p, 900);
  let r = await save("pdf-medicine"); assert.ok(r.pages >= 1); assert.match(r.name, /\.pdf$/); assert.equal(await p.evaluate(() => !!window.__printed), false); assert.equal(await p.locator(".print-float").count(), 0, "tidied up");
  await H.go(p, `/l/${lid}/paperwork/register`); await H.settle(p, 600); await p.locator("[data-print]").last().click(); await H.settle(p, 900); r = await save("pdf-register");
  // the phone wants another tap: one button does it
  await p.evaluate(() => { window.__refuse = true; }); const n = await p.evaluate(() => window.__shared.length);
  await H.go(p, `/l/${lid}/paperwork/inspect`); await H.settle(p, 700);
  await p.locator("[data-pdf]").click(); await H.settle(p, 1500); await p.getByRole("button", { name: "Print, send or save" }).click(); await H.settle(p, 500);
  assert.equal(await p.evaluate(() => window.__shared.length), n + 1); r = await save("pdf-pack"); assert.ok(r.pages >= 8, `pack pages ${r.pages}`);
  const mc = await p.evaluate(async () => { const { makePdf } = await import("./js/ui/print.js"); const { officialHtml } = await import("./js/content/daera-forms.js"); void officialHtml; const { file } = await makePdf(`<table><thead><tr><th>Head</th></tr></thead><tbody>${Array.from({ length: 90 }, (_, i) => `<tr><td>Row ${i} £5 ✓ → “ok”</td></tr>`).join("")}</tbody></table>`, "", "Long"); return [...new Uint8Array(await file.arrayBuffer())]; });
  const long = Buffer.from(mc); assert.ok(+/\/Count (\d+)/.exec(long.toString("latin1"))[1] >= 3, "a long table runs over pages"); if (process.env.SHOT_DIR) await writeFile(`${process.env.SHOT_DIR}/pdf-long.pdf`, long);
  assert.deepEqual(p.errors, []);
});
