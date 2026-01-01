// get-token.ts
import { GoogleAuth } from 'google-auth-library';
import * as fs from 'fs';

(async () => {
  const serviceAccount = JSON.parse(
    fs.readFileSync('zerothewaste-prod-fda8bac40345.json', 'utf8')
  );

  const auth = new GoogleAuth({
    credentials: {
      client_email: serviceAccount.client_email,
      private_key: serviceAccount.private_key,
    },
    scopes: ['https://www.googleapis.com/auth/androidpublisher'],
  });

  const client = await auth.getClient();
  const tokenObj = await client.getAccessToken();
  const accessToken =
    typeof tokenObj === 'string' ? tokenObj : tokenObj?.token;

  console.log('ACCESS_TOKEN:\n', accessToken);
})();
