// src/utils/measure.ts
// Single source of truth for units, conversions, hints, and small helpers.

export type BaseUnit = 'ml' | 'gram' | 'unit';

export type UnitSystem = 'us' | 'imperial' | 'ca';

export type UnitHints = {
  grams_per_tsp?: number;
  grams_per_tbsp?: number;
  density_g_per_ml?: number;
  piece_weight_g?: number;

  // spoon & cup overrides (defaults below)
  tsp_ml?: number;   // default 5
  tbsp_ml?: number;  // default 15
  cup_ml?: number;   // default depends on system (US=240, CA=250)
  fl_oz_ml?: number; // default depends on system (US=29.5735, IMP=28.4131)
  pint_ml?: number;  // system-dependent
  quart_ml?: number; // system-dependent
  gallon_ml?: number;// system-dependent

  // Choose a regional system; default is 'us'
  system?: UnitSystem;

  normalized?: 'gram' | 'ml' | 'kcal' | 'serving';
};

// ---- string helpers ----
export const norm = (s: string) => (s || '').trim().toLowerCase();

// ---------------- Canonical tokens + aliases ----------------
// IMPORTANT: These canonical keys must match what the UI/controllers expect
export const UNIT_ALIASES: Record<string, string> = {
  // metric weights
  gram: 'g', grams: 'g', gm: 'g', gms: 'g', g: 'g',
  kilogram: 'kg', kilograms: 'kg', kg: 'kg',
  milligram: 'mg', milligrams: 'mg', mg: 'mg',

  // metric volumes
  milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml', ml: 'ml',
  liter: 'l', liters: 'l', litre: 'l', litres: 'l', l: 'l',
  centiliter: 'cl', centiliters: 'cl', centilitre: 'cl', centilitres: 'cl', cl: 'cl',
  deciliter: 'dl', deciliters: 'dl', decilitre: 'dl', decilitres: 'dl', dl: 'dl',

  // cooking spoons (volume)
  teaspoon: 'tsp', teaspoons: 'tsp', tsp: 'tsp',
  tablespoon: 'tbsp', tablespoons: 'tbsp', tbsp: 'tbsp',

  // US & Imperial customary volume
  'fl oz': 'fl_oz', floz: 'fl_oz', 'fluid ounce': 'fl_oz', 'fluid ounces': 'fl_oz', fl_oz: 'fl_oz',
  fl: 'fl_oz',
  fluid: 'fl_oz',
  cup: 'cup', cups: 'cup', c: 'cup', // common recipe shorthand
  pint: 'pint', pints: 'pint', pt: 'pint',
  quart: 'quart', quarts: 'quart', qt: 'quart',
  gallon: 'gallon', gallons: 'gallon', gal: 'gallon',

  // US customary weight
  ounce: 'oz', ounces: 'oz', oz: 'oz',
  pound: 'lb', pounds: 'lb', lb: 'lb', lbs: 'lb',

  // generic counts
  unit: 'unit', units: 'unit', each: 'unit', piece: 'unit', pieces: 'unit', pc: 'unit', pcs: 'unit',
  item: 'unit', items: 'unit', egg: 'unit', eggs: 'unit',
  pack: 'pack', packet: 'pack', packets: 'pack', box: 'pack', bag: 'pack', bottle: 'pack', jar: 'pack', can: 'pack', case: 'pack',
  dozen: 'dozen', doz: 'dozen',

  // common culinary count nouns → treat as 'unit' base (1:1)
  clove: 'unit', cloves: 'unit',
  slice: 'unit', slices: 'unit',
  sprig: 'unit', sprigs: 'unit',
  pod: 'unit', pods: 'unit',
  stick: 'unit', sticks: 'unit',
  bunch: 'unit', bunches: 'unit',
  head: 'unit', heads: 'unit',
};

export const tok = (s: string) => UNIT_ALIASES[norm(s)] ?? norm(s);

