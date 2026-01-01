import "reflect-metadata";
import { initFirebaseOnce } from "./lib/firebase-init";
import * as admin from "firebase-admin";
import { AppDataSource } from "./data-source";
import { UserNotificationSettings } from "./entities/UserNotificationSettings/UserNotificationSettings";
import { NotificationLog } from "./entities/Notification/NotificationLog";
import { MealPlanDay } from "./entities/MealPlan/MealPlanDay";
import { MealPlanSlot } from "./entities/MealPlan/MealPlanSlot";
import { MealPlanItem } from "./entities/MealPlan/MealPlanItem";
import { ProductName } from "./entities/Inventory/ProductName";
import { Recipe } from "./entities/Recipe";
import { UserFcmToken } from "./entities/UserFcmToken/UserFcmToken";
import { DateTime } from "luxon";
import { Between, IsNull, Not, Repository } from "typeorm";

/** Config */
const WINDOW_MINUTES = Number(process.env.NOTIFICATION_WINDOW_MINUTES ?? 10);
const DEDUPE_TO_DB   = (process.env.DEDUPE_TO_DB ?? "true") === "true";

/** Platform hint constants (override from env if you like) */
const ANDROID_CHANNEL_ID = process.env.ANDROID_CHANNEL_ID || "meal_reminders";
const ANDROID_CLICK_ACTION = process.env.ANDROID_CLICK_ACTION || "FLUTTER_NOTIFICATION_CLICK";
const IOS_CATEGORY_ID = process.env.IOS_CATEGORY_ID || "MEAL_SLOT";

/** Helper: Today in yyyy-MM-dd for a zone — never null */
function todayISOAtZone(dt: DateTime): string {
  return dt.toFormat("yyyy-LL-dd");
}

/** Persist logs */
async function persistNotificationLog(
  logRepo: Repository<NotificationLog>,
  payload: { userId: number; type: string; message?: string | null; meta?: any | null }
) {
  try {
    const ent = logRepo.create({
      userId: payload.userId,
      type: payload.type,
      message: payload.message ?? null,
      meta: payload.meta ?? null,
    });
    await logRepo.save(ent);
  } catch (err) {
    console.warn("⚠️ Failed to save NotificationLog", err);
  }
}

/** Labels */
function buildItemLabel(
  it: MealPlanItem,
  recipeMap: Map<number, string>,
  productMap: Map<number, string>
) {
  if (it.recipeId != null) return recipeMap.get(it.recipeId) ?? `Recipe #${it.recipeId}`;
  if (it.productNameId != null) return productMap.get(it.productNameId) ?? `Product #${it.productNameId}`;
  return "Item";
}

/** Parse HH:mm[:ss] */
function parseTimeString(t?: string | null) {
  if (!t) return null;
  const parts = String(t).split(":").map((p) => Number(p));
  if (parts.some((p) => Number.isNaN(p))) return null;
  return { hh: parts[0] ?? 0, mm: parts[1] ?? 0, ss: parts[2] ?? 0 };
}

