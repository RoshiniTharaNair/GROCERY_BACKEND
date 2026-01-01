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
    nextLocal = atToday > localFrom ? atToday : bumpToTomorrow();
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

/* ---------- Get ALL active tokens for a user ---------- */
async function getFcmTokensForUser(userId: number): Promise<string[]> {
  const repo = AppDataSource.getRepository(UserFcmToken);
  const rows = await repo.find({
    where: { userId, isActive: true, deletedAt: IsNull() } as any,
    select: ["token"],
  } as any);
  return rows.map((r: any) => String(r.token)).filter(Boolean);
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
  if (oosNames.length)      parts.push(`Out of stock: ${oosNames.join(" ")}.`);

  if (!parts.length) return null;
  return `Hi ${greet}, ${parts.join(" ")}`;
}

/* ---------------------------
   Manual/static mealplan helper
   --------------------------- */

/** Today in yyyy-MM-dd for a zone — never null */
function todayISOAtZone(dt: DateTime): string {
  return dt.toFormat("yyyy-LL-dd");
}

/** Safe stringify with max bytes (copied behavior) */
function safeJsonStringify(obj: any, maxBytes = 1800): string {
  const s = JSON.stringify(obj);
  if (Buffer.byteLength(s, "utf8") <= maxBytes) return s;
  const compact = Array.isArray(obj)
    ? obj.slice(0, 15).map((it: any) => ({
        itemId: it.itemId,
        kind: it.kind,
        recipeId: it.recipeId ?? null,
        productNameId: it.productNameId ?? null,
        name: it.recipeName ?? it.productName ?? null,
        plannedQty: it.plannedQty ?? null,
        plannedUnit: it.plannedUnit ?? null,
      }))
    : obj;
  let cs = JSON.stringify(compact);
  while (Buffer.byteLength(cs, "utf8") > maxBytes && compact.length > 1) {
    compact.pop();
    cs = JSON.stringify(compact);
  }
  return cs;
}

/** Build a simple static plan for testing */
function buildStaticPlanForToday(planDateISO: string, tz: string) {
  // Two slots: Breakfast (~now) and Dinner (~+3 hours) — times are generated relative to current local time
  const nowLocal = DateTime.now().setZone(tz);
  const breakfastTime = nowLocal.toFormat("HH:mm");
  const dinnerTime = nowLocal.plus({ hours: 3 }).toFormat("HH:mm");

  const day = {
    id: 9999,
    planDate: planDateISO,
  };

  const slots = [
    {
      id: 1001,
      familyId: 0,
      mealLabel: "Breakfast",
      plannedTime: breakfastTime,
      sortOrder: 1,
    },
    {
      id: 1002,
      familyId: 0,
      mealLabel: "Dinner",
      plannedTime: dinnerTime,
      sortOrder: 2,
    },
  ];

  // static items: mix of recipes and product items
  const items = [
    {
      id: 5001,
      dayId: day.id,
      slotId: slots[0].id,
      recipeId: 2001,
      recipeName: "Quick Oatmeal",
      productNameId: null,
      productName: null,
      plannedQty: 1,
      plannedUnit: "serving",
    },
    {
      id: 5002,
      dayId: day.id,
      slotId: slots[0].id,
      recipeId: null,
      recipeName: null,
      productNameId: 3001,
      productName: "Banana",
      plannedQty: 2,
      plannedUnit: "piece",
    },
    {
      id: 5003,
      dayId: day.id,
      slotId: slots[1].id,
      recipeId: 2002,
      recipeName: "Pasta Primavera",
      productNameId: null,
      productName: null,
      plannedQty: 1,
      plannedUnit: "serving",
    },
  ];

  return { day, slots, items };
}

