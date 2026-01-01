import { initFirebaseOnce } from "./lib/firebase-init";
import * as admin from "firebase-admin";

import "reflect-metadata";
import { AppDataSource } from "./data-source";
import { UserNotificationSettings } from "./entities/UserNotificationSettings/UserNotificationSettings";
import { NotificationLog } from "./entities/Notification/NotificationLog";
import { ProductName } from "./entities/Inventory/ProductName";
import { InventoryProduct } from "./entities/Inventory/InventoryProduct";
import { AutoRestockRule } from "./entities/AutoRestock/AutoRestockRule";
import { UserFcmToken } from "./entities/UserFcmToken/UserFcmToken";
import { DateTime } from "luxon";
import { Between, IsNull, Repository } from "typeorm";
import { fromBaseSmart, BaseUnit, UnitHints, round3 } from "./utils/measure";

/** ---------- Config ---------- */
const WINDOW_MINUTES = Number(process.env.NOTIFICATION_WINDOW_MINUTES ?? 5);
const DEDUPE_TO_DB   = (process.env.DEDUPE_TO_DB ?? "true") === "true";
const EXPIRING_SOON_DAYS = Math.min(Math.max(Number(process.env.EXPIRING_SOON_DAYS ?? 5), 1), 5);
const DRY_RUN        = (process.env.DRY_RUN ?? "false").toLowerCase() === "true";
const VERBOSE_LOGS   = (process.env.VERBOSE_LOGS ?? "true").toLowerCase() === "true";
const EXPIRED_NOTIFY_WINDOW_DAYS = Math.max(1, Number(process.env.EXPIRED_NOTIFY_WINDOW_DAYS ?? 7));

