// controllers/AutoRestock/auto-restock.controller.ts
import { Request, Response } from 'express';
import { AppDataSource } from '../../data-source'; 
import { AutoRestockRule, RestockFreq } from '../../entities/AutoRestock/AutoRestockRule';
import { ProductName } from '../../entities/Inventory/ProductName';
import { InventoryProduct } from '../../entities/Inventory/InventoryProduct';
import { InventoryMovement } from '../../entities/Inventory/InventoryMovement';
import { DeepPartial, IsNull } from 'typeorm';
import * as crypto from 'crypto';

type FamReq = Request & { familyId?: number; userId?: number };

const norm = (s: string) => (s || '').trim().toLowerCase();

// ---------- unit helpers ----------
type BaseUnit = 'ml' | 'gram' | 'unit';
type UnitHints = ProductName['unitHints'];

const UNIT_ALIASES: Record<string, string> = {
  gram: 'g', grams: 'g', gm: 'g', gms: 'g',
  kilogram: 'kg', kilograms: 'kg',
  milligram: 'mg', milligrams: 'mg',
  milliliter: 'ml', milliliters: 'ml', millilitre: 'ml', millilitres: 'ml',
  liter: 'l', liters: 'l', litre: 'l', litres: 'l',
  centiliter: 'cl', centiliters: 'cl', centilitre: 'cl', centilitres: 'cl',
  deciliter: 'dl', deciliters: 'dl', decilitre: 'dl', decilitres: 'dl',
  teaspoon: 'tsp', teaspoons: 'tsp',
  tablespoon: 'tbsp', tablespoons: 'tbsp',
  unit: 'unit', units: 'unit',
  piece: 'unit', pieces: 'unit', pc: 'unit', pcs: 'unit',
};
const SPOON_TO_ML: Record<string, number> = { tsp: 5, tbsp: 15 };
const tok = (s: string) => UNIT_ALIASES[norm(s)] ?? norm(s);

function baseUnitOf(unit: string): BaseUnit {
  const u = tok(unit);
  if (['ml', 'l', 'cl', 'dl', 'tsp', 'tbsp'].includes(u)) return 'ml';
  if (['g', 'kg', 'mg'].includes(u)) return 'gram';
  return 'unit';
}
function toBase(quantity: number, unit: string, base: BaseUnit): number {
  const q = Number(quantity), u = tok(unit);
  if (!Number.isFinite(q)) throw new Error('quantity must be a number');

  if (base === 'ml') {
    if (u === 'l') return q * 1000;
    if (u === 'dl') return q * 100;
    if (u === 'cl') return q * 10;
    if (u === 'ml') return q;
    if (u in SPOON_TO_ML) return q * SPOON_TO_ML[u];
    throw new Error(`Invalid volume unit: ${unit}`);
  }
  if (base === 'gram') {
    if (u === 'kg') return q * 1000;
    if (u === 'mg') return q / 1000;
    if (u === 'g') return q;
    throw new Error(`Invalid weight unit: ${unit}`);
  }
  return q;
}

function toBaseSmart(
  quantity: number,
  unit: string,
  preferredBase: BaseUnit,
  hints?: UnitHints | null
): { baseUnit: BaseUnit; baseQuantity: number } {
  const u = tok(unit);
  const srcBase = baseUnitOf(u);

  if (srcBase === preferredBase) {
    return { baseUnit: srcBase, baseQuantity: toBase(quantity, u, srcBase) };
  }

  if (srcBase === 'ml' && preferredBase === 'gram') {
    const ml = toBase(quantity, u, 'ml');
    if (u === 'tsp' && Number.isFinite(hints?.grams_per_tsp)) {
      return { baseUnit: 'gram', baseQuantity: (ml / 5) * Number(hints!.grams_per_tsp) };
    }
    if (u === 'tbsp' && Number.isFinite(hints?.grams_per_tbsp)) {
      return { baseUnit: 'gram', baseQuantity: (ml / 15) * Number(hints!.grams_per_tbsp) };
    }
    const dens = hints?.density_g_per_ml;
    if (Number.isFinite(dens) && Number(dens) > 0) {
      return { baseUnit: 'gram', baseQuantity: ml * Number(dens) };
    }
    return { baseUnit: 'ml', baseQuantity: ml };
  }

  if (srcBase === 'gram' && preferredBase === 'ml') {
    const g = toBase(quantity, u, 'gram');
    const dens = hints?.density_g_per_ml;
    if (Number.isFinite(dens) && Number(dens) > 0) {
      return { baseUnit: 'ml', baseQuantity: g / Number(dens) };
    }
    return { baseUnit: 'gram', baseQuantity: g };
  }

  if (srcBase === 'unit' && preferredBase === 'gram') {
    const pcs = toBase(quantity, u, 'unit');
    const w = hints?.piece_weight_g;
    if (Number.isFinite(w) && Number(w) > 0) {
      return { baseUnit: 'gram', baseQuantity: pcs * Number(w) };
    }
    return { baseUnit: 'unit', baseQuantity: pcs };
  }

  return { baseUnit: srcBase, baseQuantity: toBase(quantity, u, srcBase) };
}

