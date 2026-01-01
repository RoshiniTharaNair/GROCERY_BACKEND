// src/handler.ts
import "reflect-metadata";
import { AppDataSource } from "./data-source";
import { Family } from "./entities/Family/Family";
import { InventoryProduct } from "./entities/Inventory/InventoryProduct";
import { ProductName } from "./entities/Inventory/ProductName";
import { AutoRestockRule } from "./entities/AutoRestock/AutoRestockRule";
import { Between, IsNull } from "typeorm";

// import controller/service (unchanged)
import { runDueRestocksForFamily } from "./controllers/AutoRestock/auto-restock.controller";

type RestockSummary = {
  familyId: number;
  familyCode?: string | null;
  ruleId: number;
  productLabel?: string | null;
  restockedQty?: number | null;
  unit?: string | null;
  inventoryProductId?: number | null;
  nextRestockAt?: Date | null;
  purchaseCostTotal?: number | null;
  currency?: string | null;
};

export const handler = async () => {
  try {
    await AppDataSource.initialize();
    console.log("✅ Database connected");
    console.log("registered entities:", AppDataSource.entityMetadatas.map(m => m.name));

    // ---------- compute IST "today" properly ----------
    const nowUtc = new Date(); // real now in UTC
    const IST_OFFSET_MINUTES = 5 * 60 + 30; // +05:30
    const offsetMs = IST_OFFSET_MINUTES * 60 * 1000;

    // istNow is "now" shifted into IST nominal time
    const istNow = new Date(nowUtc.getTime() + offsetMs);

    // Use local getters on istNow to get the IST calendar date (year/month/day)
    const istYear = istNow.getFullYear();
    const istMonth = istNow.getMonth(); // 0-indexed
    const istDay = istNow.getDate();
    const istDate = `${istYear}-${String(istMonth + 1).padStart(2, "0")}-${String(istDay).padStart(2, "0")}`;

    // IST midnight (00:00 IST) expressed as UTC instant:
    // UTC = Date.UTC(istYear, istMonth, istDay, 0, 0, 0) - offsetMs
    const startUTCms = Date.UTC(istYear, istMonth, istDay, 0, 0, 0) - offsetMs;
    const endUTCms = startUTCms + 24 * 60 * 60 * 1000;
    const startUTC = new Date(startUTCms);
    const endUTC = new Date(endUTCms);

    console.log(`nowUtc=${nowUtc.toISOString()}  istNow=${istNow.toISOString()}  IST date=${istDate}`);
    console.log(`Searching nextRestockAt between ${startUTC.toISOString()} and ${endUTC.toISOString()} (UTC) for IST ${istDate}`);

    const familyRepo = AppDataSource.getRepository(Family);
    const families = await familyRepo.find({ where: { subscriptionActive: true } });
    console.log(`🔍 Found ${families.length} active families.`);

    const summary: RestockSummary[] = [];

    const arRepo = AppDataSource.getRepository(AutoRestockRule);
    const pnRepo = AppDataSource.getRepository(ProductName);
    const invRepo = AppDataSource.getRepository(InventoryProduct);

    for (const fam of families) {
      console.log(`\n➡️ Processing family ${fam.id} (${fam.familyCode})`);

      // --- 1) display rules scheduled for today's IST date ---
      const scheduledRules = await arRepo.find({
        where: {
          familyId: fam.id,
          isActive: true,
          deletedAt: IsNull(),
          nextRestockAt: Between(startUTC, endUTC),
        },
        relations: ["productName"],
        order: { nextRestockAt: "ASC" }
      });

      if (scheduledRules.length === 0) {
        console.log(`  (no rules scheduled for IST ${istDate})`);
      } else {
        console.log(`  🔔 Rules scheduled for IST ${istDate}:`);
        for (const r of scheduledRules) {
          const label = (r as any).productName?.displayName ?? (r as any).productName?.canonicalName ?? `productNameId:${r.productNameId}`;
          const nextIso = r.nextRestockAt?.toISOString() ?? "NULL";
          console.log(`    • ruleId=${r.id} product=${label} qty=${r.quantity} unit=${r.unit} nextRestockAt=${nextIso} stockedUp=${r.stockedUp} isActive=${r.isActive}`);
        }
      }

      // Optional helpful diagnostic: list all active rules (brief) and why they'd be skipped/applied
      const familyRules = await arRepo.find({
        where: { familyId: fam.id, isActive: true, deletedAt: IsNull() },
        order: { id: "ASC" }
      });

      for (const r of familyRules) {
        const nr = r.nextRestockAt ? new Date(r.nextRestockAt) : null;
        const isDueNow = nr ? nr.getTime() <= nowUtc.getTime() : false;
        const isDueByEndOfIST = nr ? nr.getTime() <= endUTC.getTime() : false;
        // log a short line to explain why runDueRestocks will/won't process it
        console.log(`    rule ${r.id}: next=${nr?.toISOString() ?? "NULL"} | stockedUp=${r.stockedUp} | dueNow=${isDueNow} | dueByEndOfIST=${isDueByEndOfIST}`);
      }

      // --- 2) run due restocks (existing logic) ---
      // NOTE: runDueRestocksForFamily uses `new Date()` internally as "now".
      // If you want to force-apply all rules scheduled for today's IST (even those later today),
      // you can modify runDueRestocksForFamily to accept a `now` param and pass `endUTC` here.
      //
      // Example (requires controller change):
      //   const out = await runDueRestocksForFamily(fam.id, undefined, endUTC);
      //
      // For now we call the unmodified function (only truly-due rules will be applied).
// pass endUTC to treat "now" as end-of-IST-day so rules scheduled for IST date are applied
const out = await runDueRestocksForFamily(fam.id, undefined, endUTC);

      if (!out || !Array.isArray(out.details) || out.updatedCount === 0) {
        console.log(`  (no due restocks applied for family ${fam.id})`);
        continue;
      }

      for (const d of out.details) {
        let productLabel: string | null = null;
        let restockedQty: number | null = null;
        let unit: string | null = null;

        try {
          const rule = await arRepo.findOne({ where: { id: d.ruleId } });
          if (rule) {
            restockedQty = Number(rule.quantity) * Number(d.cyclesApplied || 0);
            unit = rule.unit ?? null;
          }

          if (d.inventoryProductId) {
            const inv = await invRepo.findOne({ where: { id: d.inventoryProductId } });
            if (inv) productLabel = (inv as any).productNameLabel ?? null;
          }

          if (!productLabel && d.productNameId) {
            const pn = await pnRepo.findOne({ where: { id: d.productNameId } });
            if (pn) productLabel = pn.displayName ?? pn.canonicalName;
          }
        } catch (innerErr) {
          console.warn("  (warning reading product/rule info)", innerErr);
        }

        const labelForLog = productLabel ?? `productNameId:${d.productNameId ?? "unknown"}`;
        const costStr =
        d.purchaseCostTotal != null
          ? ` | cost: ${d.purchaseCostTotal} ${d.currency ?? ""}`.trimEnd()
          : "";

      console.log(
        `  ✅ Family ${fam.id} (${fam.familyCode}) restocked -> ${labelForLog} | qty: ${restockedQty ?? "?"} ${unit ?? ""}${costStr} (rule=${d.ruleId})`
      );


        summary.push({
          familyId: fam.id,
          familyCode: fam.familyCode,
          ruleId: d.ruleId,
          productLabel,
          restockedQty,
          unit,
          inventoryProductId: d.inventoryProductId,
          nextRestockAt: d.nextRestockAt,
          purchaseCostTotal: d.purchaseCostTotal ?? null,
          currency: d.currency ?? null,
        });
      }
    }

    await AppDataSource.destroy();
    console.log("🎯 Auto-restock sweep completed");

    return { success: true, familiesProcessed: families.length, restocks: summary, istDate };
  } catch (err) {
    console.error("❌ Error running auto-restock sweep:", err);
    try { await AppDataSource.destroy(); } catch (_) {}
    return { success: false, error: String(err) };
  }
};
