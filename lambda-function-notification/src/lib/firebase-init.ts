// src/lib/firebase-init.ts
import * as admin from "firebase-admin";
import { getFirebaseServiceAccount } from "./secrets";

let initialized = false;

export async function initFirebaseOnce() {
  if (initialized) return;
  const svc = await getFirebaseServiceAccount();
  console.log("Loaded Firebase Service Account:", svc.client_email);

  // basic sanity check (getFirebaseServiceAccount already validates, but double-check)
  if (!svc || !svc.client_email || !svc.private_key) {
    throw new Error("Invalid Firebase service account retrieved");
  }
  try {
    admin.initializeApp({
      credential: admin.credential.cert(svc),
      // optionally: databaseURL: process.env.FIREBASE_DB_URL
    });
    initialized = true;
  } catch (e) {
    // if initializeApp fails, rethrow with context
    throw new Error("Firebase initialization failed: " + String(e));
  }
}