// fixed factors (defaults; can be overridden by hints where relevant)
export const SPOON_TO_ML_DEFAULT: Record<string, number> = { tsp: 5, tbsp: 15 };
const DEFAULT_DENSITY_G_PER_ML = 0.8;

// ---- Regional volume maps (ml per unit) ----
// US customary
const USVOL_TO_ML: Record<string, number> = {
  fl_oz: 29.5735,
  cup:   240,        // US "nutrition" cup
  pint:  473.176,    // US liquid pint
  quart: 946.353,
  gallon: 3785.41,
};
// Imperial (Canada/UK)
const IMPVOL_TO_ML: Record<string, number> = {
  fl_oz: 28.4131,
  cup:   284.131,    // Traditional Imperial "gill-based" cup (~ 10 fl oz) - rarely used directly
  pint:  568.261,
  quart: 1136.52,
  gallon: 4546.09,
};
// Canada practical (modern): metric cup 250 ml + Imperial fl_oz/pint/quart/gallon
const CAVOL_TO_ML: Record<string, number> = {
  fl_oz: 28.4131,
  cup:   250,        // Canadian/metric measuring cup
  pint:  568.261,
  quart: 1136.52,
  gallon: 4546.09,
};

// US customary base factors (to g) — unchanged
const USWT_TO_G: Record<string, number> = {
  oz: 28.3495,
  lb: 453.592,
};

// count helpers
const COUNT_TO_UNIT: Record<string, number> = {
  unit: 1,
  pack: 1,    // treat pack as 1 unit; keep pack-size elsewhere if needed
  dozen: 12,
};

export const round3 = (n: number) => Math.round(n * 1000) / 1000;

// ---- unit-hint utils ----
export const sanitizeUnitHints = (h: any | null | undefined): UnitHints | undefined => {
  if (!h || typeof h !== 'object') return undefined;
  const out: UnitHints = {};
  const isNum = (v: any) => Number.isFinite(Number(v));
  if (isNum(h.grams_per_tsp))  out.grams_per_tsp  = Number(h.grams_per_tsp);
  if (isNum(h.grams_per_tbsp)) out.grams_per_tbsp = Number(h.grams_per_tbsp);
  if (isNum(h.density_g_per_ml)) out.density_g_per_ml = Number(h.density_g_per_ml);
  if (isNum(h.piece_weight_g)) out.piece_weight_g = Number(h.piece_weight_g);
  if (isNum(h.tsp_ml))  out.tsp_ml  = Number(h.tsp_ml);
  if (isNum(h.tbsp_ml)) out.tbsp_ml = Number(h.tbsp_ml);
  if (isNum(h.cup_ml))  out.cup_ml  = Number(h.cup_ml);
  if (isNum(h.fl_oz_ml)) out.fl_oz_ml = Number(h.fl_oz_ml);
  if (isNum(h.pint_ml)) out.pint_ml = Number(h.pint_ml);
  if (isNum(h.quart_ml)) out.quart_ml = Number(h.quart_ml);
  if (isNum(h.gallon_ml)) out.gallon_ml = Number(h.gallon_ml);
  if (typeof h.system === 'string') {
    const sys = String(h.system).toLowerCase();
    if (sys === 'us' || sys === 'imperial' || sys === 'ca') out.system = sys as UnitSystem;
  }
  if (typeof h.normalized === 'string') out.normalized = h.normalized as any;
  return Object.keys(out).length ? out : undefined;
};

export const mergeUnitHints = (oldH?: UnitHints | null, incH?: UnitHints): UnitHints | undefined =>
  incH ? { ...(oldH ?? {}), ...incH } : (oldH ?? undefined);

// ---- helpers to resolve regional volume factors ----
function systemOf(hints?: UnitHints | null): UnitSystem {
  return (hints?.system ?? 'us');
}

