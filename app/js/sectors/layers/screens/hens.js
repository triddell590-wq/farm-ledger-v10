// Laying hens → Hens (design 2026-12-03). Built in full in the next step of the plan.
import { html } from "../../../core/html.js";
import { largeTitle } from "../../../screens/common.js";
import { liveScreen } from "./live.js";
export default async function hens(ctx) { return liveScreen(ctx, { title: "Hens", tab: "hens", depth: 0, paint: () => html`<div>${largeTitle("Hens")}</div>` }); }
