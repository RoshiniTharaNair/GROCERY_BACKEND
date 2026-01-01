// send_single.js
// Run as Lambda (exports.handler) OR locally: `node send_single.js`

require('dotenv').config();
const admin = require('firebase-admin');

function initFirebase() {
  if (admin.apps && admin.apps.length) return; // avoid re-init on warm Lambdas / reruns

  if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
    const svc = JSON.parse(
      Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8')
    );
    admin.initializeApp({ credential: admin.credential.cert(svc) });
  } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    // Will use the file pointed to by GOOGLE_APPLICATION_CREDENTIALS
    admin.initializeApp();
  } else {
    // Default creds (works on GCP); on AWS/local you MUST provide one of the above
    admin.initializeApp();
  }
}

async function sendOnce() {
  initFirebase();

  const token = (process.env.FCM_TOKEN || '').trim();
  if (!token) {
    throw new Error(
      'FCM_TOKEN is missing. Set it to a valid device registration token.'
    );
  }

  const message = {
    token,
    notification: {
      title: process.env.NOTIF_TITLE || 'Local Test',
      body: process.env.NOTIF_BODY || 'This is a test from Node script',
    },
    data: { localTest: 'true' },
    android: { priority: 'high' },
    apns: { headers: { 'apns-priority': '10' } },
  };

  const id = await admin.messaging().send(message);
  return id;
}

// Lambda entry
exports.handler = async () => {
  try {
    const id = await sendOnce();
    return { statusCode: 200, body: JSON.stringify({ message: `Message sent, id=${id}` }) };
  } catch (err) {
    console.error('Send error:', err);
    return { statusCode: 500, body: JSON.stringify({ error: 'Failed to send message', details: err.message }) };
  }
};

// If run directly with `node send_single.js`
if (require.main === module) {
  sendOnce()
    .then(id => {
      console.log(`Message sent, id=${id}`);
      process.exit(0);
    })
    .catch(err => {
      console.error('Send error:', err && err.stack || err);
      process.exit(1);
    });
}
