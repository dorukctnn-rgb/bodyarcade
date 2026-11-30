// The first visit (30 Nov 2026): the home page opens a small window at once. It asks for two numbers, height and weight (they make
// the calorie count right and stay on this device), and its one button starts Road Run, the 3D runner that moves the whole body, for
// FIRST_SECONDS. "Skip and play" starts the same round without the numbers. Closing the window (Escape, outside, the X) leaves the
// player on the home page and the window does not come back. Pure parts (units, parsing) are exported for the tests.
import { html, type SafeHtml } from '../../../core/ui/html.ts';
import { icon } from '../../../core/ui/icons.ts';
import type { ViewContext } from '../context.ts';

export type Units = 'metric' | 'imperial';

/** The units a page starts with: feet and pounds where people measure that way (US, Liberia, Myanmar), else centimetres and kilograms. */
export function unitsFor(locale: string | undefined): Units {
  return /-(US|LR|MM)$/i.test(locale ?? '') ? 'imperial' : 'metric';
}

export interface FirstRunNumbers { heightCm: number | null; weightKg: number | null }

const num = (v: string | null | undefined): number | null => {
  const t = (v ?? '').trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

/**
 * The two numbers from the form, in centimetres and kilograms. Empty fields are null (the player may give one, both or none);
 * a field that is not a number or is out of range makes the whole answer 'bad'.
 */
export function parseFirstRun(units: Units, f: { cm?: string | null; kg?: string | null; ft?: string | null; inch?: string | null; lb?: string | null }): FirstRunNumbers | 'bad' {
  let heightCm: number | null;
  let weightKg: number | null;
  if (units === 'metric') {
    heightCm = num(f.cm);
    weightKg = num(f.kg);
  } else {
    const ft = num(f.ft);
    const inch = num(f.inch);
    if (Number.isNaN(ft) || Number.isNaN(inch)) return 'bad';
    heightCm = ft === null && inch === null ? null : ((ft ?? 0) * 12 + (inch ?? 0)) * 2.54;
    const lb = num(f.lb);
    weightKg = lb === null || Number.isNaN(lb) ? lb : lb * 0.45359237;
  }
  if (Number.isNaN(heightCm) || Number.isNaN(weightKg)) return 'bad';
  if (heightCm !== null && (heightCm < 90 || heightCm > 250)) return 'bad';
  if (weightKg !== null && (weightKg < 20 || weightKg > 350)) return 'bad';
  return {
    heightCm: heightCm === null ? null : Math.round(heightCm),
    weightKg: weightKg === null ? null : Math.round(weightKg * 10) / 10,
  };
}

export interface FirstRunView { units: Units; bad: boolean; heightCm: number | null; weightKg: number | null }

export function firstRunHtml(ctx: ViewContext, v: FirstRunView): SafeHtml {
  const t = ctx.i18n;
  const metric = v.units === 'metric';
  const totalIn = v.heightCm === null ? null : Math.round(v.heightCm / 2.54);
  const fields = metric
    ? html`<label class="fr-field"><span>${t.t('firstrun.height')}</span><span class="fr-input"><input name="cm" inputmode="decimal" autocomplete="off" value="${v.heightCm ?? ''}" placeholder="170" data-key="cm" autofocus><em>${t.t('firstrun.cm')}</em></span></label>
       <label class="fr-field"><span>${t.t('firstrun.weight')}</span><span class="fr-input"><input name="kg" inputmode="decimal" autocomplete="off" value="${v.weightKg ?? ''}" placeholder="70" data-key="kg"><em>${t.t('firstrun.kg')}</em></span></label>`
    : html`<div class="fr-field"><span id="fr-h">${t.t('firstrun.height')}</span><span class="fr-pair" role="group" aria-labelledby="fr-h">
         <span class="fr-input"><input name="ft" inputmode="numeric" autocomplete="off" value="${totalIn === null ? '' : Math.floor(totalIn / 12)}" placeholder="5" data-key="ft" aria-label="${t.t('firstrun.ft')}" autofocus><em>${t.t('firstrun.ft')}</em></span>
         <span class="fr-input"><input name="inch" inputmode="numeric" autocomplete="off" value="${totalIn === null ? '' : totalIn % 12}" placeholder="7" data-key="inch" aria-label="${t.t('firstrun.in')}"><em>${t.t('firstrun.in')}</em></span></span></div>
       <label class="fr-field"><span>${t.t('firstrun.weight')}</span><span class="fr-input"><input name="lb" inputmode="decimal" autocomplete="off" value="${v.weightKg === null ? '' : Math.round(v.weightKg / 0.45359237)}" placeholder="155" data-key="lb"><em>${t.t('firstrun.lb')}</em></span></label>`;
  return html`<form class="fr" data-firstrun novalidate>
    <button type="button" class="fr-x" data-dialog-close="dismissed" aria-label="${t.t('common.close')}">${icon('close')}</button>
    <h2 class="ba-h3" id="fr-title">${t.t('firstrun.title')}</h2>
    <p id="fr-body" class="fr-lead">${t.t('firstrun.body')}</p>
    <div class="fr-units" role="radiogroup" aria-label="${t.t('firstrun.height')}">
      <button type="button" role="radio" aria-checked="${metric ? 'true' : 'false'}" data-fr-units="metric" data-key="u-m">${t.t('firstrun.metric')}</button>
      <button type="button" role="radio" aria-checked="${metric ? 'false' : 'true'}" data-fr-units="imperial" data-key="u-i">${t.t('firstrun.imperial')}</button>
    </div>
    <div class="fr-fields">${fields}</div>
    ${v.bad ? html`<p class="fr-bad" role="alert">${t.t('firstrun.bad')}</p>` : ''}
    <p class="fr-note">${t.t('firstrun.note')}</p>
    <div class="fr-actions">
      <button type="submit" class="ba-btn ba-btn--primary ba-btn--lg" data-key="go">${icon('play')}<span>${t.t('firstrun.start')}</span></button>
      <button type="button" class="ba-btn ba-btn--ghost" data-fr-skip data-key="skip">${t.t('firstrun.skip')}</button>
    </div>
  </form>`;
}