/** ---------- small utils ---------- */
function chunkArray<T>(arr: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/* ---------- convert helper ---------- */
function convertBatchToDefault(ip: InventoryProduct, pn: ProductName) {
  const def = pn.defaultUnit?.trim();
  if (!def) return { quantity: Number(ip.quantity ?? 0), unit: String(ip.unit ?? "unit") };
  const hints = (pn as any).unitHints as UnitHints | undefined;
  try {
    const val = fromBaseSmart(Number(ip.baseQuantity ?? 0), ip.baseUnit as BaseUnit, def, hints);
    if (Number.isFinite(val)) return { quantity: round3(Number(val)), unit: def };
  } catch { /* ignore */ }
  return { quantity: Number(ip.quantity ?? 0), unit: String(ip.unit ?? "unit") };
}

/* ---------- computeFamilyAlerts ---------- */
async function computeFamilyAlerts(familyId: number, days: number) {
  const pnRepo = AppDataSource.getRepository(ProductName);
  const ipRepo = AppDataSource.getRepository(InventoryProduct);

  const pns = await pnRepo.find({
    where: { familyId, deletedAt: IsNull() },
    select: ["id","canonicalName","displayName","defaultUnit","lowStockQty","lowStockUnit","unitHints"],
  });
  const pnById = new Map<number, ProductName>();
  for (const pn of pns) pnById.set(pn.id, pn);

  const expiredRows = await ipRepo.createQueryBuilder("ip")
    .where("ip.family_id = :familyId", { familyId })
    .andWhere("ip.deleted_at IS NULL")
    .andWhere("ip.is_depleted = false")
    .andWhere("ip.expiry_date < CURRENT_DATE")
    .andWhere(`ip.expiry_date >= (CURRENT_DATE - (:days || ' days')::interval)::date`, { days: String(EXPIRED_NOTIFY_WINDOW_DAYS) })
    .getMany();

  const expiringRows = await ipRepo.createQueryBuilder("ip")
    .where("ip.family_id = :familyId", { familyId })
    .andWhere("ip.deleted_at IS NULL")
    .andWhere("ip.is_depleted = false")
    .andWhere("ip.expiry_date >= CURRENT_DATE")
    .andWhere(`ip.expiry_date <= (CURRENT_DATE + (:days || ' days')::interval)::date`, { days: String(days) })
    .getMany();

  const nonExpiredRows = await ipRepo.createQueryBuilder("ip")
    .where("ip.family_id = :familyId", { familyId })
    .andWhere("ip.deleted_at IS NULL")
    .andWhere("ip.is_depleted = false")
    .andWhere("ip.expiry_date >= CURRENT_DATE")
    .getMany();

  const invByPn = new Map<number, InventoryProduct[]>();
  for (const r of nonExpiredRows) {
    const key = Number(r.productNameId ?? -1);
    if (key <= 0) continue;
    const arr = invByPn.get(key) ?? [];
    arr.push(r);
    invByPn.set(key, arr);
  }

  const expired = expiredRows
    .filter(r => Number(r.baseQuantity ?? 0) > 0)
    .map(r => {
      const pn = pnById.get(Number(r.productNameId ?? -1));
      const conv = pn ? convertBatchToDefault(r, pn) : { quantity: Number(r.quantity ?? 0), unit: String(r.unit ?? "unit") };
      return { productNameLabel: r.productNameLabel ?? pn?.displayName ?? pn?.canonicalName, expiryDate: r.expiryDate, quantity: conv.quantity, unit: conv.unit };
    });

  const expiringSoon = expiringRows
    .filter(r => Number(r.baseQuantity ?? 0) > 0)
    .map(r => {
      const pn = pnById.get(Number(r.productNameId ?? -1));
      const conv = pn ? convertBatchToDefault(r, pn) : { quantity: Number(r.quantity ?? 0), unit: String(r.unit ?? "unit") };
      return { productNameLabel: r.productNameLabel ?? pn?.displayName ?? pn?.canonicalName, expiryDate: r.expiryDate, quantity: conv.quantity, unit: conv.unit };
    });

  const lowStock: Array<any> = [];
  const outOfStock: Array<any> = [];

  for (const pn of pns) {
    const items = invByPn.get(pn.id) ?? [];
    const totalBaseQty = items.reduce((s, it) => s + Number(it.baseQuantity ?? 0), 0);

    if (items.length > 0 && totalBaseQty <= 0) {
      outOfStock.push({ productId: pn.id, canonicalName: pn.canonicalName, displayName: pn.displayName ?? null });
      continue;
    }

    if (pn.lowStockQty == null || !pn.lowStockUnit) continue;
    const thresholdQty = Number(pn.lowStockQty);
    if (!Number.isFinite(thresholdQty) || thresholdQty < 0) continue;

    let totalInThresholdUnit = 0;
    let anyConvertible = false;
    for (const it of items) {
      try {
        const v = fromBaseSmart(Number(it.baseQuantity || 0), it.baseUnit as BaseUnit, String(pn.lowStockUnit), pn.unitHints as UnitHints);
        if (Number.isFinite(v)) {
          totalInThresholdUnit += Number(v);
          anyConvertible = true;
        }
      } catch { /* ignore */ }
    }

    if ((anyConvertible && totalInThresholdUnit <= thresholdQty) || (!anyConvertible && items.length === 0)) {
      lowStock.push({
        productId: pn.id,
        canonicalName: pn.canonicalName,
        displayName: pn.displayName ?? null,
        threshold: { qty: thresholdQty, unit: pn.lowStockUnit },
        totalInThresholdUnit: anyConvertible ? round3(totalInThresholdUnit) : null,
      });
    }
  }

  return { expired, expiringSoon, lowStock, outOfStock };
}

/* ---------- NotificationLog helper ---------- */
async function persistNotificationLog(
  logRepo: Repository<NotificationLog>,
  payload: { userId: number; type: string; message?: string | null; meta?: any | null; }
) {
  try {
    const ent = logRepo.create({
      userId: payload.userId,
      type: payload.type,
      message: payload.message ?? null,
      meta: payload.meta ?? null,
    } as Partial<NotificationLog>);
    await logRepo.save(ent);
  } catch (err) {
    console.warn("⚠️ Failed to save NotificationLog", err);
  }
}

/* ---------- schedule: compute next_notification_at ---------- */
function computeNextNotificationAt(u: UserNotificationSettings, fromUtc: DateTime): Date | null {
  const tz = u.timezone?.trim() || "UTC";
  const localFrom = fromUtc.setZone(tz);

  const parts = String(u.notificationTimeLocal || "09:00").split(":").map(n => Number(n));
  const hh = parts[0] ?? 9, mm = parts[1] ?? 0, ss = parts[2] ?? 0;

  const freq = (u.notificationFrequency || "daily") as string;
  const atToday = localFrom.set({ hour: hh, minute: mm, second: ss, millisecond: 0 });
  const bumpToTomorrow = () => atToday.plus({ days: 1 });

  let nextLocal: DateTime;
  if (freq === "daily") {
    nextLocal = bumpToTomorrow();
  } else if (freq === "weekly") {
    const daysArr = Array.isArray(u.notificationDaysOfWeek) ? u.notificationDaysOfWeek : [];
    if (!daysArr.length) nextLocal = atToday > localFrom ? atToday : bumpToTomorrow();
    else {
      let best: DateTime | null = null;
      for (let k = 0; k < 14; k++) {
        const candidate = atToday.plus({ days: k });
        const candDow = candidate.weekday % 7; // 0..6
        if (daysArr.includes(candDow) && candidate > localFrom) { best = candidate; break; }
      }
      nextLocal = best ?? atToday.plus({ days: 7 });
    }
  } else if (freq === "custom") {
    const interval = Math.max(1, Number(u.notificationIntervalDays || 1));
    nextLocal = atToday > localFrom ? atToday : atToday.plus({ days: interval });
  } else if (freq === "monthly") {
    const dom = Number(u.notificationDayOfMonth || 1);
    const clamp = (d: number, max: number) => Math.min(Math.max(d, 1), max);
    const dim = localFrom.daysInMonth || 31;
    const todayCandidate = localFrom.set({ day: clamp(dom, dim), hour: hh, minute: mm, second: ss, millisecond: 0 });
    if (todayCandidate > localFrom) nextLocal = todayCandidate;
    else {
      const nextMonth = localFrom.plus({ months: 1 });
      const nextDim = nextMonth.daysInMonth || 31;
      nextLocal = nextMonth.set({ day: clamp(dom, nextDim), hour: hh, minute: mm, second: ss, millisecond: 0 });
    }
  } else {
    nextLocal = atToday > localFrom ? atToday : bumpToTomorrow();
  }

  return nextLocal.setZone("utc").toJSDate();
}

/* ---------- FCM token helper (most recent token) ---------- */
async function getLatestFcmTokenForUser(userId: number): Promise<string | null> {
  const repo = AppDataSource.getRepository(UserFcmToken);
  const row = await repo.findOne({
    where: { userId, isActive: true, deletedAt: IsNull() } as any,
    order: { updatedAt: "DESC", createdAt: "DESC" } as any,
    select: ["token"],
  });
  return row?.token ? String(row.token) : null;
}

/** All active tokens for a user */
async function getFcmTokensForUser(userId: number): Promise<string[]> {
  const repo = AppDataSource.getRepository(UserFcmToken);
  const rows = await repo.find({
    where: { userId, isActive: true, deletedAt: IsNull() } as any,
    select: ["token"],
  });
  return rows.map(r => String((r as any).token)).filter(Boolean);
}


/* ---------- de-dupe window helper ---------- */
async function alreadySentInWindow(
  logRepo: Repository<NotificationLog>, userId: number, type: string,
  windowMinutes: number, nowUtc: DateTime
) {
  const start = nowUtc.minus({ minutes: windowMinutes }).toJSDate();
  const end   = nowUtc.plus({ minutes: WINDOW_MINUTES }).toJSDate();
  const c = await logRepo.count({ where: { userId, type, createdAt: Between(start, end) } as any });
  return c > 0;
}

/* ---------- message combiner (dedup + grouped, pick most relevant date per product) ---------- */
function labelOf(p: any) {
  return String(p.displayName ?? p.canonicalName ?? p.productNameLabel ?? "").trim();
}
function uniqStrings(arr: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of arr) {
    const t = s.trim();
    if (!t) continue;
    const key = t.toLowerCase();
    if (!seen.has(key)) { seen.add(key); out.push(t); }
  }
  return out;
}
function parseUtc(val: any): DateTime | null {
  if (!val) return null;
  if (val instanceof Date) return DateTime.fromJSDate(val, { zone: "utc" });
  const iso = DateTime.fromISO(String(val), { zone: "utc" });
  return iso.isValid ? iso : null;
}
function humanDays(from: DateTime, toVal: any) {
  const to = parseUtc(toVal);
  if (!to) return "";
  const diff = Math.floor(to.diff(from, "days").days);
  if (diff <= -1) return `${Math.abs(diff)} day${Math.abs(diff) === 1 ? "" : "s"} ago`;
  if (diff === 0)  return `today`;
  if (diff === 1)  return `tomorrow`;
  return `in ${diff} days`;
}