function computeNormalized(baseQty: number, baseUnit: BaseUnit, hints?: UnitHints | null) {
  if (!hints || !(hints as any).normalized) return { qty: baseQty, unit: baseUnit };
  const kind = String((hints as any).normalized).toLowerCase();
  if (kind === 'gram') {
    if (baseUnit === 'gram') return { qty: baseQty, unit: 'gram' };
    if (baseUnit === 'ml' && (hints as any).density_g_per_ml)
      return { qty: baseQty * Number((hints as any).density_g_per_ml), unit: 'gram' };
    if (baseUnit === 'unit' && (hints as any).piece_weight_g)
      return { qty: baseQty * Number((hints as any).piece_weight_g), unit: 'gram' };
  }
  if (kind === 'ml') {
    if (baseUnit === 'ml') return { qty: baseQty, unit: 'ml' };
    if (baseUnit === 'gram' && (hints as any).density_g_per_ml)
      return { qty: baseQty / Number((hints as any).density_g_per_ml), unit: 'ml' };
  }
  return { qty: baseQty, unit: baseUnit };
}

// ---------- date helpers (for expiry) ----------
const toYMD = (d: Date) => d.toISOString().slice(0, 10);
/** add whole days in UTC (avoids TZ creeping) */
function addDaysUTC(from: Date, days: number) {
  const d = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}
/** Accept either expiryDays or targetExpiryDate (mutually exclusive). */
function resolveExpiryInput(body: any) {
  const hasDays = body.expiryDays != null && String(body.expiryDays).trim() !== '';
  const hasDate = body.targetExpiryDate != null && String(body.targetExpiryDate).trim() !== '';
  if (hasDays && hasDate) throw new Error('Provide either expiryDays or targetExpiryDate, not both');

  if (hasDays) {
    const days = Number(body.expiryDays);
    if (!Number.isFinite(days) || days <= 0) throw new Error('expiryDays must be a positive number');
    return { expiryDays: days as number, targetExpiryDate: toYMD(addDaysUTC(new Date(), days)) };
  }

  const fallback = '2099-12-31';
  const date = hasDate ? String(body.targetExpiryDate) : fallback;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('targetExpiryDate must be YYYY-MM-DD');
  return { expiryDays: null as number | null, targetExpiryDate: date };
}
/** Compute the effective expiry date for a restock that happens "at now". */
function effectiveExpiryForRule(rule: AutoRestockRule, now = new Date()) {
  if (rule.expiryDays && rule.expiryDays > 0) {
    return toYMD(addDaysUTC(now, rule.expiryDays));
  }
  return rule.targetExpiryDate; // fallback if days not configured
}

// ---------- schedule helpers ----------
function addDays(base: Date, days: number): Date {
  const out = new Date(base);
  out.setUTCDate(out.getUTCDate() + days);
  return out;
}
const DOW: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6
};

// Convert mask integer -> string array like ["mon","wed"]
function decodeDaysOfWeekMask(mask: number | null): string[] {
  if (!mask) return [];
  const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const result: string[] = [];
  for (let i = 0; i < 7; i++) {
    if ((mask >> i) & 1) {
      result.push(days[i]);
    }
  }
  return result;
}

function parseDaysOfWeekMask(input: any): number | null {
  if (!input) return null;
  const arr = Array.isArray(input) ? input : [input];
  let mask = 0;
  for (const v of arr) {
    let idx: number | undefined;
    if (typeof v === 'number') idx = v;
    else if (typeof v === 'string') idx = DOW[norm(v)];
    if (idx == null || idx < 0 || idx > 6) continue;
    mask |= (1 << idx);
  }
  return mask || null;
}
const isInMask = (d: Date, mask: number) => ((mask >> d.getUTCDay()) & 1) === 1;
function nextWeekly(fromExclusive: Date, mask: number): Date {
  let cur = new Date(fromExclusive);
  for (let i = 0; i < 7; i++) {
    cur = addDays(cur, 1);
    if (isInMask(cur, mask)) return cur;
  }
  return addDays(fromExclusive, 7); // fallback
}
function clampDom(year: number, monthIndex: number, dom: number) {
  const last = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const d = Math.min(Math.max(1, dom), last);
  return new Date(Date.UTC(year, monthIndex, d));
}
function nextMonthly(fromExclusive: Date, dom: number) {
  const y = fromExclusive.getUTCFullYear();
  const m = fromExclusive.getUTCMonth();
  let cand = clampDom(y, m, dom);
  if (cand <= fromExclusive) cand = clampDom(y, m + 1, dom);
  return cand;
}
function computeInitialNextNow(freq: RestockFreq, opts: { everyDays?: number; dowMask?: number | null; dom?: number | null }) {
  const now = new Date();
  if (freq === 'daily') return addDays(now, 1);
  if (freq === 'custom') return addDays(now, Math.max(1, Number(opts.everyDays || 1)));
  if (freq === 'weekly') return nextWeekly(now, Number(opts.dowMask || 0) || 1); // default Sunday if missing
  // monthly
  return nextMonthly(now, Math.max(1, Number(opts.dom || 1)));
}

