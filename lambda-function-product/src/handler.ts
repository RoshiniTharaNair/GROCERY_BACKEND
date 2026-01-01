// src/handler.ts  (lambda: link PNs to GPN + generate images)
import "reflect-metadata";
import { AppDataSource } from "./data-source";
import { AiProductImageQueue } from "./entities/Inventory/AiProductImageQueue";
import { GlobalProductName } from "./entities/Inventory/GlobalProductName";
import { ProductName } from "./entities/Inventory/ProductName";
import { IsNull, Not } from "typeorm";

// 👇 NEW: S3 + uuid
import { uploadFile } from "./services/s3Service";
import { v4 as uuidv4 } from "uuid";

const OPENAI_API_KEY = process.env.OPENAI_API_KEY!;
const DALLE_URL = "https://api.openai.com/v1/images/generations";
const DALLE_MODEL = "dall-e-3";
const DALLE_SIZE = "1024x1024";

const norm = (s: string) => (s || "").trim().toLowerCase().replace(/\s+/g, " ");
const collapse = (s: string) => norm(s).replace(/\s+/g, "");

// 👇 NEW: helper to push generated image to S3
async function uploadGeneratedImageToS3(b64: string, globalId?: number): Promise<string> {
  const buffer = Buffer.from(b64, "base64");
  const key = `uploads/global-products/${globalId ?? "misc"}/${uuidv4()}.png`;
  const mimeType = "image/png";
  const url = await uploadFile(key, buffer, mimeType);
  return url; // this is what will go into imageUrl
}

// simple helper: generate one product image + verbose logging
async function generateProductImage(label: string, globalId?: number): Promise<string | null> {
  console.log("[AI] generateProductImage called with label:", label);
  console.log("[AI] Using OPENAI_API_KEY:", OPENAI_API_KEY ? "YES" : "NO");
  if (!OPENAI_API_KEY) {
    console.warn("[AI] Missing OPENAI_API_KEY in lambda");
    return null;
  }

  const prompt = `High-quality product photo of ${label}, isolated on clean light background, food photography, no text, centered, 1024x1024.`;
  console.log("[AI] Calling DALL·E with prompt:", prompt);

  console.log(`OPENAPI KEY ${OPENAI_API_KEY}`);
  let resp: Response;
  try {
    resp = await fetch(DALLE_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: DALLE_MODEL,
        prompt,
        n: 1,
        size: DALLE_SIZE,
        response_format: "b64_json", // 👈 ask for base64 instead of URL
      }),
    }) as any;
  } catch (err) {
    console.error("[AI] Network error calling DALL·E:", err);
    return null;
  }

  console.log("[AI] DALL·E HTTP status:", resp.status);
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    console.error(`[AI] DALL·E error ${resp.status}: ${txt.slice(0, 500)}`);
    return null;
  }

  const data: any = await resp.json().catch((err) => {
    console.error("[AI] Failed to parse DALL·E JSON:", err);
    return null;
  });
  if (!data) return null;

  const b64 = data?.data?.[0]?.b64_json ?? null;
  if (!b64) {
    console.warn("[AI] DALL·E returned no b64_json for product image. Raw data:", JSON.stringify(data).slice(0, 500));
    return null;
  }

  // 👇 NEW: upload to S3 and return S3 URL
  try {
    const s3Url = await uploadGeneratedImageToS3(b64, globalId);
    console.log("[AI] Stored product image in S3:", s3Url);
    return s3Url;
  } catch (err) {
    console.error("[AI] Failed to upload generated image to S3:", err);
    return null;
  }
}