/** Pick 1 date per product:
 *  - For expiringSoon: nearest upcoming date (>= now)
 *  - For expired: latest past date (< now)
 */
function pickMostRelevantDates(items: any[], nowUtc: DateTime, mode: "expiring" | "expired"): Map<string, DateTime> {
  const byName = new Map<string, DateTime>();
  for (const it of items || []) {
    const name = labelOf(it);
    const d = parseUtc(it.expiryDate);
    if (!name || !d) continue;

    if (mode === "expiring") {
      if (d < nowUtc) continue; // only future/now
      const prev = byName.get(name);
      if (!prev || d < prev) byName.set(name, d); // pick earliest future
    } else {
      if (d >= nowUtc) continue; // only past
      const prev = byName.get(name);
      if (!prev || d > prev) byName.set(name, d); // pick latest past
    }
  }
  return byName;
}

/** Build one combined alert (expired / expiring soon / low / out) with per-product collapse and action items */
function buildCombinedMessage(greet: string, familyAlerts: any, nowUtc: DateTime): string | null {
  // collapse expiringSoon & expired to 1 per product with the most relevant date
  const expSoonMap = pickMostRelevantDates(familyAlerts.expiringSoon ?? [], nowUtc, "expiring");
  const expiredMap  = pickMostRelevantDates(familyAlerts.expired ?? [], nowUtc, "expired");

  const expSoonParts: string[] = [];
  expSoonMap.forEach((date, name) => {
    expSoonParts.push(`${name} (${humanDays(nowUtc, date.toISODate())}) - use soon`);
  });

  const expiredNames = Array.from(expiredMap.keys()).map(name => `${name} - discard or check`);
  // Low/out-of-stock are already product-level; still dedup by name
  const lowNames = uniqStrings((familyAlerts.lowStock ?? []).map((p: any) => labelOf(p)).filter(Boolean)).map(name => `${name} - restock soon`);
  const oosNames = uniqStrings((familyAlerts.outOfStock ?? []).map((p: any) => labelOf(p)).filter(Boolean)).map(name => `${name} - restock now`);

  const parts: string[] = [];
  if (expiredNames.length)  parts.push(`Expired: ${expiredNames.join(", ")}.`);
  if (expSoonParts.length)  parts.push(`Expiring soon: ${expSoonParts.join(", ")}.`);
  if (lowNames.length)      parts.push(`Low stock: ${lowNames.join(", ")}.`);
  if (oosNames.length)      parts.push(`Out of stock: ${oosNames.join(", ")}.`);

  if (!parts.length) return null;
  return `Hi ${greet}, ${parts.join(" ")}`;
}

