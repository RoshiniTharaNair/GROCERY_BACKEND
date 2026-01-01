import { PutObjectCommand, GetObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import { s3Client } from "../utils/s3Client";
import { Readable } from "stream";

const BUCKET_NAME = process.env.S3_BUCKET_NAME!;
const CLOUDFRONT_DOMAIN = process.env.CLOUDFRONT_DOMAIN; // optional

function publicUrlForKey(key: string): string {
  if (CLOUDFRONT_DOMAIN) return `https://${CLOUDFRONT_DOMAIN}/${key}`;
  const region =
    (typeof s3Client.config.region === "string" && s3Client.config.region) ||
    process.env.AWS_REGION ||
    "ap-south-1";
  return `https://${BUCKET_NAME}.s3.${region}.amazonaws.com/${key}`;
}

export async function uploadFile(
  key: string,
  body: Buffer | string,
  contentType?: string
) {
  const command = new PutObjectCommand({
    Bucket: BUCKET_NAME,
    Key: key,
    Body: body,
    ContentType: contentType,
    ContentDisposition: "inline",
    CacheControl: "public, max-age=31536000, immutable",
  });
  await s3Client.send(command);
  return publicUrlForKey(key);
}

export async function downloadFile(key: string): Promise<string> {
  const resp = await s3Client.send(new GetObjectCommand({ Bucket: BUCKET_NAME, Key: key }));
  const stream = resp.Body as Readable;
  const chunks: Uint8Array[] = [];
  for await (const chunk of stream) chunks.push(chunk as Uint8Array);
  return Buffer.concat(chunks).toString("utf-8");
}

// NEW: list files under a prefix, paginated
export async function listFilesUnderPrefix(
  prefix: string,
  opts?: { maxKeys?: number; continuationToken?: string }
): Promise<{
  items: { key: string; url: string; size?: number; lastModified?: string }[];
  nextContinuationToken?: string;
}> {
  const cmd = new ListObjectsV2Command({
    Bucket: BUCKET_NAME,
    Prefix: prefix.endsWith("/") ? prefix : `${prefix}/`,
    MaxKeys: opts?.maxKeys ?? 100,
    ContinuationToken: opts?.continuationToken,
  });

  const out = await s3Client.send(cmd);

  const items =
    (out.Contents || []).map((obj) => ({
      key: obj.Key!,
      url: publicUrlForKey(obj.Key!),
      size: obj.Size,
      lastModified: obj.LastModified?.toISOString(),
    })) ?? [];

  return {
    items,
    nextContinuationToken: out.IsTruncated ? out.NextContinuationToken : undefined,
  };
}
