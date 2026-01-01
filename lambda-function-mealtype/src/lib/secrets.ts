// src/lib/secrets.ts
import { SecretsManagerClient, GetSecretValueCommand } from "@aws-sdk/client-secrets-manager";

const secretsClient = new SecretsManagerClient({ region: process.env.AWS_REGION || "us-east-1" });

// in-memory cache per container
let cachedSvc: any = null;

export async function getFirebaseServiceAccount(): Promise<any> {
  // Allow override via env var (base64 of service-account.json) - helpful for testing/deploying in console
  if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    try {
      const decoded = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, "base64").toString("utf8");
      const svc = JSON.parse(decoded);
      validateServiceAccount(svc);
      cachedSvc = svc;
      return svc;
    } catch (e) {
      throw new Error("FIREBASE_SERVICE_ACCOUNT_BASE64 is present but is not valid base64 JSON: " + String(e));
    }
  }

  if (cachedSvc) return cachedSvc;

  const name = process.env.FIREBASE_SECRET_NAME;
  if (!name) throw new Error("FIREBASE_SECRET_NAME env var is missing");

  const out = await secretsClient.send(new GetSecretValueCommand({ SecretId: name }));
  if (!out || !out.SecretString) throw new Error("Secret has no SecretString");

  let parsed: any;
  try {
    parsed = JSON.parse(out.SecretString);
  } catch (e) {
    throw new Error("SecretString is not valid JSON: " + String(e));
  }

  // Support wrapper shape: { service_account: "<stringified json>" } or { service_account: { ... } }
  if (parsed.service_account) {
    try {
      const serv = typeof parsed.service_account === "string" ? JSON.parse(parsed.service_account) : parsed.service_account;
      validateServiceAccount(serv);
      cachedSvc = serv;
      return serv;
    } catch (e) {
      throw new Error("Failed to parse nested 'service_account' in secret: " + String(e));
    }
  }

  // direct service account JSON
  validateServiceAccount(parsed);
  cachedSvc = parsed;
  return parsed;
}

function validateServiceAccount(svc: any) {
  if (!svc || typeof svc !== "object") throw new Error("Service account is not an object");
  if (!svc.client_email || !svc.private_key) {
    throw new Error("Service account JSON missing required fields (client_email or private_key)");
  }
}