/** Manual mealplan runner — returns plain object { success, matches, toNotify } */
async function runManualMealplan(event: any, parsedBody: any, respond: (p: any, s?: number) => any) {
  try {
    // parse userId
    const userId = Number(parsedBody?.userId ?? parsedBody?.user_id ?? parsedBody?.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      return respond({ success: false, error: "Provide a valid userId in body (userId)", matches: 0, toNotify: [] }, 400);
    }

    const familyIdOverride = parsedBody?.familyId ? Number(parsedBody.familyId) : undefined;
    const tzOverride = parsedBody?.tz ? String(parsedBody.tz) : undefined;

    // init DB + Firebase (so we can resolve tokens and optionally persist logs)
    await AppDataSource.initialize();
    if (VERBOSE_LOGS) console.log("✅ DB connected (manual handler)");
    await initFirebaseOnce();
    if (VERBOSE_LOGS) console.log("✅ Firebase initialized (manual handler)");

    const settingsRepo = AppDataSource.getRepository(UserNotificationSettings);
    const logRepo = AppDataSource.getRepository(NotificationLog);

    // try to get user's timezone from notification settings if not provided
    let tz = tzOverride || "UTC";
    try {
      const s = await settingsRepo.findOne({ where: { userId }, relations: ["user"] } as any);
      if (s && s.timezone) tz = String(s.timezone).trim() || tz;
    } catch (e) {
      if (VERBOSE_LOGS) console.warn("Could not read UserNotificationSettings (optional):", e);
    }

    // Plan date for today in selected tz
    const nowUtc = process.env.TEST_NOW
      ? DateTime.fromISO(String(process.env.TEST_NOW), { zone: "utc" })
      : DateTime.utc();
    const planDateISO = todayISOAtZone(nowUtc.setZone(tz));

    // Build static plan
    const staticPlan = buildStaticPlanForToday(planDateISO, tz);
    // assign familyId either from override or from parsedBody or set to 1 as wildcard
    const familyId = familyIdOverride ?? Number(parsedBody?.familyId ?? 1);
    staticPlan.slots.forEach((s: any) => (s.familyId = familyId));
    staticPlan.items.forEach((it: any) => (it.familyId = familyId));

    // Convert static plan into "toNotify" entries matching the real handler shape
    const toNotify: any[] = [];

    // Determine which slots are within the current window
    const localNow = nowUtc.setZone(tz);
    for (const slot of staticPlan.slots) {
      // parse plannedTime HH:mm
      const parts = String(slot.plannedTime || "").split(":").map((n: any) => Number(n));
      if (parts.length < 2) continue;
      const hh = parts[0] ?? 0;
      const mm = parts[1] ?? 0;

      const scheduledLocal = DateTime.fromObject(
        { year: localNow.year, month: localNow.month, day: localNow.day, hour: hh, minute: mm, second: 0 },
        { zone: tz }
      );

      const inWindow =
        localNow >= scheduledLocal.minus({ minutes: WINDOW_MINUTES }) &&
        localNow <= scheduledLocal.plus({ minutes: WINDOW_MINUTES });

      if (!inWindow) {
        if (VERBOSE_LOGS) console.log(`slot ${slot.id} not in window (${slot.plannedTime}) — skipping`);
        continue;
      }

      // items for this slot
      const itemsForSlot = staticPlan.items.filter((it: any) => Number(it.slotId) === Number(slot.id));
      if (!itemsForSlot.length) continue;

      // Build payload similar to real handler
      const payload = {
        familyId,
        mealPlanId: staticPlan.day.id,
        planDate: staticPlan.day.planDate,
        slotId: slot.id,
        slotLabel: slot.mealLabel,
        plannedTime: slot.plannedTime,
        scheduledLocalISO: scheduledLocal.toISO(),
        items: itemsForSlot.map((it: any) => ({
          itemId: it.id,
          kind: it.recipeId ? "recipe" : "product",
          recipeId: it.recipeId ?? null,
          recipeName: it.recipeName ?? null,
          productNameId: it.productNameId ?? null,
          productName: it.productName ?? null,
          plannedQty: it.plannedQty ?? null,
          plannedUnit: it.plannedUnit ?? null,
        })),
      };

      const summary = itemsForSlot
        .map((it: any) => it.recipeName ?? it.productName ?? `Item#${it.id}`)
        .slice(0, 3)
        .join(", ") + (itemsForSlot.length > 3 ? ` +${itemsForSlot.length - 3} more` : "");

      const actionItem = `Had your ${slot.mealLabel} yet?`;
      const title = actionItem;
      const body = `Your family planned ${summary} for ${slot.mealLabel} today`;

      // prepare toNotify entry (mimicking real handler)
      toNotify.push({
        userId,
        tz,
        type: `mealplan_slot_due:${slot.id}`,
        payload,
        title,
        body,
        collapseKey: `meal_slot_${payload.slotId}_${payload.planDate}`,
        idempotencyKey: `${payload.slotId}-${payload.planDate}-${Date.now()}`,
        androidChannelId: process.env.ANDROID_CHANNEL_ID || "meal_reminders",
        iosCategoryId: process.env.IOS_CATEGORY_ID || "MEAL_SLOT",
        dataForClient: {
          type: `mealplan_slot_due:${slot.id}`,
          tz: String(tz ?? ""),
          slot_id: String(payload.slotId),
          meal_plan_id: String(payload.mealPlanId),
          plan_date: String(payload.planDate),
          family_id: String(payload.familyId),
          items_json: safeJsonStringify(payload.items),
          items_count: String(payload.items.length),
          suggested_actions: "CONSUMED,SKIPPED",
          deeplink: `myapp://mealplan/slot/${payload.slotId}`,
          action: "OPEN_MEAL_SLOT",
          idempotency_key: `${payload.slotId}-${payload.planDate}-${Date.now()}`,
          ACTION_ITEM: actionItem,
        },
      });
    }

    if (VERBOSE_LOGS) {
      console.log(`\n✅ Manual plan match: ${toNotify.length} notifications for user=${userId} (tz=${tz})\n`);
    }

    // Persist a log for manual trigger (optional, best-effort)
    try {
      if (toNotify.length && !DRY_RUN) {
        await persistNotificationLog(logRepo, {
          userId,
          type: "manual_mealplan_trigger",
          message: `Manual mealplan trigger queued ${toNotify.length} notification(s)`,
          meta: { planDate: staticPlan.day.planDate, slots: staticPlan.slots.map((s: any) => s.id) },
        });
      }
    } catch (e) {
      if (VERBOSE_LOGS) console.warn("Failed to persist manual trigger log:", e);
    }

    // Send FCM (unless DRY_RUN)
    if (!DRY_RUN && toNotify.length) {
      const tokens = await getFcmTokensForUser(userId);
      if (!tokens.length) {
        if (VERBOSE_LOGS) console.log(`No FCM tokens available for user=${userId} — returning payload without sending.`);
      } else {
        const chunks = chunkArray(tokens, 450);
   // data-only FCM sends (replace the block above)
for (const n of toNotify) {
  const messageBody = n.body ?? "";
  const title = n.title ?? "";
  const data = n.dataForClient ?? {};

  // ensure all data values are strings and include title/body
  const dataPayload: { [k: string]: string } = {};
  for (const [k, v] of Object.entries(data)) {
    dataPayload[k] = v == null ? "" : String(v);
  }
  // move title/body into data so Flutter handles presentation
  dataPayload["title"] = String(title);
  dataPayload["body"]  = String(messageBody);
  // keep type and action item explicitly
  dataPayload["type"] = String(n.type ?? "notification_manual");
  dataPayload["ACTION_ITEM"] = dataPayload["ACTION_ITEM"] || "Open meal slot";

  const chunks = chunkArray(tokens, 450); // ensure `tokens` in scope earlier (same as original)
  for (const chunk of chunks) {
    try {
      const msg: admin.messaging.MulticastMessage = {
        // NO top-level `notification` -> data-only
        data: dataPayload,
        android: {
          collapseKey: n.collapseKey,
          priority: "high",
          // intentionally do NOT include android.notification to avoid native display
        },
        apns: {
          headers: { "apns-priority": "10" },
          payload: {
            aps: {
              alert: {
                title: title,
                body: messageBody
              },
              badge: 1,
              sound: "default",
              category: n.iosCategoryId,
              "content-available": 1,
              "mutable-content": 1
            }
          }
        },        
        tokens: chunk,
      };

      const resp = await admin.messaging().sendEachForMulticast(msg);
      if (VERBOSE_LOGS) {
        console.log(`[FCM manual:data-only] user=${n.userId} slot=${n.payload?.slotId} success=${resp.successCount} fail=${resp.failureCount}`);
        resp.responses?.forEach((r, i) => { if (!r.success) console.warn(` token[${i}] error=${r.error?.message}`); });
      }
    } catch (err) {
      console.error("FCM send error (manual, data-only):", err);
    }
  }
}

      }
    } else {
      if (DRY_RUN && VERBOSE_LOGS) console.log("DRY_RUN=true → skipping actual FCM sends (manual handler).");
    }

    await AppDataSource.destroy();
    return respond({ success: true, matches: toNotify.length, toNotify }, 200);
  } catch (err) {
    console.error("❌ Error in manual mealplan handler:", err);
    try { await AppDataSource.destroy(); } catch {}
    return respond({ success: false, error: String(err) }, 500);
  }
}