function volFactorMlFor(unitTok: string, hints?: UnitHints | null): number {
  // direct overrides win
  if (unitTok === 'tsp'  && Number(hints?.tsp_ml)  > 0) return Number(hints!.tsp_ml);
  if (unitTok === 'tbsp' && Number(hints?.tbsp_ml) > 0) return Number(hints!.tbsp_ml);
  if (unitTok === 'cup'  && Number(hints?.cup_ml)  > 0) return Number(hints!.cup_ml);
  if (unitTok === 'fl_oz'&& Number(hints?.fl_oz_ml)> 0) return Number(hints!.fl_oz_ml);
  if (unitTok === 'pint' && Number(hints?.pint_ml) > 0) return Number(hints!.pint_ml);
  if (unitTok === 'quart'&& Number(hints?.quart_ml)> 0) return Number(hints!.quart_ml);
  if (unitTok === 'gallon'&&Number(hints?.gallon_ml)>0) return Number(hints!.gallon_ml);

  // spoons default (same across systems)
  if (unitTok === 'tsp')  return SPOON_TO_ML_DEFAULT.tsp;
  if (unitTok === 'tbsp') return SPOON_TO_ML_DEFAULT.tbsp;

  // choose map by system
  const sys = systemOf(hints);
  const map = sys === 'imperial' ? IMPVOL_TO_ML : (sys === 'ca' ? CAVOL_TO_ML : USVOL_TO_ML);

  if (unitTok in map) return map[unitTok as keyof typeof map];

  // metric volumes handled elsewhere; unknown → NaN
  return NaN;
}

// ---- conversions ----
export function baseUnitOf(unit: string): BaseUnit {
  const u = tok(unit);
  // volume dimension
  if (['ml', 'l', 'cl', 'dl', 'tsp', 'tbsp', 'fl_oz', 'cup', 'pint', 'quart', 'gallon'].includes(u)) return 'ml';
  // weight dimension
  if (['g', 'kg', 'mg', 'oz', 'lb'].includes(u)) return 'gram';
  // everything else is a count
  return 'unit';
}

/** dimension-preserving conversion (no weight↔volume bridging here) */
export function toBase(quantity: number, unit: string, base: BaseUnit, hints?: UnitHints | null): number {
  const q = Number(quantity);
  const u = tok(unit);
  if (!Number.isFinite(q)) throw new Error('quantity must be a number');

  if (base === 'ml') {
    // metric volumes
    if (u === 'l')  return q * 1000;
    if (u === 'dl') return q * 100;
    if (u === 'cl') return q * 10;
    if (u === 'ml') return q;
    // spoons / customary volume (region-aware)
    const f = volFactorMlFor(u, hints);
    if (Number.isFinite(f)) return q * f;
    throw new Error(`Invalid volume unit: ${unit}`);
  }

  if (base === 'gram') {
    // metric weights
    if (u === 'kg') return q * 1000;
    if (u === 'mg') return q / 1000;
    if (u === 'g')  return q;
    // US customary weight
    if (u in USWT_TO_G) return q * USWT_TO_G[u];
    throw new Error(`Invalid weight unit: ${unit}`);
  }

  // base === 'unit'
  if (u in COUNT_TO_UNIT) return q * COUNT_TO_UNIT[u];
  // treat unknown count nouns as 1:1 pieces
  return q;
}

