import {
  extractBearerToken,
  getStripeKeyMode,
  getStripeSecretKey,
  isVerifiedAdmin,
  stripeApiRequest,
  verifyFirebaseIdToken,
} from './utils.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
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

  const isAdmin = await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken);
  const stripeSecret = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(stripeSecret);

  if (!stripeSecret) {
    return res.status(200).json({
      stripeConfigured: false,
      stripeMode,
      updated: [],
      warning: 'STRIPE_SECRET_KEY is not configured in server secrets.',
    });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
  const updates: Array<{
    userId: string;
    stripeCustomerId?: string;
    stripeSubscriptionId?: string;
    stripePriceId: string;
    previousPriceId?: string;
    amount: number;
    spotLabel: string;
  }> = Array.isArray(body.updates) ? body.updates : [];

  if (updates.length === 0) {
    return res.status(200).json({ stripeConfigured: true, stripeMode, updated: [] });
  }

  const results: any[] = [];
  const consumedSubItemIds = new Set<string>();
  const subscriptionCache = new Map<string, any>();

  for (const item of updates) {
    const custId = String(item.stripeCustomerId || '').trim();
    const explicitSubId = String(item.stripeSubscriptionId || '').trim();
    const targetPriceId = String(item.stripePriceId || '').trim();
    if (!targetPriceId) continue;

    try {
      let activeSub: any = null;
      if (explicitSubId) {
        if (subscriptionCache.has(explicitSubId)) {
          activeSub = subscriptionCache.get(explicitSubId);
        } else {
          activeSub = await stripeApiRequest<any>(
            `/subscriptions/${encodeURIComponent(explicitSubId)}`,
            'GET'
          );
          if (activeSub?.id) subscriptionCache.set(explicitSubId, activeSub);
        }
      } else {
        if (!custId) {
          results.push({ userId: item.userId, status: 'skipped', reason: 'Missing stripeCustomerId' });
          continue;
        }
        if (subscriptionCache.has(`cust:${custId}`)) {
          activeSub = subscriptionCache.get(`cust:${custId}`);
        } else {
          const subsRes = await stripeApiRequest<any>(
            `/subscriptions?customer=${encodeURIComponent(custId)}&status=all&limit=5`,
            'GET'
          );
          const subs = Array.isArray(subsRes?.data) ? subsRes.data : [];
          activeSub = subs.find((s: any) => s.status === 'active' || s.status === 'trialing') || subs[0];
          if (activeSub?.id) {
            subscriptionCache.set(`cust:${custId}`, activeSub);
            subscriptionCache.set(activeSub.id, activeSub);
          }
        }
      }

      if (!activeSub || !activeSub.id) {
        results.push({ userId: item.userId, status: 'no_subscription', customerId: custId });
        continue;
      }

      const subItems: any[] = Array.isArray(activeSub.items?.data) ? activeSub.items.data : [];
      if (subItems.length === 0) {
        results.push({ userId: item.userId, status: 'error', reason: 'No subscription item found' });
        continue;
      }

      const prevPrice = String(item.previousPriceId || '').trim();
      const matchedItem =
        (prevPrice
          ? subItems.find((si) => !consumedSubItemIds.has(si.id) && si.price?.id === prevPrice)
          : undefined) ||
        subItems.find((si) => !consumedSubItemIds.has(si.id) && si.price?.id === targetPriceId) ||
        subItems.find((si) => !consumedSubItemIds.has(si.id)) ||
        subItems[0];

      consumedSubItemIds.add(matchedItem.id);

      const updatedSub = await stripeApiRequest<any>(
        `/subscriptions/${encodeURIComponent(activeSub.id)}`,
        'POST',
        {
          [`items[0][id]`]: matchedItem.id,
          [`items[0][price]`]: targetPriceId,
          proration_behavior: 'create_prorations',
        }
      );

      results.push({
        userId: item.userId,
        status: 'updated',
        subscriptionId: updatedSub.id,
        subscriptionItemId: matchedItem.id,
        newPriceId: targetPriceId,
        spotLabel: item.spotLabel,
      });
    } catch (err: any) {
      results.push({
        userId: item.userId,
        status: 'error',
        error: err?.message || 'Stripe API update failed',
      });
    }
  }

  return res.status(200).json({
    stripeConfigured: true,
    stripeMode,
    updated: results,
  });
}