export const handler = async (event?: any) => {
  try {
    await AppDataSource.initialize();
    console.log("✅ DB connected");

    // ---------- OPENAI HEALTH-CHECK ----------
    try {
      console.log("[AI] Running health-check image generation…");
      const testUrl = await generateProductImage("health-check tomato");
      if (testUrl) {
        console.log("[AI] Health-check OK, sample URL (S3):", testUrl);
      } else {
        console.warn("[AI] Health-check failed: no URL returned from OpenAI/S3");
      }
    } catch (e) {
      console.error("[AI] Health-check threw error:", e);
    }
    // ----------------------------------------

    const queueRepo = AppDataSource.getRepository(AiProductImageQueue);
    const pnRepo    = AppDataSource.getRepository(ProductName);
    const gpnRepo   = AppDataSource.getRepository(GlobalProductName);

    const BATCH_LIMIT = Number(process.env.AI_QUEUE_BATCH_LIMIT ?? 50);

    const queueItems = await queueRepo.find({
      where: {
        status: "pending",
        productNameId: Not(IsNull()),
      },
      take: BATCH_LIMIT,
      order: { createdAt: "ASC" },
    });

    console.log(`Found ${queueItems.length} pending AI product image queue items`);

    const results: any[] = [];

    for (const q of queueItems) {
      if (!q.productNameId) continue;

      try {
        // mark as processing (best-effort)
        await queueRepo.update(q.id, {
          status: "processing",
          processedAt: new Date(),
          error: null,
        });

        const pn = await pnRepo.findOne({ where: { id: q.productNameId } });
        if (!pn) {
          console.warn(`ProductName ${q.productNameId} not found, marking queue as failed`);
          await queueRepo.update(q.id, {
            status: "failed",
            processedAt: new Date(),
            error: "ProductName not found",
          });
          continue;
        }

        const canonicalName = norm(pn.canonicalName || pn.displayName);
        const collapsedName = collapse(pn.canonicalName || pn.displayName);

        // 1) Find or create GlobalProductName (canonical / collapsed)
        let global: GlobalProductName | null = null;

        // a) existing link
        if (pn.globalProductNameId) {
          global = await gpnRepo.findOne({ where: { id: pn.globalProductNameId } });
        }

        // b) fallback: canonical / collapsed variants
        if (!global) {
          global = await gpnRepo
            .createQueryBuilder("g")
            .where("LOWER(g.canonical_name) = :canonical", { canonical: canonicalName })
            .orWhere("LOWER(g.collapsed_name) = :collapsed", { collapsed: collapsedName })
            .orWhere(
              "REPLACE(LOWER(g.canonical_name), ' ', '') = :collapsed",
              { collapsed: collapsedName }
            )
            .getOne();
        }

        // c) still nothing → create; handle unique conflict
        if (!global) {
          let created = gpnRepo.create({
            canonicalName,
            collapsedName,
            defaultDisplayName: pn.displayName,
            imageUrl: null,
            synonyms: [pn.displayName],
          });

          try {
            global = await gpnRepo.save(created);
            console.log(`Created GlobalProductName id=${global.id} for "${canonicalName}"`);
          } catch (err: any) {
            console.warn(
              `Save GlobalProductName failed for "${canonicalName}", retrying lookup:`,
              err?.message || err
            );
            global = await gpnRepo
              .createQueryBuilder("g")
              .where("LOWER(g.collapsed_name) = :collapsed", { collapsed: collapsedName })
              .orWhere(
                "REPLACE(LOWER(g.canonical_name), ' ', '') = :collapsed",
                { collapsed: collapsedName }
              )
              .getOne();
            if (!global) throw err;
          }
        } else {
          // d) update synonyms with product display name if missing
          const synSet = new Set(global.synonyms ?? []);
          if (!synSet.has(pn.displayName)) {
            synSet.add(pn.displayName);
            global.synonyms = Array.from(synSet);
            global = await gpnRepo.save(global);
            console.log(
              `Updated synonyms for GlobalProductName id=${global.id}: ${global.synonyms?.join(", ")}`
            );
          }
        }

        // 2) Link ProductName → GlobalProductName
        if (!pn.globalProductNameId || pn.globalProductNameId !== global.id) {
          pn.globalProductNameId = global.id;
          await pnRepo.save(pn);
          console.log(
            `Linked ProductName id=${pn.id} to GlobalProductName id=${global.id}`
          );
        }

        // 3) If global has no image yet, call AI and propagate
        if (!global.imageUrl) {
          const label = global.defaultDisplayName || global.canonicalName;
          console.log(`[AI] Generating image for GlobalProductName id=${global.id}, label="${label}"`);
          const url = await generateProductImage(label, global.id); // 👈 S3 URL

          if (url) {
            // 3a) update global
            global.imageUrl = url;
            await gpnRepo.save(global);

            // 3b) update all ProductName rows for this global where image_url IS NULL
            await pnRepo
              .createQueryBuilder()
              .update(ProductName)
              .set({ imageUrl: url })
              .where("global_product_name_id = :gid", { gid: global.id })
              .andWhere("image_url IS NULL")
              .execute();

            console.log(
              `Set image for GlobalProductName id=${global.id} and all linked ProductName rows`
            );
          } else {
            console.warn(`AI did not return image for GlobalProductName id=${global.id}`);
          }
        } else {
          // even if GPN already has image, ensure this ProductName gets it if missing
          if (!pn.imageUrl && global.imageUrl) {
            pn.imageUrl = global.imageUrl;
            await pnRepo.save(pn);
            console.log(
              `Copied existing global image to ProductName id=${pn.id} from GlobalProductName id=${global.id}`
            );
          }
        }

        // 4) success → remove from queue
        await queueRepo.delete(q.id);

        results.push({
          queueId: q.id,
          productNameId: pn.id,
          globalProductNameId: global.id,
          status: "linked-and-imaged",
        });
      } catch (err: any) {
        console.error(`Error processing queue id=${q.id}`, err);
        await queueRepo.update(q.id, {
          status: "failed",
          processedAt: new Date(),
          error: String(err?.message || err),
        });
      }
    }

    await AppDataSource.destroy();
    console.log("✅ GlobalProductName + image queue processing complete");

    return {
      success: true,
      processed: results.length,
      results,
    };
  } catch (err) {
    console.error("❌ handler error:", err);
    try {
      await AppDataSource.destroy();
    } catch {}
    return { success: false, error: String(err) };
  }
};