/** smart bridge volume↔weight↔piece using hints, returns resolved base */
export function toBaseSmart(
  quantity: number,
  unit: string,
  preferredBase: BaseUnit,
  hints?: UnitHints | null
): { baseUnit: BaseUnit; baseQuantity: number } {
  const u = tok(unit);
  const srcBase = baseUnitOf(u);

  if (srcBase === preferredBase) {
    return { baseUnit: srcBase, baseQuantity: toBase(quantity, u, srcBase, hints) };
  }

  // volume (incl. tsp/tbsp/customary) → grams via hints
  if (srcBase === 'ml' && preferredBase === 'gram') {
    const ml = toBase(quantity, u, 'ml', hints);
    // explicit spoon masses win if input is tsp/tbsp
    if ((u === 'tsp') && hints?.grams_per_tsp && hints.grams_per_tsp > 0) {
      const tsp_ml = hints.tsp_ml ?? SPOON_TO_ML_DEFAULT.tsp;
      return { baseUnit: 'gram', baseQuantity: (ml / tsp_ml) * hints.grams_per_tsp };
    }
    if ((u === 'tbsp') && hints?.grams_per_tbsp && hints.grams_per_tbsp > 0) {
      const tbsp_ml = hints.tbsp_ml ?? SPOON_TO_ML_DEFAULT.tbsp;
      return { baseUnit: 'gram', baseQuantity: (ml / tbsp_ml) * hints.grams_per_tbsp };
    }
    let density = hints?.density_g_per_ml;
    if (density === undefined) density = DEFAULT_DENSITY_G_PER_ML;
    if (density > 0) {
      return { baseUnit: 'gram', baseQuantity: ml * density };
    }
    // no bridge → keep ml
    return { baseUnit: 'ml', baseQuantity: ml };
  }

  // grams → ml using density
  if (srcBase === 'gram' && preferredBase === 'ml') {
    const g = toBase(quantity, u, 'gram', hints);
    let density = hints?.density_g_per_ml;
    if (density === undefined) density = DEFAULT_DENSITY_G_PER_ML;
    if (density > 0) {
      return { baseUnit: 'ml', baseQuantity: g / density };
    }
    return { baseUnit: 'gram', baseQuantity: g };
  }

  // pieces → grams using piece weight
  if (srcBase === 'unit' && preferredBase === 'gram') {
    const pcs = toBase(quantity, u, 'unit', hints);
    if (hints?.piece_weight_g && hints.piece_weight_g > 0) {
      return { baseUnit: 'gram', baseQuantity: pcs * hints.piece_weight_g };
    }
    return { baseUnit: 'unit', baseQuantity: pcs };
  }

  // fallback (no bridging possible)
  return { baseUnit: srcBase, baseQuantity: toBase(quantity, u, srcBase, hints) };
}

/** base→display (dimension-preserving; supports tsp/tbsp and region-aware US/Imperial/CA volumes) */
export function fromBase(baseQty: number, base: BaseUnit, targetUnit: string, hints?: UnitHints | null): number {
  const u = tok(targetUnit);

  if (base === 'ml') {
    if (u === 'ml') return baseQty;
    if (u === 'l')  return baseQty / 1000;
    if (u === 'dl') return baseQty / 100;
    if (u === 'cl') return baseQty / 10;
    // spoons/customary (region-aware + overrides)
    const f = volFactorMlFor(u, hints);
    if (Number.isFinite(f)) return baseQty / f;
    throw new Error(`Cannot convert ml base to unit "${targetUnit}"`);
  }

  if (base === 'gram') {
    if (u === 'g')  return baseQty;
    if (u === 'kg') return baseQty / 1000;
    if (u === 'mg') return baseQty * 1000;
    if (u in USWT_TO_G) return baseQty / USWT_TO_G[u];
    throw new Error(`Cannot convert gram base to unit "${targetUnit}"`);
  }

  // base === 'unit'
  if (u === 'unit' || u === 'pack') return baseQty;
  if (u === 'dozen') return baseQty / 12;
  return baseQty; // unknown count nouns treated 1:1
}

