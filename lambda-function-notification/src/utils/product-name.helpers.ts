// src/utils/product-name.helpers.ts
import { AppDataSource } from '../config/data-source';
import { ProductName } from '../entities/Inventory/ProductName';
import { UnitHints } from './measure';

export const norm = (s: string) => (s || '').trim().toLowerCase();

export function mergeDisplayVariant(existing: string | null | undefined, incomingRaw: string) {
  const inc = norm(incomingRaw);
  const parts = (existing ? existing.split(',') : [])
    .map(norm)
    .filter(Boolean);
  if (!parts.includes(inc)) parts.push(inc);
  parts.sort((a, b) => a.localeCompare(b));
  return parts.join(', ');
}

export function mergeVariantIntoProductName(pn: ProductName, incomingLabel: string): boolean {
  const incNorm = norm(incomingLabel);
  const nextDisplay = mergeDisplayVariant(pn.displayName, incomingLabel);
  let changed = nextDisplay !== pn.displayName;
  if (changed) pn.displayName = nextDisplay;

  const tags = Array.isArray(pn.tagsJson) ? [...pn.tagsJson] : [];
  if (!tags.includes(incNorm)) {
    tags.push(incNorm);
    tags.sort((a, b) => a.localeCompare(b));
    pn.tagsJson = tags;
    changed = true;
  }
  return changed;
}

/** Create/merge ProductName row (used by purchase flow) */
export async function findOrCreateProductName(
  familyId: number,
  rawCommon: string,
  displayVariant: string,
  category?: string,
  defaultUnit?: string,
  lowStockQty?: number | string,
  lowStockUnit?: string,
  unitHintsIn?: UnitHints
) {
  const repo = AppDataSource.getRepository(ProductName);
  const canonical = norm(rawCommon);
  const incoming  = norm(displayVariant);

  let row = await repo.findOne({ where: { familyId, canonicalName: canonical } });
  if (!row) {
    row = repo.create({
      familyId,
      canonicalName: canonical,
      displayName: mergeDisplayVariant('', displayVariant),
      category: category ?? null,
      defaultUnit: defaultUnit ?? null,
      lowStockQty: lowStockQty != null ? String(lowStockQty) : null,
      lowStockUnit: lowStockUnit ?? null,
      tagsJson: [incoming],
      unitHints: unitHintsIn ? unitHintsIn : {},
    });
    return await repo.save(row);
  }

  // merge display + tags
  const mergedDisplay = mergeDisplayVariant(row.displayName, displayVariant);
  const tags = Array.isArray(row.tagsJson) ? [...row.tagsJson] : [];
  if (!tags.includes(incoming)) tags.push(incoming);

  let dirty = false;
  if (mergedDisplay !== row.displayName) { row.displayName = mergedDisplay; dirty = true; }
  if (JSON.stringify(tags) !== JSON.stringify(row.tagsJson)) { row.tagsJson = tags; dirty = true; }

  if (defaultUnit && norm(defaultUnit) !== norm(row.defaultUnit || '')) {
    row.defaultUnit = defaultUnit;
    dirty = true;
  }
  if (lowStockQty != null) {
    const nextQtyStr = String(lowStockQty);
    if (nextQtyStr !== (row.lowStockQty ?? null)) { row.lowStockQty = nextQtyStr; dirty = true; }
  }
  if (lowStockUnit && norm(lowStockUnit) !== norm(row.lowStockUnit || '')) {
    row.lowStockUnit = lowStockUnit;
    dirty = true;
  }

  // merge unit hints
  const currentHints = (row as any).unitHints ?? {};
  const nextHints = { ...(currentHints ?? {}), ...(unitHintsIn ?? {}) };
  if (JSON.stringify(nextHints ?? {}) !== JSON.stringify(currentHints)) {
    (row as any).unitHints = nextHints ?? {};
    dirty = true;
  }

  if (dirty) row = await repo.save(row);
  return row;
}