function dueCyclesAndNext(rule: AutoRestockRule, now: Date) {
  if (!rule.nextRestockAt) {
    return { cycles: 0, next: computeInitialNextNow(rule.frequencyType, {
      everyDays: rule.everyDays, dowMask: rule.daysOfWeekMask, dom: rule.dayOfMonth
    }) };
  }
  let next = new Date(rule.nextRestockAt);
  let cycles = 0;

  if (rule.frequencyType === 'daily' || rule.frequencyType === 'custom') {
    const msPerDay = 86400000;
    const interval = Math.max(1, rule.frequencyType === 'daily' ? 1 : rule.everyDays) * msPerDay;
    if (next <= now) {
      cycles = Math.floor((now.getTime() - next.getTime()) / interval) + 1;
      next = new Date(next.getTime() + cycles * interval);
    }
    return { cycles, next };
  }

  if (rule.frequencyType === 'weekly') {
    const mask = Number(rule.daysOfWeekMask || 0);
    if (!mask) return { cycles: 0, next: nextWeekly(now, 1) }; // default schedule forward
    while (next <= now) {
      cycles += 1;
      next = nextWeekly(next, mask);
    }
    return { cycles, next };
  }

  // monthly
  const dom = Math.max(1, Number(rule.dayOfMonth || 1));
  while (next <= now) {
    cycles += 1;
    next = nextMonthly(next, dom);
  }
  return { cycles, next };
}

// ---------- ProductName helpers ----------
async function upsertPnCostHints(pn: ProductName, unitCost: number, currency?: string | null) {
  const pnRepo = AppDataSource.getRepository(ProductName);
  const hints = (pn.unitHints ?? {}) as Record<string, any>;
  hints.last_unit_cost = unitCost;
  if (currency) hints.last_cost_currency = currency;
  pn.unitHints = hints as any;
  await pnRepo.save(pn);
}

async function findOrCreateProductNameByString(
  familyId: number,
  name: string,
  defaultUnit?: string | null
): Promise<ProductName> {
  const pnRepo = AppDataSource.getRepository(ProductName);
  const canonical = norm(name);

  const existing = await pnRepo.findOne({
    where: [{ familyId, canonicalName: canonical }],
  });

  if (existing) {
    if (!existing.defaultUnit && defaultUnit) {
      existing.defaultUnit = defaultUnit;
      return await pnRepo.save(existing);
    }
    return existing;
  }

  const payload: DeepPartial<ProductName> = {
    familyId,
    canonicalName: canonical,
    displayName: name,
    defaultUnit: defaultUnit ?? null,
    lowStockQty: null,
    lowStockUnit: null,
    unitHints: {},
  };

  const created = pnRepo.create(payload);
  return await pnRepo.save(created);
}

async function ensureProductNameForRule(
  rule: AutoRestockRule,
  familyId: number
): Promise<ProductName> {
  const pnRepo = AppDataSource.getRepository(ProductName);

  const existing = await pnRepo.findOne({ where: { id: rule.productNameId, familyId } });
  if (existing) {
    if (!existing.defaultUnit && rule.unit) {
      existing.defaultUnit = rule.unit;
      return await pnRepo.save(existing);
    }
    return existing;
  }

  // Create a stub ProductName and re-point the rule
  const payload: DeepPartial<ProductName> = {
    familyId,
    canonicalName: `auto_rule_${rule.id}`,
    displayName: `Auto item #${rule.id}`,
    defaultUnit: rule.unit ?? null,
    unitHints: {},
  };

  const created = pnRepo.create(payload);
  const saved = await pnRepo.save(created);

  const repo = AppDataSource.getRepository(AutoRestockRule);
  rule.productNameId = saved.id;
  await repo.save(rule);

  return saved;
}