/** base→display with hints (g→tsp/tbsp/unit etc.) */
export function fromBaseSmart(baseQty: number, base: BaseUnit, targetUnit: string, hints?: UnitHints | null): number {
  const u = tok(targetUnit);
  if (base === 'ml') return fromBase(baseQty, base, u, hints);

  if (base === 'gram') {
    if (u === 'tsp') {
      if (hints?.grams_per_tsp && hints.grams_per_tsp > 0) return baseQty / hints.grams_per_tsp;
      let dens = hints?.density_g_per_ml;
      if (dens === undefined) dens = DEFAULT_DENSITY_G_PER_ML;
      if (dens > 0) {
        const tsp_ml = hints?.tsp_ml ?? SPOON_TO_ML_DEFAULT.tsp;
        return (baseQty / dens) / tsp_ml;
      }
      throw new Error('Cannot convert g -> tsp without grams_per_tsp or density_g_per_ml');
    }
    if (u === 'tbsp') {
      if (hints?.grams_per_tbsp && hints.grams_per_tbsp > 0) return baseQty / hints.grams_per_tbsp;
      let dens = hints?.density_g_per_ml;
      if (dens === undefined) dens = DEFAULT_DENSITY_G_PER_ML;
      if (dens > 0) {
        const tbsp_ml = hints?.tbsp_ml ?? SPOON_TO_ML_DEFAULT.tbsp;
        return (baseQty / dens) / tbsp_ml;
      }
      throw new Error('Cannot convert g -> tbsp without grams_per_tbsp or density_g_per_ml');
    }
    if (u === 'unit') {
      if (hints?.piece_weight_g && hints.piece_weight_g > 0) return baseQty / hints.piece_weight_g;
      throw new Error('Cannot convert g -> unit without piece_weight_g');
    }
    // handle other volume units (region-aware)
    const targetBase = baseUnitOf(u);
    if (targetBase === 'ml') {
      let dens = hints?.density_g_per_ml;
      if (dens === undefined) dens = DEFAULT_DENSITY_G_PER_ML;
      if (dens > 0) {
        const ml = baseQty / dens;
        return fromBase(ml, 'ml', u, hints);
      }
      throw new Error('Cannot convert gram to volume without density_g_per_ml');
    }
    // handle plain US weights too
    if (u in USWT_TO_G || ['g','kg','mg'].includes(u)) return fromBase(baseQty, 'gram', u, hints);
  }
  return fromBase(baseQty, base, u, hints);
}

/** normalize base qty using hints’ normalized strategy (optional) */
export function computeNormalized(baseQty: number, baseUnit: BaseUnit, hints?: UnitHints) {
  if (!hints || !hints.normalized) return { qty: baseQty, unit: baseUnit };
  const kind = String(hints.normalized).toLowerCase();

  if (kind === 'gram') {
    if (baseUnit === 'gram') return { qty: baseQty, unit: 'gram' };
    if (baseUnit === 'ml' && hints.density_g_per_ml) return { qty: baseQty * Number(hints.density_g_per_ml), unit: 'gram' };
    if (baseUnit === 'unit' && hints.piece_weight_g) return { qty: baseQty * Number(hints.piece_weight_g), unit: 'gram' };
  }
  if (kind === 'ml') {
    if (baseUnit === 'ml') return { qty: baseQty, unit: 'ml' };
    if (baseUnit === 'gram' && hints.density_g_per_ml) return { qty: baseQty / Number(hints.density_g_per_ml), unit: 'ml' };
  }
  if (kind === 'kcal' && (hints as any).kcal_per_100g && baseUnit === 'gram') {
    return { qty: (baseQty * Number((hints as any).kcal_per_100g)) / 100, unit: 'kcal' };
  }
  if (kind === 'serving') {
    const per = Number((hints as any).serving_size_g ?? 0) || Number((hints as any).serving_size_ml ?? 0);
    if (per > 0) return { qty: baseQty / per, unit: 'serving' };
  }
  return { qty: baseQty, unit: baseUnit };
}