/** Chunk util */
function chunkArray<T>(arr: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

/** All active tokens for a user */
async function getFcmTokensForUser(userId: number): Promise<string[]> {
  const repo = AppDataSource.getRepository(UserFcmToken);
  const rows = await repo.find({
    where: { userId, isActive: true, deletedAt: IsNull() },
    select: ["token"],
  } as any);
  return rows.map((r) => String((r as any).token)).filter(Boolean);
}

/** Per-slot window dedupe */
async function alreadySentForSlotInWindow(
  logRepo: Repository<NotificationLog>,
  userId: number,
  slotId: number,
  windowMinutes: number,
  nowUtc: DateTime
) {
  const start = nowUtc.minus({ minutes: windowMinutes }).toJSDate();
  const end = nowUtc.plus({ minutes: windowMinutes }).toJSDate();
  const type = `mealplan_slot_due:${slotId}`;
  const c = await logRepo.count({
    where: { userId, type, createdAt: Between(start, end) } as any,
  });
  return c > 0;
}

/** Safe stringify with max bytes */
function safeJsonStringify(obj: any, maxBytes = 1800): string {
  const s = JSON.stringify(obj);
  if (Buffer.byteLength(s, "utf8") <= maxBytes) return s;
  // Fall back to a compact version: only keep essential fields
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
  // If still too big, truncate hard
  while (Buffer.byteLength(cs, "utf8") > maxBytes && compact.length > 1) {
    compact.pop();
    cs = JSON.stringify(compact);
  }
  return cs;
}

/** Main handler */
export const handler = async () => {
  try {
    await AppDataSource.initialize();
    console.log("✅ DB connected");

    await initFirebaseOnce();
    console.log("✅ Firebase initialized (meal-slot handler)");

    const nowUtc = process.env.TEST_NOW
      ? DateTime.fromISO(String(process.env.TEST_NOW), { zone: "utc" })
      : DateTime.utc();
    console.log(`Scheduler now (UTC): ${nowUtc.toISO()} window=${WINDOW_MINUTES}m`);

    const settingsRepo = AppDataSource.getRepository(UserNotificationSettings);
    const logRepo = AppDataSource.getRepository(NotificationLog);
    const dayRepo = AppDataSource.getRepository(MealPlanDay);
    const slotRepo = AppDataSource.getRepository(MealPlanSlot);
    const itemRepo = AppDataSource.getRepository(MealPlanItem);
    const recipeRepo = AppDataSource.getRepository(Recipe);
    const pnRepo = AppDataSource.getRepository(ProductName);

    const settings = await settingsRepo.find({ relations: ["user"] });
    console.log(`🔍 Found ${settings.length} user notification settings`);

    const toNotify: Array<any> = [];
    const familyPlanCache = new Map<
      string,
      { day: MealPlanDay | null; slots: MealPlanSlot[]; items: MealPlanItem[] }
    >();
    const loggedFamilyDay = new Set<string>();

    for (const s of settings) {
      const userObj = (s as any).user ?? null;
      if (!userObj || !s.mealPlanEnabled) continue;

      const userId = s.userId;
      const familyId = userObj.familyId ?? null;
      if (!familyId) continue;

      const tz = s.timezone?.trim() || "UTC";
      const zoneCheck = DateTime.now().setZone(tz);
      const localNow = nowUtc.setZone(zoneCheck.isValid ? tz : "UTC");
      const localDateISO = todayISOAtZone(localNow);
      const cacheKey = `${familyId}::${localDateISO}`;

      /** Cache today's plan per family */
      if (!familyPlanCache.has(cacheKey)) {
        const day = await dayRepo.findOne({
          where: { familyId, planDate: localDateISO, deletedAt: IsNull() },
        });
        if (!day) {
          familyPlanCache.set(cacheKey, { day: null, slots: [], items: [] });
        } else {
          const slots = await slotRepo.find({
            where: { familyId, mealPlanDayId: day.id, deletedAt: IsNull() },
            order: { sortOrder: "ASC", id: "ASC" },
          });
          const slotIds = slots.map((x) => x.id);
          const items = slotIds.length
            ? await itemRepo.find({
                where: { familyId, dayId: day.id, slotId: Not(0), deletedAt: IsNull() },
                order: { id: "ASC" },
              })
            : [];
          familyPlanCache.set(cacheKey, { day, slots, items });
        }
      }

      const plan = familyPlanCache.get(cacheKey)!;
      if (!plan.day) continue;

      /** Lookup maps */
      const recipeIds = [
        ...new Set(plan.items.filter((it) => it.recipeId != null).map((it) => Number(it.recipeId))),
      ];
      const productNameIds = [
        ...new Set(
          plan.items.filter((it) => it.productNameId != null).map((it) => Number(it.productNameId))
        ),
      ];

      const recipes =
        recipeIds.length > 0
          ? await recipeRepo
              .createQueryBuilder("r")
              .select(["r.id", "r.title"])
              .where("r.id IN (:...ids)", { ids: recipeIds })
              .getMany()
          : [];

      const products =
        productNameIds.length > 0
          ? await pnRepo
              .createQueryBuilder("pn")
              .select(["pn.id", "pn.displayName", "pn.canonicalName"])
              .where("pn.id IN (:...ids)", { ids: productNameIds })
              .getMany()
          : [];

      const recipeMap = new Map<number, string>();
      recipes.forEach((r) => recipeMap.set(r.id, r.title?.trim() || `Recipe #${r.id}`));

      const productMap = new Map<number, string>();
      products.forEach((p) => {
        productMap.set(
          p.id,
          p.displayName?.trim() || p.canonicalName?.trim() || `Product #${p.id}`
        );
      });

      /** Log once per family/day for visibility */
      if (!loggedFamilyDay.has(cacheKey)) {
        loggedFamilyDay.add(cacheKey);
        console.log(
          `\n🍽️ Meal plan for family=${familyId} date=${plan.day!.planDate} (tz=${tz}, localNow=${localNow.toISO()})`
        );
        for (const sslot of plan.slots) {
          const itemsForSlot = plan.items.filter((it) => Number(it.slotId) === Number(sslot.id));
          const labels = itemsForSlot.map((it) => buildItemLabel(it, recipeMap, productMap));
          console.log(
            `   • slotId=${sslot.id} label="${sslot.mealLabel}" plannedTime=${
              sslot.plannedTime ?? "(no time)"
            } -> ${labels.length ? labels.join(", ") : "(no items)"}`
          );
        }
      }

      /** Check each slot in window */
      for (const slot of plan.slots) {
        if (!slot.plannedTime) continue;

        const parsed = parseTimeString(slot.plannedTime);
        if (!parsed) continue;

        const scheduledLocal = DateTime.fromObject(
          {
            year: localNow.year,
            month: localNow.month,
            day: localNow.day,
            hour: parsed.hh,
            minute: parsed.mm,
            second: parsed.ss,
          },
          { zone: tz }
        );

        const inWindow =
          localNow >= scheduledLocal.minus({ minutes: WINDOW_MINUTES }) &&
          localNow <= scheduledLocal.plus({ minutes: WINDOW_MINUTES });
        if (!inWindow) continue;

        const itemsForSlot = plan.items.filter(
          (it) => Number(it.slotId) === Number(slot.id)
        );

        // Skip if at least one item already consumed
        if (itemsForSlot.some((it) => it.status === "consumed" || it.consumedAt != null)) {
          console.log(`  -> slot ${slot.id} skipped for user ${userId}: at least one item consumed`);
          continue;
        }
        if (itemsForSlot.length === 0) continue;

        const labels = itemsForSlot.map((it) => buildItemLabel(it, recipeMap, productMap));
        const notifType = `mealplan_slot_due`;

        // Dedupe
        if (DEDUPE_TO_DB) {
          const already = await alreadySentForSlotInWindow(
            logRepo, userId, slot.id, WINDOW_MINUTES, nowUtc
          );
          if (already) {
            console.log(`  -> skipping slot ${slot.id} for user ${userId}: already sent`);
            continue;
          }
        }

        // Payload for app; client will decide which API to call on button press.
        const payload = {
          familyId,
          mealPlanId: plan.day!.id,
          planDate: plan.day!.planDate,
          slotId: slot.id,
          slotLabel: slot.mealLabel,
          plannedTime: slot.plannedTime,
          scheduledLocalISO: scheduledLocal.toISO(),
          items: itemsForSlot.map((it) => ({
            itemId: it.id,
            kind: it.recipeId ? "recipe" : "product",
            recipeId: it.recipeId ?? null,
            recipeName: it.recipeId ? recipeMap.get(it.recipeId) ?? null : null,
            productNameId: it.productNameId ?? null,
            productName: it.productNameId ? productMap.get(it.productNameId) ?? null : null,
            plannedQty: (it as any).plannedQty ?? null,
            plannedUnit: (it as any).plannedUnit ?? null,
          })),
        };

        // Compact summary for the notification body with action item
        const summary = labels.slice(0, 3).join(", ") + (labels.length > 3 ? ` +${labels.length - 3} more` : "");
        const actionItem = `Had your ${slot.mealLabel} yet?`;
        const title = actionItem;
        const body  = `Your family had planned to have ${summary} for ${slot.mealLabel} today`;

        // Data for Flutter
        const itemsJson = safeJsonStringify(payload.items);
        const collapseKey = `meal_slot_${payload.slotId}_${payload.planDate}`;
        const idempotencyKey = `${payload.slotId}-${payload.planDate}-${Date.now()}`;

        toNotify.push({
          userId,
          tz,
          type: `${notifType}:${slot.id}`,
          payload,
          title,
          body,
          collapseKey,
          idempotencyKey,
          androidChannelId: ANDROID_CHANNEL_ID,
          iosCategoryId: IOS_CATEGORY_ID,
          dataForClient: {
            type: `${notifType}:${slot.id}`,
            tz: String(tz ?? ""),
            slot_id: String(payload.slotId),
            meal_plan_id: String(payload.mealPlanId),
            plan_date: String(payload.planDate),
            family_id: String(payload.familyId),
            items_json: itemsJson,
            items_count: String(payload.items.length),
            suggested_actions: "CONSUMED,SKIPPED",  // <— Flutter can show two buttons
            deeplink: `myapp://mealplan/slot/${payload.slotId}`,
            action: "OPEN_MEAL_SLOT",
            idempotency_key: idempotencyKey,
            ACTION_ITEM: actionItem
          },
        });

        console.log(`[MSG] user=${userId} slot=${slot.id} -> ${labels.length} items (collapseKey=${collapseKey})`);

        if (DEDUPE_TO_DB) {
          await persistNotificationLog(logRepo, {
            userId,
            type: `${notifType}:${slot.id}`,
            message: `Slot ${slot.id} due notification queued`,
            meta: payload,
          });
        }
      }
    }

    console.log(`\n✅ Summary: ${toNotify.length} mealplan slots matched window`);

    /** Send FCM */
    if (toNotify.length > 0) {
      for (const n of toNotify) {
        const { userId, /* type, */ title, body, tz, dataForClient, collapseKey, androidChannelId, iosCategoryId } = n;

        const tokens = await getFcmTokensForUser(userId);
        if (!tokens.length) {
          console.log(`No FCM tokens for user=${userId}`);
          continue;
        }

        const chunks = chunkArray(tokens, 450);
        for (const chunk of chunks) {
          try {
            // Ensure all data values are strings (FCM data payload requires strings)
            const dataPayload: { [k: string]: string } = {};
            for (const [k, v] of Object.entries(dataForClient || {})) {
              dataPayload[k] = v == null ? "" : String(v);
            }
            // Put title and body inside the data payload (strings)
            dataPayload["title"] = String(title ?? "");
            dataPayload["body"] = String(body ?? "");

   
 const message: admin.messaging.MulticastMessage = {
     // Keep data-only, but mirror handler1 (mealplan) by adding APNs alert
     data: dataPayload,
     android: {
       collapseKey,
       priority: "high",
       // intentionally no android.notification to avoid native display (same as handler1 mealplan path)
     },
     apns: {
       headers: { "apns-priority": "10" },
       payload: {
         aps: {
           alert: {
             title: title ?? "",
             body: body ?? "",
           },
           badge: 1,
           sound: "default",
           category: iosCategoryId,
           "content-available": 1,
           "mutable-content": 1,
         } as any,
       },
     },
     tokens: chunk,
   };

            const resp = await admin.messaging().sendEachForMulticast(message);
            console.log(`[FCM] user=${userId} ACTION_ITEM="${dataForClient.ACTION_ITEM}" success=${resp.successCount} fail=${resp.failureCount}`);
          } catch (err) {
            console.error("FCM send error:", err);
          }
        }
      }
    }

    await AppDataSource.destroy();
    return { success: true, matches: toNotify.length, toNotify };
    } catch (err) {
    console.error("❌ Error in handler:", err);
    try { await AppDataSource.destroy(); } catch {}
    return { success: false, error: String(err) };
  }
};

/* ── Local runner ────────────────────────────────────────────
   Build:  npm run build
   Run JS: node dist/handler-meal-slot-notifications.js
   Or TS:  npx ts-node src/handler-meal-slot-notifications.ts

   Helpful env:
   - TEST_NOW=2025-09-27T12:00:00Z
   - VERBOSE_LOGS=true
   - DRY_RUN=false
*/
if (require.main === module) {
  console.log("▶︎ starting handler-meal-slot-notifications...");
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
