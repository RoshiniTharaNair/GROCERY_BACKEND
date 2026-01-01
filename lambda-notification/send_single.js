// send_single.js
const admin = require('firebase-admin');

function loadSvc() {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    return JSON.parse(Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8'));
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return null; // admin.initializeApp() will pick it up
  }
  throw new Error('Set FIREBASE_SERVICE_ACCOUNT_BASE64 or GOOGLE_APPLICATION_CREDENTIALS');
}

async function main() {
  const svc = loadSvc();
  if (svc) admin.initializeApp({ credential: admin.credential.cert(svc) });
  else admin.initializeApp();

  const token = process.env.FCM_TOKEN;
  if (!token) {
    console.error('Please set the FCM_TOKEN env var to a device token');
    process.exit(1);
  }

  const message = {
    token,
    notification: {
      title: process.env.NOTIF_TITLE || 'Local Test',
      body: process.env.NOTIF_BODY || 'This is a test from local machine',
    },
    data: { localTest: 'true' },
  };

  try {
    const id = await admin.messaging().send(message);
    console.log('Message sent, id =', id);
  } catch (err) {
    console.error('Send error:', err);
  } finally {
    // exit (admin might keep sockets open)
    process.exit(0);
  }
}

main();