/** convert base→target with practical fallbacks (used in listings) */
export function toUnitWithFallback(
  baseQty: number,
  baseUnit: BaseUnit,
  targetUnitRaw: string,
  hints?: UnitHints | null
): number {
  const targetUnit = tok(targetUnitRaw);
  try {
    return fromBaseSmart(baseQty, baseUnit, targetUnit, hints);
  } catch {
    // graceful tsp/tbsp defaults if hints missing (keep previous behavior)
    const DEFAULT_G_PER_TSP = 4;
    const DEFAULT_G_PER_TBSP = 12;
    if (baseUnit === 'gram' && targetUnit === 'tsp') return baseQty / DEFAULT_G_PER_TSP;
    if (baseUnit === 'gram' && targetUnit === 'tbsp') return baseQty / DEFAULT_G_PER_TBSP;
  }
  return NaN;
}

// ---- text/quantity helpers used by consume flows ----
const FRACTION_RX = /^\s*(\d+)\s*\/\s*(\d+)\s*$/i;
export function parseMaybeFraction(n: number | string | undefined | null): number | undefined {
  if (n === undefined || n === null) return undefined;
  if (typeof n === 'number') return n;
  const s = String(n).trim();
  if (!s) return undefined;
  const m = s.match(FRACTION_RX);
  if (m) {
    const a = Number(m[1]), b = Number(m[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && b !== 0) return a / b;
  }
  const v = Number(s);
  return Number.isFinite(v) ? v : undefined;
}

const EXTRA_ALIASES: Record<string,string> = {
  packet: 'unit', pack: 'unit', pkt: 'unit',
  piece: 'unit', pieces: 'unit',
  half: 'HALF_KEYWORD', quarter: 'QUARTER_KEYWORD'
};
export function normalizeRequestedUnit(u?: string | null): string | undefined {
  if (!u) return undefined;
  const t = tok(u);
  return EXTRA_ALIASES[t] ? EXTRA_ALIASES[t] : t;
}

// ---- recipe defaults + PN hint parsing ----
export function parseUnitHintsFromProductName(pn: any): UnitHints {
  const out: UnitHints = {};
  const tags = Array.isArray(pn?.tagsJson) ? pn.tagsJson : [];
  for (const raw of tags) {
    const s = String(raw || '').toLowerCase().trim();
    let m: RegExpExecArray | null;
    if ((m = /^gptsp[:=]\s*([\d.]+)$/.exec(s))) out.grams_per_tsp = Number(m[1]);
    else if ((m = /^gptbsp[:=]\s*([\d.]+)$/.exec(s))) out.grams_per_tbsp = Number(m[1]);
    else if ((m = /^(?:density|density_g_per_ml)[:=]\s*([\d.]+)$/.exec(s))) out.density_g_per_ml = Number(m[1]);
    else if ((m = /^piece_weight_g[:=]\s*([\d.]+)$/.exec(s))) out.piece_weight_g = Number(m[1]);

    // system or per-unit overrides via tags (optional)
    else if ((m = /^system[:=]\s*(us|imperial|ca)$/.exec(s))) (out as any).system = m[1] as UnitSystem;
    else if ((m = /^cup_ml[:=]\s*([\d.]+)$/.exec(s))) out.cup_ml = Number(m[1]);
    else if ((m = /^fl_oz_ml[:=]\s*([\d.]+)$/.exec(s))) out.fl_oz_ml = Number(m[1]);
    else if ((m = /^pint_ml[:=]\s*([\d.]+)$/.exec(s))) out.pint_ml = Number(m[1]);
    else if ((m = /^quart_ml[:=]\s*([\d.]+)$/.exec(s))) out.quart_ml = Number(m[1]);
    else if ((m = /^gallon_ml[:=]\s*([\d.]+)$/.exec(s))) out.gallon_ml = Number(m[1]);
  }
  const j = (pn as any).unitHints || (pn as any).unit_hints;
  if (j && typeof j === 'object') Object.assign(out, j);
  return out;
}

// ---- NO per-canonical defaults ----
export const withDefaults = (_canonicalName: string, catalog: UnitHints): UnitHints => catalog;
export const mergeHints = (catalog?: UnitHints | null, batch?: UnitHints | null): UnitHints =>
  ({ ...(catalog || {}), ...(batch || {}) });