/** resolveProductName with optional auto-create capability */
async function resolveProductName(
  familyId: number,
  body: any,
  opts?: { createIfMissing?: boolean; defaultUnitHint?: string | null }
) {
  const pnRepo = AppDataSource.getRepository(ProductName);

  if (body.productNameId) {
    const pn = await pnRepo.findOne({ where: { id: Number(body.productNameId), familyId } });
    if (!pn) throw new Error('productNameId not found in your family');
    return pn;
  }

  if (body.productName) {
    const canonical = norm(body.productName);
    const pn = await pnRepo
      .createQueryBuilder('pn')
      .where('pn.family_id = :familyId', { familyId })
      .andWhere('(LOWER(pn.canonical_name) = :canonical OR pn.display_name ILIKE :like)', {
        canonical, like: `%${body.productName}%`,
      })
      .orderBy('pn.canonical_name', 'ASC')
      .getOne();

    if (pn) {
      if (!pn.defaultUnit && opts?.defaultUnitHint) {
        pn.defaultUnit = opts.defaultUnitHint;
        await pnRepo.save(pn);
      }
      return pn;
    }

    if (opts?.createIfMissing) {
      return await findOrCreateProductNameByString(
        familyId,
        String(body.productName),
        opts?.defaultUnitHint ?? String(body.unit ?? '')
      );
    }
    throw new Error('productName not found in your family');
  }

  throw new Error('Provide productNameId or productName');
}

// ---------- inventory write ----------
async function applyRestockToInventory(
  familyId: number,
  userId: number | undefined,
  pn: ProductName,
  amountQty: number,
  amountUnit: string,
  targetLocation: string,
  targetExpiryDate: string,
  purchaseCostTotal?: number | null
) {
  const invRepo = AppDataSource.getRepository(InventoryProduct);
  const moveRepo = AppDataSource.getRepository(InventoryMovement);

  const hints = ((pn as any).unitHints ?? {}) as UnitHints;

  const preferred: BaseUnit =
    (baseUnitOf(amountUnit) === 'ml' && (hints as any)?.density_g_per_ml) ? 'gram' :
    (baseUnitOf(amountUnit) === 'unit' && (hints as any)?.piece_weight_g) ? 'gram' :
    baseUnitOf(amountUnit);

  const { baseUnit, baseQuantity: baseDelta } =
    toBaseSmart(Number(amountQty), String(amountUnit), preferred, hints);

  const existing = await invRepo.findOne({
    where: {
      familyId,
      productNameId: pn.id,
      expiryDate: targetExpiryDate,
      location: targetLocation,
      baseUnit,
      isDepleted: false,
      deletedAt: IsNull(),
    },
  });

  const displayName = (pn as any).displayName ?? pn.canonicalName;
  const unitForDisplay = String(amountUnit);

  let saved: InventoryProduct;

  if (!existing) {
    const payload: DeepPartial<InventoryProduct> = {
      batchId: crypto.randomUUID(),
      familyId,
      addedByUserId: userId ?? null,
      productId: null,
      productNameId: pn.id,
      productNameLabel: displayName,
      quantity: Number(amountQty),
      unit: unitForDisplay,
      baseQuantity: Number(baseDelta),
      baseUnit,
      ...(() => {
        const n = computeNormalized(Number(baseDelta), baseUnit, hints);
        return { normalizedQuantity: Number(n.qty), normalizedUnit: String(n.unit) };
      })(),
      location: targetLocation,
      expiryDate: targetExpiryDate,
      source: 'AUTO_RESTOCK',
      isRecalled: false,
      isDepleted: false,
      imageUrl: null,
      purchaseCostTotal: purchaseCostTotal != null ? Number(purchaseCostTotal) : null,
      batchUnitHints: null,
    };
    saved = await invRepo.save(invRepo.create(payload));
  } else {
    // Merge quantities
    existing.baseQuantity = Number(existing.baseQuantity || 0) + Number(baseDelta);
    if (tok(existing.unit) === tok(unitForDisplay)) {
      existing.quantity = Number(existing.quantity || 0) + Number(amountQty);
    }
    const after = computeNormalized(Number(existing.baseQuantity), existing.baseUnit as BaseUnit, hints);
    existing.normalizedQuantity = Number(after.qty);
    existing.normalizedUnit = String(after.unit);
    existing.isDepleted = Number(existing.baseQuantity) <= 0;
    existing.updatedAt = new Date();

    // Merge cost (accumulate) if provided
    if (purchaseCostTotal != null) {
      const prev = Number(existing.purchaseCostTotal || 0);
      existing.purchaseCostTotal = prev + Number(purchaseCostTotal);
    }

    saved = await invRepo.save(existing);
  }

  // Movement
  await moveRepo.save(
    moveRepo.create({
      familyId,
      inventoryProductId: saved.id,
      deltaBaseQuantity: Number(baseDelta),
      reason: 'AUTO_RESTOCK',
      createdAt: new Date(),
    } as any)
  );

  return saved;
}