/** ---------- Handler ---------- */
export const handler = async () => {
  const dueUserIds: number[] = [];
  try {
    await AppDataSource.initialize();
    console.log("✅ DB connected");

    await initFirebaseOnce();
    console.log("✅ Firebase initialized");

    const nowUtc = DateTime.utc();
    const repo   = AppDataSource.getRepository(UserNotificationSettings);
    const logRepo= AppDataSource.getRepository(NotificationLog) as Repository<NotificationLog>;
    const arRepo = AppDataSource.getRepository(AutoRestockRule);

    const windowStartUtc = nowUtc.minus({ minutes: WINDOW_MINUTES }).toJSDate();
    const windowEndUtc   = nowUtc.plus({ minutes: WINDOW_MINUTES }).toJSDate();

    const settings = await repo.find({
      where: { nextNotificationAt: Between(windowStartUtc, windowEndUtc) } as any,
      relations: ["user"],
    });

    console.log(`🔍 Found ${settings.length} due user notification settings in window [${(windowStartUtc as any).toISOString?.() ?? windowStartUtc} .. ${(windowEndUtc as any).toISOString?.() ?? windowEndUtc}]`);
    if (settings.length) console.log("   → Due userIds:", settings.map(s => s.userId));

    const toNotify: Array<any> = [];
    const familyAlertsCache = new Map<number, any>();

    for (const s of settings) {
      try {
        const userObj = (s as any).user ?? null;
        if (!userObj) {
          if (VERBOSE_LOGS) console.log(`  • skip userId=${s.userId} (no user relation)`);
          continue;
        }

        const tz = s.timezone?.trim() || "UTC";
        const localNow = nowUtc.setZone(tz);
        const scheduledLocal = DateTime.fromJSDate(new Date(s.nextNotificationAt as any), { zone: "utc" }).setZone(tz);

        const userId  = s.userId;
        const familyId= userObj.familyId ?? null;
        const greet   = `${userObj.firstName ?? ""}${userObj.firstName && userObj.lastName ? " " : ""}${userObj.lastName ?? ""}`.trim() || "there";

        console.log(`[CANDIDATE] user=${userId} tz=${tz} next_local=${scheduledLocal.toISO()} local_now=${localNow.toISO()}`);

        // Alerts (cache by family)
        let familyAlerts = { expired: [], expiringSoon: [], lowStock: [], outOfStock: [] } as any;
        if (familyId) {
          if (!familyAlertsCache.has(familyId)) {
            try {
              const alerts = await computeFamilyAlerts(familyId, EXPIRING_SOON_DAYS);
              familyAlertsCache.set(familyId, alerts);
            } catch (err) {
              console.warn(`  • failed to compute family alerts for family ${familyId}`, err);
              familyAlertsCache.set(familyId, { expired: [], expiringSoon: [], lowStock: [], outOfStock: [] });
            }
          }
          familyAlerts = familyAlertsCache.get(familyId);
        }

        let messages: string[] = [];

        // Auto-restock (optional separate line with action item)
        if (s.autoRestockEnabled && familyId) {
          const winStart = nowUtc.minus({ minutes: WINDOW_MINUTES }).toJSDate();
          const winEnd   = nowUtc.plus({ minutes: WINDOW_MINUTES }).toJSDate();

          const dueRules = await arRepo.find({
            where: { familyId, isActive: true, deletedAt: IsNull(), nextRestockAt: Between(winStart, winEnd) },
            relations: ["productName"],
          });

          for (const r of dueRules) {
            const productLabel =
              (r as any).productName?.displayName ??
              (r as any).productName?.canonicalName ??
              `productNameId:${r.productNameId}`;
            const msg = `Hi ${greet}, ${productLabel} was restocked: ${r.quantity} ${r.unit} - confirm stock update.`;
            messages.push(msg);
            if (VERBOSE_LOGS) console.log(`[MSG][auto_restock_done] user=${userId} ${msg}`);
          }
        }

        // ONE grouped + deduped stock/expiry message
        if ((s.stockAlertEnabled || s.expiryAlertEnabled) && familyId) {
          const combined = buildCombinedMessage(greet, familyAlerts, nowUtc);
          if (combined) messages.push(combined);
        }

        if (messages.length === 0) {
          if (VERBOSE_LOGS) console.log(`  • skip user=${userId} (no messages to send)`);
          continue;
        }

        // de-dupe
        let already = false;
        if (DEDUPE_TO_DB) {
          already = await alreadySentInWindow(logRepo, userId, "notification_batch", WINDOW_MINUTES, nowUtc);
          if (!already) {
            const startOfLocalDay = localNow.startOf("day").toJSDate();
            const endOfLocalDay   = localNow.endOf("day").toJSDate();
            const c = await logRepo.count({
              where: { userId, type: "notification_batch", createdAt: Between(startOfLocalDay, endOfLocalDay) } as any,
            });
            if (c > 0) {
              already = true;
              console.log(`⏩ Skipping notification_batch for user=${userId} — already sent earlier today`);
            }
          }
        }
        if (already) continue;

        // latest token
        // all active tokens
        const tokens = await getFcmTokensForUser(userId);
        console.log(`  -> user=${userId} tokens=${tokens.length} messages=${messages.length}`);
        if (!tokens.length) {
          console.log(`  • skip user=${userId} (no active FCM tokens)`);
          continue;
        }


        dueUserIds.push(userId);

        toNotify.push({
          userId,
          type: "notification_batch",
          payload: { messages },
          tz,
          localTime: localNow.toISO(),
          tokens,
          settingsRow: s,
          familyId // Added for action item logic
        });

        if (VERBOSE_LOGS) {
          console.log(`  • queued: user=${userId} messages=${messages.length}`);
          console.log(`  • firstMsgs: ${messages.slice(0, 3).join(" | ")}`);
        }

        if (DEDUPE_TO_DB) {
          await persistNotificationLog(logRepo, {
            userId,
            type: "notification_batch",
            message: messages.slice(0, 200).join(" | "),
            meta: { familyId, items: messages.length },
          });
        }

        // advance next_notification_at
        try {
          const nextAt = computeNextNotificationAt(s, nowUtc);
          await repo.update({ id: s.id }, { nextNotificationAt: nextAt });
          console.log(`↪️  next_notification_at updated for user=${userId} -> ${nextAt?.toISOString?.()}`);
        } catch (e) {
          console.warn(`⚠️ Failed to update next_notification_at for user=${userId}`, e);
        }

      } catch (err) {
        console.warn("  • user loop error", err);
      }
    }

    // print who gets pinged
    console.log("\n===== USERS TO BE NOTIFIED NOW =====");
    console.log(dueUserIds.length ? dueUserIds : "(none)");
    console.log("====================================\n");

    console.log(`✅ Summary: ${toNotify.length} notifications queued (window=${WINDOW_MINUTES}m, dryRun=${DRY_RUN}).`);

    // send
    if (!DRY_RUN) {
      for (const n of toNotify) {
        const { userId, type, payload, tz, tokens = [], familyId } = n as any;
        const messages = Array.isArray(payload.messages) ? payload.messages : [String(payload.messages ?? "")];

        // Determine the most urgent action for the notification title and ACTION_ITEM
        let actionItem = "Check Your Inventory";
        if (familyId) {
          const familyAlerts = familyAlertsCache.get(familyId) || { expired: [], expiringSoon: [], lowStock: [], outOfStock: [] };
          if (familyAlerts.outOfStock?.length) {
            actionItem = "Restock Items Now";
          } else if (familyAlerts.lowStock?.length) {
            actionItem = "Restock Items Soon";
          } else if (familyAlerts.expiringSoon?.length) {
            actionItem = "Use Items Soon";
          } else if (familyAlerts.expired?.length) {
            actionItem = "Discard Expired Items";
          } else if (messages.some((msg: any) => msg.includes("was restocked"))) {
            actionItem = "Confirm Restock Update";
          }
        }

        const body = messages.slice(0, 3).join(" | ");

        const chunks = chunkArray<string>(tokens, 450);
        for (const chunk of chunks) {
          try {
            const message: admin.messaging.MulticastMessage = {
              notification: { title: actionItem, body },
              data: {
                type,
                tz: String(tz ?? ""),
                localTime: String(n.localTime ?? ""),
                ACTION_ITEM: actionItem
              },
              tokens: chunk,
            };
            const resp = await admin.messaging().sendEachForMulticast(message);
            console.log(`[FCM] user=${userId} title="${actionItem}" ACTION_ITEM="${actionItem}" success=${resp.successCount} fail=${resp.failureCount}`);
            if (VERBOSE_LOGS && resp.responses?.length) {
              resp.responses.forEach((r, i) => {
                if (!r.success) console.log(`   • token[${i}] error=${r.error?.message}`);
              });
            }
          } catch (sendErr) {
            console.error("FCM send error:", sendErr);
          }
        }
      }
    } else {
      console.log("DRY_RUN=true → skipping actual FCM sends.");
    }

    await AppDataSource.destroy();
    return { success: true, dueUserIds, matches: toNotify.length, toNotify };
  } catch (err) {
    console.error("❌ Error in notification scheduler:", err);
    try { await AppDataSource.destroy(); } catch {}
    return { success: false, error: String(err), dueUserIds };
  }
};

// run directly: `npx ts-node src/handler-notifications.ts`
if (require.main === module) {
  console.log("▶︎ starting handler-notifications...");
  handler()
    .then((res) => {
      console.log("↩︎ Handler result:", JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("Handler failed:", err);
      process.exit(1);
    });
}