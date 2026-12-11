import {
  extractBearerToken,
  getStripeKeyMode,
  getStripeSecretKey,
  isVerifiedAdmin,
  maskSecretKey,
  stripeApiRequest,
  verifyFirebaseIdToken,
} from './utils.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const idToken = extractBearerToken(req);
  if (!idToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const verifiedUser = await verifyFirebaseIdToken(idToken);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return res.status(401).json({ error: 'Invalid or unverified Firebase session' });
  }

  const adminOk = await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken);
  if (!adminOk) {
    return res.status(403).json({ error: 'Administrator access required' });
  }

  const secretKey = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(secretKey);
  let accountInfo: { livemode: boolean; currencies: string[] } | null = null;
  let liveCheckOk = false;
  let liveCheckError: string | undefined;

  if (secretKey) {
    try {
      const balance = await stripeApiRequest<any>('/balance', 'GET', undefined, secretKey);
      liveCheckOk = true;
      accountInfo = {
        livemode: Boolean(balance?.livemode),
        currencies: Array.isArray(balance?.available)
          ? balance.available.map((b: any) => b.currency).filter(Boolean)
          : ['usd'],
      };
    } catch (err: any) {
      liveCheckError = err?.message || 'Failed to verify key with Stripe API';
    }
  }

  return res.status(200).json({
    stripeConfigured: Boolean(secretKey),
    stripeMode,
    maskedSecretKey: maskSecretKey(secretKey),
    liveCheckOk,
    ...(liveCheckError ? { liveCheckError } : {}),
    ...(accountInfo ? { accountInfo } : {}),
  });
}