/* ---------- Main handler ---------- */
/**
 * Handler supports two invocation modes:
 *  - HTTP-style event (API Gateway / Lambda proxy): returns { statusCode, body }.
 *  - Programmatic call (e.g. handler({ userId: 123 }) from tests/frontend): returns the plain object
 *    with the same shape as handler1: { success, dueUserIds, matches, toNotify }.
 */
export const handler = async (event: any) => {
  const dueUserIds: number[] = [];

  // detect whether caller expects an HTTP-style response (API Gateway / Lambda)
  const isHttp = !!(event && (event.httpMethod || event.headers || event.requestContext));
  const respond = (payload: any, statusCode = 200) => {
    // payload should be the plain object you want (same as handler1)
    if (isHttp) {
      return {
        statusCode,
        body: JSON.stringify(payload),
      };
    }
    return payload;
  };

  // ---------- robust request parse & diagnostics (run BEFORE DB/Firebase init) ----------
  let parsedBody: any = {};
  try {
    console.log(">>> incoming event keys:", Object.keys(event || {}));
    console.log(">>> event.isBase64Encoded:", !!event?.isBase64Encoded);
    console.log(">>> raw event.body:", event?.body);

    // Normalize rawBody (could be string, object, or base64)
    let rawBody: any = event?.body;
    if (event?.isBase64Encoded && typeof rawBody === "string") {
      rawBody = Buffer.from(rawBody, "base64").toString("utf8");
      console.log(">>> decoded base64 body");
    }

    if (rawBody && typeof rawBody === "object" && rawBody.userId !== undefined) {
      parsedBody = rawBody;
    } else if (typeof rawBody === "string" && rawBody.trim()) {
      const b = rawBody.trim();
      if (b.startsWith("{") || b.startsWith("[")) {
        try {
          parsedBody = JSON.parse(rawBody);
        } catch (e) {
          console.warn(">>> JSON.parse failed:", e);
          const ct = String(event.headers?.["content-type"] || event.headers?.["Content-Type"] || "");
          if (ct.includes("application/x-www-form-urlencoded")) {
            parsedBody = Object.fromEntries(new URLSearchParams(rawBody));
          } else {
            parsedBody = {};
          }
        }
      } else {
        const ct = String(event.headers?.["content-type"] || event.headers?.["Content-Type"] || "");
        if (ct.includes("application/x-www-form-urlencoded")) {
          parsedBody = Object.fromEntries(new URLSearchParams(rawBody));
        } else {
          parsedBody = { raw: rawBody };
        }
      }
    } else if (rawBody && typeof rawBody === "object") {
      parsedBody = rawBody;
    } else {
      parsedBody = {};
    }

    console.log(">>> parsedBody:", parsedBody);
  } catch (err) {
    console.error("❌ Failed to parse request body:", err);
    return respond({ success: false, error: "Failed to parse request body" }, 400);
  }
  // ---------- end parse ----------

  // Fast-path: if caller explicitly requested the static mealplan, run it and return immediately.
  try {
    const reqType = String(parsedBody?.type ?? "").toLowerCase();
    if (reqType === "mealplan") {
      if (VERBOSE_LOGS) console.log("→ Received type='mealplan' — running manual/static mealplan path");
      return await runManualMealplan(event, parsedBody, respond);
    }
    // otherwise fallthrough to standard user-alert (inventory) path
  } catch (e) {
    console.warn("Failed to run special 'mealplan' path:", e);
    // continue to normal flow
  }

  try {
    // extract userId
    const userId = Number(parsedBody?.userId ?? parsedBody?.user_id ?? parsedBody?.id);
    if (!Number.isFinite(userId) || userId <= 0) {
      console.error("❌ Invalid or missing userId in request body");
      return respond({ success: false, error: "Invalid or missing userId in request body" }, 400);
    }

    // force flag: body.force=true OR query ?force=true
    const FORCE_SEND = parsedBody?.force === true
      || String(event?.queryStringParameters?.force ?? "").toLowerCase() === "true";

    if (FORCE_SEND) console.log("⚡ Force-send mode enabled — bypassing dedupe/time gating for userId", userId);

    // initialize DB & firebase AFTER we've validated request
    await AppDataSource.initialize();
    console.log("✅ DB connected");

    await initFirebaseOnce();
    console.log("✅ Firebase initialized");

    const nowUtc = DateTime.utc();
    const repo   = AppDataSource.getRepository(UserNotificationSettings);
    const logRepo= AppDataSource.getRepository(NotificationLog) as Repository<NotificationLog>;
    const arRepo = AppDataSource.getRepository(AutoRestockRule);

    const settings = await repo.find({
      where: { userId },
      relations: ["user"],
    });

    console.log(`🔍 Found ${settings.length} notification settings for userId=${userId}`);
    if (!settings.length) {
      console.log(`  • No notification settings found for userId=${userId}`);
      await AppDataSource.destroy();
      return respond({ success: false, error: `No notification settings found for userId=${userId}`, dueUserIds }, 404);
    }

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

        const familyId= userObj.familyId ?? null;
        const greet   = `${userObj.firstName ?? ""}${userObj.firstName && userObj.lastName ? " " : ""}${userObj.lastName ?? ""}`.trim() || "there";

        console.log(`[CANDIDATE] user=${userId} tz=${tz} local_now=${localNow.toISO()}`);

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

        // de-dupe (skip gating if FORCE_SEND)
        let already = false;
        if (!FORCE_SEND && DEDUPE_TO_DB) {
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
        if (already && !FORCE_SEND) continue;

        // latest token
        const latestToken = await getLatestFcmTokenForUser(userId);
        const tokens = latestToken ? [latestToken] : [];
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

        if (!FORCE_SEND && DEDUPE_TO_DB) {
          await persistNotificationLog(logRepo, {
            userId,
            type: "notification_batch",
            message: messages.slice(0, 200).join(" | "),
            meta: { familyId, items: messages.length },
          });
        } else if (FORCE_SEND) {
          // Optionally still persist for audit but mark meta.force = true
          if (DEDUPE_TO_DB) {
            await persistNotificationLog(logRepo, {
              userId,
              type: "notification_batch",
              message: messages.slice(0, 200).join(" | "),
              meta: { familyId, items: messages.length, force: true },
            });
          }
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

    // build the same plain response shape handler1 returns
    const result = { success: true, dueUserIds, matches: toNotify.length, toNotify };

    return respond(result, 200);
  } catch (err) {
    console.error("❌ Error in notification scheduler:", err);
    try { await AppDataSource.destroy(); } catch {}
    const errorResult = { success: false, error: String(err), dueUserIds };
    return respond(errorResult, 500);
  }
};

// run directly: `npx ts-node src/handler-notifications.ts`
if (require.main === module) {
  console.log("▶︎ starting handler-notifications...");
  // call programmatically so local dev gets the plain object shape (not HTTP envelope)
  handler({})
    .then((res) => {
      console.log("↩︎ Handler result:", JSON.stringify(res, null, 2));
      process.exit(0);
    })
    .catch((err) => {
      console.error("Handler failed:", err);
      process.exit(1);
    });
}    