export async function runDueRestocksForFamily(
  familyId: number,
  userId?: number,
  nowOverride?: Date
) {
  const repo = AppDataSource.getRepository(AutoRestockRule);
  const now = nowOverride ?? new Date(); // use override when provided

  const rules = await repo.find({
    where: { familyId, isActive: true, stockedUp: true, deletedAt: IsNull() },
  });

  const details: any[] = [];

  for (const rule of rules) {
    const { cycles, next } = dueCyclesAndNext(rule, now);
    if (cycles <= 0) continue;

    const pn = await ensureProductNameForRule(rule, familyId);

    const totalQty = Number(rule.quantity) * cycles;
    const effectiveExpiry = effectiveExpiryForRule(rule, now);

    // cost: unitCost * total quantity (if defined)
    const costTotal = Number.isFinite(rule.unitCost as number)
      ? Number(rule.unitCost) * totalQty
      : null;

    const batch = await applyRestockToInventory(
      familyId,
      userId,
      pn,
      totalQty,
      rule.unit,
      rule.targetLocation,
      effectiveExpiry,
      costTotal
    );

    rule.lastRestockAt = now;
    rule.nextRestockAt = next;
    await repo.save(rule);

    details.push({
      ruleId: rule.id,
      cyclesApplied: cycles,
      inventoryProductId: batch.id,
      nextRestockAt: next,
      expiryDate: effectiveExpiry,
      purchaseCostTotal: costTotal,
    });
  }

  return { updatedCount: details.length, details };
}

// ---------- CRUD & actions ----------
export const createAutoRestock = async (req: FamReq, res: Response) => {
  if (!AppDataSource.isInitialized) return res.status(500).json({ error: 'DB not initialized' });
  const familyId = req.familyId; if (!familyId) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const pn = await resolveProductName(familyId, req.body, {
      createIfMissing: true,
      defaultUnitHint: String(req.body.unit || '').trim() || null,
    });
    const qty = Number(req.body.quantity);
    const unit = String(req.body.unit || '').trim();
    if (!Number.isFinite(qty) || qty <= 0) return res.status(400).json({ error: 'quantity must be > 0' });
    if (!unit) return res.status(400).json({ error: 'unit is required' });

    const freq: RestockFreq = String(req.body.frequencyType || 'daily').toLowerCase() as RestockFreq;

    // parse extra knobs
    const everyDays = Number(req.body.everyDays ?? req.body.intervalDays ?? 0);
    const dowMask   = parseDaysOfWeekMask(req.body.daysOfWeek);
    const dom       = req.body.dayOfMonth != null ? Number(req.body.dayOfMonth) : null;

    // validate per frequency
    if (freq === 'custom' && !(everyDays > 0)) {
      return res.status(400).json({ error: 'For custom (every X days), provide everyDays > 0' });
    }
    if (freq === 'weekly' && !(dowMask && dowMask > 0)) {
      return res.status(400).json({ error: 'For weekly, provide daysOfWeek like ["sun","tue"] or [0,2]' });
    }
    if (freq === 'monthly' && !(dom && dom >= 1 && dom <= 31)) {
      return res.status(400).json({ error: 'For monthly, provide dayOfMonth in 1..31' });
    }

    const location = String(req.body.targetLocation || 'AutoRestock');

    // expiryDays OR targetExpiryDate
    const { expiryDays, targetExpiryDate } = resolveExpiryInput(req.body);

    const repo = AppDataSource.getRepository(AutoRestockRule);

    // prevent duplicate active rule for same product
    const exists = await repo.findOne({ where: { familyId, productNameId: pn.id, deletedAt: IsNull() } });
    if (exists) return res.status(409).json({ error: 'Rule already exists for this product' });

    const next = computeInitialNextNow(freq, { everyDays, dowMask, dom });

    const rule = repo.create({
      familyId,
      productNameId: pn.id,
      quantity: qty,
      unit,
      frequencyType: freq,
      everyDays: freq === 'daily' ? 1 : (freq === 'custom' ? everyDays : (freq === 'weekly' ? 7 : 30)),
      daysOfWeekMask: freq === 'weekly' ? (dowMask ?? 1) : null,
      dayOfMonth: freq === 'monthly' ? (dom ?? 1) : null,
      stockedUp: req.body.stockedUp !== false,
      isActive: req.body.isActive !== false,
      targetLocation: location,
      targetExpiryDate,
      expiryDays,
      unitCost: Number.isFinite(req.body.unitCost) ? Number(req.body.unitCost) : null,
      currency: req.body.currency ? String(req.body.currency) : null,
      lastRestockAt: null,
      nextRestockAt: next,
      deletedAt: null,
    });

    await repo.save(rule);

    // set PN defaultUnit if missing
    if (!(pn as any).defaultUnit && unit) {
      const pnRepo = AppDataSource.getRepository(ProductName);
      pn.defaultUnit = unit;
      await pnRepo.save(pn);
    }

    // optionally persist cost hint on PN
    if (Number.isFinite(req.body.unitCost)) {
      await upsertPnCostHints(pn, Number(req.body.unitCost), rule.currency ?? null);
    }

    return res.status(201).json({ message: 'Auto restock rule created', rule });
  } catch (e: any) {
    return res.status(400).json({ error: e.message || 'Failed to create auto restock rule' });
  }
};

export const listAutoRestock = async (req: FamReq, res: Response) => {
  if (!AppDataSource.isInitialized) {
    return res.status(500).json({ error: 'DB not initialized' });
  }
  const familyId = req.familyId;
  if (!familyId) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const repo = AppDataSource.getRepository(AutoRestockRule);
    const rows = await repo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.productName', 'pn')
      .where('r.family_id = :familyId', { familyId })
      .andWhere('r.deleted_at IS NULL')
      .orderBy('pn.canonical_name', 'ASC')
      .addOrderBy('r.id', 'ASC')
      .getMany();

      const toRuleDto = (r: AutoRestockRule) => {
        const totalCost =
          r.unitCost != null ? Number(r.unitCost) * Number(r.quantity) : 0;
      
        return {
          id: r.id,
          familyId: r.familyId,
          productNameId: r.productNameId,
      
          // ⬇️ use the full joined entity as-is
          productName: r.productName || null,
      
          quantity: r.quantity,
          unit: r.unit,
      
          frequencyType: r.frequencyType,
          everyDays: r.everyDays, // kept for consistency
          daysOfWeek:
            r.frequencyType === 'weekly'
              ? decodeDaysOfWeekMask(r.daysOfWeekMask ?? null)
              : [],
          dayOfMonth: r.frequencyType === 'monthly' ? r.dayOfMonth : null,
      
          stockedUp: r.stockedUp,
          isActive: r.isActive,
      
          targetLocation: r.targetLocation,
          targetExpiryDate: r.targetExpiryDate,
          expiryDays: r.expiryDays,
      
          unitCost: r.unitCost,
          currency: r.currency,
          totalCost,
      
          lastRestockAt: r.lastRestockAt,
          nextRestockAt: r.nextRestockAt,
      
          createdAt: r.createdAt,
          updatedAt: r.updatedAt,
        };
      };      

    const rules = rows.map(toRuleDto);

    return res.status(200).json({
      familyId,
      total: rules.length,
      rules,
    });
  } catch (e: any) {
    return res.status(400).json({ error: e.message || 'Failed to list rules' });
  }
};

export const getAutoRestock = async (req: FamReq, res: Response) => {
  if (!AppDataSource.isInitialized) {
    return res.status(500).json({ error: 'DB not initialized' });
  }
  const familyId = req.familyId;
  if (!familyId) return res.status(401).json({ error: 'Unauthorized' });

  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid id' });
  }

  try {
    const repo = AppDataSource.getRepository(AutoRestockRule);
    const r = await repo
      .createQueryBuilder('r')
      .leftJoinAndSelect('r.productName', 'pn')
      .where('r.id = :id AND r.family_id = :familyId', { id, familyId })
      .andWhere('r.deleted_at IS NULL')
      .getOne();

    if (!r) {
      return res.status(404).json({ error: 'Rule not found' });
    }

    const totalCost =
    r.unitCost != null ? Number(r.unitCost) * Number(r.quantity) : 0;
  
  const rule = {
    id: r.id,
    familyId: r.familyId,
    productNameId: r.productNameId,
  
    // ⬇️ use the full joined entity as-is
    productName: r.productName || null,
  
    quantity: r.quantity,
    unit: r.unit,
  
    frequencyType: r.frequencyType,
    everyDays: r.everyDays,
    daysOfWeek:
      r.frequencyType === 'weekly'
        ? decodeDaysOfWeekMask(r.daysOfWeekMask ?? null)
        : [],
    dayOfMonth: r.frequencyType === 'monthly' ? r.dayOfMonth : null,
  
    stockedUp: r.stockedUp,
    isActive: r.isActive,
  
    targetLocation: r.targetLocation,
    targetExpiryDate: r.targetExpiryDate,
    expiryDays: r.expiryDays,
  
    unitCost: r.unitCost,
    currency: r.currency,
    totalCost,
  
    lastRestockAt: r.lastRestockAt,
    nextRestockAt: r.nextRestockAt,
  
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
  
  return res.status(200).json({ rule });
  

    return res.status(200).json({ rule });
  } catch (e: any) {
    return res.status(400).json({ error: e.message || 'Failed to get rule' });
  }
};

export const updateAutoRestock = async (req: FamReq, res: Response) => {
  if (!AppDataSource.isInitialized) return res.status(500).json({ error: 'DB not initialized' });
  const familyId = req.familyId; if (!familyId) return res.status(401).json({ error: 'Unauthorized' });
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });

  try {
    const repo = AppDataSource.getRepository(AutoRestockRule);
    const rule = await repo.findOne({ where: { id, familyId, deletedAt: IsNull() } });
    if (!rule) return res.status(404).json({ error: 'Rule not found' });

    if (req.body.productNameId || req.body.productName) {
      const pn = await resolveProductName(familyId, req.body, {
        createIfMissing: true,
        defaultUnitHint: String(req.body.unit ?? rule.unit ?? '') || null,
      });
      rule.productNameId = pn.id;

      // align PN defaultUnit if missing
      if (!pn.defaultUnit && (req.body.unit || rule.unit)) {
        const pnRepo = AppDataSource.getRepository(ProductName);
        pn.defaultUnit = String(req.body.unit ?? rule.unit);
        await pnRepo.save(pn);
      }

      // if updating cost, also push to PN hints
      if (Number.isFinite(req.body.unitCost)) {
        await upsertPnCostHints(pn, Number(req.body.unitCost), req.body.currency ?? rule.currency ?? null);
      }
    }
    if (req.body.quantity !== undefined) {
      const q = Number(req.body.quantity);
      if (!Number.isFinite(q) || q <= 0) return res.status(400).json({ error: 'quantity must be > 0' });
      rule.quantity = q;
    }
    if (req.body.unit !== undefined) {
      const u = String(req.body.unit || '').trim();
      if (!u) return res.status(400).json({ error: 'unit must be non-empty' });
      rule.unit = u;
    }

    // cost fields
    if (req.body.unitCost !== undefined) {
      rule.unitCost = Number.isFinite(req.body.unitCost) ? Number(req.body.unitCost) : null;
    }
    if (req.body.currency !== undefined) {
      rule.currency = req.body.currency ? String(req.body.currency) : null;
    }

    let freq = (req.body.frequencyType ?? rule.frequencyType) as RestockFreq;
    rule.frequencyType = freq;

    const everyDays = req.body.everyDays ?? req.body.intervalDays;
    const dowMask = req.body.daysOfWeek ? parseDaysOfWeekMask(req.body.daysOfWeek) : rule.daysOfWeekMask;
    const domRaw  = req.body.dayOfMonth != null ? Number(req.body.dayOfMonth) : rule.dayOfMonth;

    if (freq === 'daily') {
      rule.everyDays = 1;
      rule.daysOfWeekMask = null;
      rule.dayOfMonth = null;
    } else if (freq === 'custom') {
      const d = Number(everyDays ?? rule.everyDays);
      if (!(d > 0)) return res.status(400).json({ error: 'everyDays must be > 0 for custom' });
      rule.everyDays = d;
      rule.daysOfWeekMask = null;
      rule.dayOfMonth = null;
    } else if (freq === 'weekly') {
      const m = Number(dowMask || 0);
      if (!m) return res.status(400).json({ error: 'Provide daysOfWeek for weekly rule' });
      rule.everyDays = 7;
      rule.daysOfWeekMask = m;
      rule.dayOfMonth = null;
    } else {
      const dom = Number(domRaw || 1);
      if (!(dom >= 1 && dom <= 31)) return res.status(400).json({ error: 'dayOfMonth must be 1..31' });
      rule.everyDays = 30; // not used for monthly advance, kept for compatibility
      rule.dayOfMonth = dom;
      rule.daysOfWeekMask = null;
    }

    if (req.body.stockedUp !== undefined) rule.stockedUp = !!req.body.stockedUp;
    if (req.body.isActive  !== undefined) rule.isActive  = !!req.body.isActive;
    if (req.body.targetLocation !== undefined) rule.targetLocation = String(req.body.targetLocation || 'AutoRestock');

    // expiry config (mutually exclusive)
    if ('expiryDays' in req.body || 'targetExpiryDate' in req.body) {
      const { expiryDays, targetExpiryDate } = resolveExpiryInput(req.body);
      rule.expiryDays = expiryDays;
      rule.targetExpiryDate = targetExpiryDate;
    }

    // Recompute next if asked or missing
    if (req.body.recomputeNext === true || !rule.nextRestockAt) {
      rule.nextRestockAt = computeInitialNextNow(rule.frequencyType, {
        everyDays: rule.everyDays, dowMask: rule.daysOfWeekMask, dom: rule.dayOfMonth
      });
    }

    await repo.save(rule);
    return res.status(200).json({ message: 'Rule updated', rule });
  } catch (e: any) {
    return res.status(400).json({ error: e.message || 'Failed to update rule' });
  }
};

export const deleteAutoRestock = async (req: FamReq, res: Response) => {
  if (!AppDataSource.isInitialized) return res.status(500).json({ error: 'DB not initialized' });
  const familyId = req.familyId; if (!familyId) return res.status(401).json({ error: 'Unauthorized' });
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });

  try {
    const repo = AppDataSource.getRepository(AutoRestockRule);
    const r = await repo.createQueryBuilder()
      .update(AutoRestockRule)
      .set({ deletedAt: new Date() })
      .where('id = :id AND family_id = :familyId AND deleted_at IS NULL', { id, familyId })
      .execute();
    if ((r.affected || 0) === 0) return res.status(404).json({ error: 'Rule not found or already deleted' });
    return res.status(200).json({ message: 'Rule deleted' });
  } catch (e: any) {
    return res.status(400).json({ error: e.message || 'Failed to delete rule' });
  }
};

export const setStockedUp = async (req: FamReq, res: Response) => {
  if (!AppDataSource.isInitialized) return res.status(500).json({ error: 'DB not initialized' });
  const familyId = req.familyId; if (!familyId) return res.status(401).json({ error: 'Unauthorized' });
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });

  const value = !!req.body.stockedUp;

  try {
    const repo = AppDataSource.getRepository(AutoRestockRule);
    const rule = await repo.findOne({ where: { id, familyId, deletedAt: IsNull() } });
    if (!rule) return res.status(404).json({ error: 'Rule not found' });

    rule.stockedUp = value;
    if (value && (!rule.nextRestockAt || rule.nextRestockAt < new Date())) {
      rule.nextRestockAt = computeInitialNextNow(rule.frequencyType, {
        everyDays: rule.everyDays, dowMask: rule.daysOfWeekMask, dom: rule.dayOfMonth
      });
    }
    await repo.save(rule);
    return res.status(200).json({ message: 'Stocked state updated', stockedUp: rule.stockedUp });
  } catch (e: any) {
    return res.status(400).json({ error: e.message || 'Failed to update stocked state' });
  }
};

// Run auto-restock for all due rules in this family
export const runDueRestocks = async (req: FamReq, res: Response) => {
  if (!AppDataSource.isInitialized) return res.status(500).json({ error: 'DB not initialized' });
  const familyId = req.familyId; if (!familyId) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const out = await runDueRestocksForFamily(familyId, req.userId);
    return res.status(200).json({ message: 'Auto-restock run complete', ...out });
  } catch (e: any) {
    return res.status(400).json({ error: e.message || 'Failed to run due restocks' });
  }
};

// Restock one rule immediately (ignores schedule), then schedule next
export const restockNow = async (req: FamReq, res: Response) => {
  if (!AppDataSource.isInitialized) return res.status(500).json({ error: 'DB not initialized' });
  const familyId = req.familyId; if (!familyId) return res.status(401).json({ error: 'Unauthorized' });
  const id = Number(req.params.id);
  if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid id' });

  try {
    const repo = AppDataSource.getRepository(AutoRestockRule);

    const rule = await repo.findOne({ where: { id, familyId, deletedAt: IsNull(), isActive: true, stockedUp: true } });
    if (!rule) return res.status(404).json({ error: 'Rule not found or inactive/stocked off' });

    // ensure ProductName exists (create stub if missing)
    const pn = await ensureProductNameForRule(rule, familyId);

    const effectiveExpiry = effectiveExpiryForRule(rule, new Date());

    // cost resolution:
    // prefer request overrides: costTotal OR unitCost; else fall back to rule.unitCost
    let costTotal: number | null = null;
    if (req.body && Number.isFinite(req.body.costTotal)) {
      costTotal = Number(req.body.costTotal);
    } else if (req.body && Number.isFinite(req.body.unitCost)) {
      costTotal = Number(req.body.unitCost) * Number(rule.quantity);
      // also update ProductName cost hints if an override was provided
      await upsertPnCostHints(pn, Number(req.body.unitCost), req.body.currency ?? rule.currency ?? null);
    } else if (Number.isFinite(rule.unitCost as number)) {
      costTotal = Number(rule.unitCost) * Number(rule.quantity);
    }

    await applyRestockToInventory(
      familyId,
      req.userId,
      pn,
      Number(rule.quantity),
      rule.unit,
      rule.targetLocation,
      effectiveExpiry,
      costTotal
    );

    const now = new Date();
    const { next } = dueCyclesAndNext({
      ...rule,
      nextRestockAt: computeInitialNextNow(rule.frequencyType, {
        everyDays: rule.everyDays, dowMask: rule.daysOfWeekMask, dom: rule.dayOfMonth
      })
    } as AutoRestockRule, now);

    rule.lastRestockAt = now;
    rule.nextRestockAt = next;
    await repo.save(rule);

    return res.status(200).json({
      message: 'Restocked now',
      ruleId: rule.id,
      nextRestockAt: rule.nextRestockAt,
      expiryDate: effectiveExpiry,
      purchaseCostTotal: costTotal
    });
  } catch (e: any) {
    return res.status(400).json({ error: e.message || 'Failed to restock now' });
  }
};
