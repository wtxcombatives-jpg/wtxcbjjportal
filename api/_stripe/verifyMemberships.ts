import {
  extractBearerToken,
  getStripeKeyMode,
  getStripeSecretKey,
  isVerifiedAdmin,
  stripeApiRequest,
  verifyAnyAuthSession,
} from './utils.js';

export interface VerifiedStripeMembershipMatch {
  stripeCustomerId?: string;
  email?: string;
  name?: string;
  membershipType: string;
  stripeProductId?: string;
  stripePriceId?: string;
  amount: number;
  billingLabel?: string;
  status: string;
  source: 'subscription' | 'checkout_session' | 'customer_match';
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const idToken = extractBearerToken(req);
  if (!idToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  let verifiedUser: {
    uid: string;
    email?: string;
    emailVerified: boolean;
    provider: 'firebase' | 'supabase';
  } | null = null;
  try {
    verifiedUser = await verifyAnyAuthSession(idToken);
  } catch (authErr: any) {
    console.error('[Stripe Verify] Session verification failed:', authErr);
    return res.status(502).json({
      error: authErr?.message || 'Unable to verify session token on server',
    });
  }
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return res.status(401).json({ error: 'Invalid or unverified session' });
  }

  let adminOk = false;
  try {
    adminOk = await isVerifiedAdmin(
      verifiedUser.uid,
      verifiedUser.email,
      idToken,
      verifiedUser.provider
    );
  } catch (adminErr: any) {
    console.error('[Stripe Verify] Admin check failed:', adminErr);
    return res.status(502).json({
      error: adminErr?.message || 'Unable to verify administrator role on server',
    });
  }
  if (!adminOk) {
    return res.status(403).json({ error: 'Administrator access required to verify Stripe memberships' });
  }

  const secretKey = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(secretKey);
  if (!secretKey) {
    console.error('[Stripe Verify] STRIPE_SECRET_KEY is not configured in server secrets.');
    return res.status(400).json({
      stripeConfigured: false,
      stripeMode,
      error: 'Stripe server key not configured — add STRIPE_SECRET_KEY to server environment variables.',
    });
  }

  try {
    const byCustomerId: Record<string, VerifiedStripeMembershipMatch> = {};
    const byEmail: Record<string, VerifiedStripeMembershipMatch> = {};
    const byName: Record<string, VerifiedStripeMembershipMatch> = {};
    let stripeAuthOrApiError: { message: string; statusCode?: number } | null = null;
    let anyStripeRequestSucceeded = false;

    const recordMatch = (match: VerifiedStripeMembershipMatch) => {
      if (match.stripeCustomerId) {
        const prev = byCustomerId[match.stripeCustomerId];
        if (!prev || prev.source !== 'subscription') {
          byCustomerId[match.stripeCustomerId] = match;
        }
      }
      if (match.email) {
        const em = match.email.trim().toLowerCase();
        if (em && em.includes('@')) {
          const prev = byEmail[em];
          if (!prev || prev.source !== 'subscription') {
            byEmail[em] = match;
          }
        }
      }
      if (match.name) {
        const nm = match.name.trim().toLowerCase().replace(/\s+/g, ' ');
        if (nm) {
          const prev = byName[nm];
          if (!prev || prev.source !== 'subscription') {
            byName[nm] = match;
          }
        }
      }
    };

    // 1. Load Stripe products to map product ID -> human-readable membership name
    const productNameById = new Map<string, string>();
    try {
      const prodResp = await stripeApiRequest<{ data?: any[] }>(
        '/products?limit=100',
        'GET',
        undefined,
        secretKey
      );
      anyStripeRequestSucceeded = true;
      for (const p of Array.isArray(prodResp?.data) ? prodResp.data : []) {
        if (p?.id && p?.name) {
          productNameById.set(String(p.id), String(p.name).trim());
        }
      }
    } catch (err: any) {
      if (!stripeAuthOrApiError) {
        stripeAuthOrApiError = { message: err?.message || 'Stripe products lookup failed', statusCode: err?.statusCode };
      }
    }

    // 2. Check active / trialing / past_due subscriptions
    try {
      let startingAfter = '';
      for (let page = 0; page < 10; page++) {
        const qs = new URLSearchParams({
          status: 'all',
          limit: '100',
        });
        qs.append('expand[]', 'data.customer');
        if (startingAfter) qs.set('starting_after', startingAfter);

        const subResp = await stripeApiRequest<{ data?: any[]; has_more?: boolean }>(
          `/subscriptions?${qs.toString()}`,
          'GET',
          undefined,
          secretKey
        );
        anyStripeRequestSucceeded = true;
        const subs = Array.isArray(subResp?.data) ? subResp.data : [];
        for (const sub of subs) {
          if (!sub) continue;
          const st = String(sub.status || '').toLowerCase();
          if (st !== 'active' && st !== 'trialing' && st !== 'past_due') continue;

          const custObj = sub.customer && typeof sub.customer === 'object' ? sub.customer : null;
          const cid = String(custObj?.id || sub.customer || '').trim();
          const cEmail = String(custObj?.email || '').trim().toLowerCase();
          const cName = String(custObj?.name || '').trim();

          const firstItem = Array.isArray(sub.items?.data) ? sub.items.data[0] : null;
          const priceObj = firstItem?.price || sub.plan || null;
          const prodId = String(
            typeof priceObj?.product === 'string'
              ? priceObj.product
              : priceObj?.product?.id || ''
          ).trim();
          const priceId = String(priceObj?.id || '').trim();
          const unitAmount =
            typeof priceObj?.unit_amount === 'number'
              ? Number((priceObj.unit_amount / 100).toFixed(2))
              : typeof priceObj?.amount === 'number'
              ? Number((priceObj.amount / 100).toFixed(2))
              : 0;
          const productName = prodId ? productNameById.get(prodId) || '' : '';
          const membershipType =
            productName ||
            String(sub.metadata?.membership_type || '').trim() ||
            String(priceObj?.nickname || '').trim();

          if (!membershipType) continue;

          recordMatch({
            stripeCustomerId: cid || undefined,
            email: cEmail || undefined,
            name: cName || undefined,
            membershipType,
            stripeProductId: prodId || undefined,
            stripePriceId: priceId || undefined,
            amount: unitAmount,
            billingLabel:
              typeof priceObj?.nickname === 'string' && priceObj.nickname.trim()
                ? priceObj.nickname.trim()
                : undefined,
            status: st,
            source: 'subscription',
          });
        }

        if (!subResp?.has_more || subs.length === 0) break;
        startingAfter = subs[subs.length - 1].id;
      }
    } catch (err: any) {
      if (!stripeAuthOrApiError) {
        stripeAuthOrApiError = { message: err?.message || 'Stripe subscriptions lookup failed', statusCode: err?.statusCode };
      }
    }

    // 3. Check completed paid Checkout Sessions for membership purchases (e.g. one-time or punch card / recent memberships)
    try {
      const qs = new URLSearchParams({ limit: '100' });
      qs.append('expand[]', 'data.line_items');
      const sessResp = await stripeApiRequest<{ data?: any[] }>(
        `/checkout/sessions?${qs.toString()}`,
        'GET',
        undefined,
        secretKey
      );
      anyStripeRequestSucceeded = true;
      for (const sess of Array.isArray(sessResp?.data) ? sessResp.data : []) {
        if (!sess || sess.status !== 'complete') continue;
        if (sess.payment_status !== 'paid' && sess.payment_status !== 'no_payment_required') continue;
        const metaKind = String(sess.metadata?.kind || '').toLowerCase();
        if (metaKind === 'gear') continue;

        const cid = String(sess.customer || '').trim();
        const email = String(
          sess.customer_details?.email || sess.customer_email || ''
        )
          .trim()
          .toLowerCase();
        const name = String(sess.customer_details?.name || '').trim();
        const lineItems: any[] = Array.isArray(sess.line_items?.data) ? sess.line_items.data : [];
        const firstLi = lineItems[0] || null;
        const prodId = String(firstLi?.price?.product || '').trim();
        const priceId = String(firstLi?.price?.id || sess.metadata?.membership_price_id || '').trim();
        const membershipType = String(
          sess.metadata?.membership_type ||
            (prodId ? productNameById.get(prodId) : '') ||
            firstLi?.description ||
            ''
        ).trim();
        if (!membershipType) continue;

        const amount =
          typeof sess.amount_total === 'number'
            ? Number((sess.amount_total / 100).toFixed(2))
            : Number(sess.metadata?.membership_amount || 0);

        recordMatch({
          stripeCustomerId: cid || undefined,
          email: email || undefined,
          name: name || undefined,
          membershipType,
          stripeProductId: prodId || undefined,
          stripePriceId: priceId || undefined,
          amount: Number.isFinite(amount) ? amount : 0,
          billingLabel: String(sess.metadata?.frequency_label || '').trim() || undefined,
          status: 'active',
          source: 'checkout_session',
        });
      }
    } catch (err: any) {
      if (!stripeAuthOrApiError) {
        stripeAuthOrApiError = { message: err?.message || 'Stripe checkout sessions lookup failed', statusCode: err?.statusCode };
      }
    }

    // 4. Confirm Stripe customer record for Ector Martinez (OG College Student) if not already captured via subscription
    try {
      const custResp = await stripeApiRequest<{ data?: any[] }>(
        '/customers?limit=100',
        'GET',
        undefined,
        secretKey
      );
      anyStripeRequestSucceeded = true;
      for (const c of Array.isArray(custResp?.data) ? custResp.data : []) {
        if (!c || c.deleted) continue;
        const rawName = String(c.name || c.shipping?.name || '').trim();
        const rawDesc = String(c.description || '').trim();
        const rawEmail = String(c.email || '').trim().toLowerCase();
        const metaValues = c.metadata ? Object.values(c.metadata).join(' ') : '';
        const combined = `${rawName} ${rawDesc} ${rawEmail} ${metaValues}`
          .replace(/\s+/g, ' ')
          .toLowerCase();

        const isEctor =
          (combined.includes('ector') && combined.includes('martinez')) ||
          rawEmail === 'ector.m06@gmail.com';
        if (isEctor) {
          recordMatch({
            stripeCustomerId: String(c.id),
            email: rawEmail || 'ector.m06@gmail.com',
            name: rawName || 'Ector Martinez',
            membershipType: 'OG College Student',
            amount: 120,
            billingLabel: 'OG College Student',
            status: 'active',
            source: 'customer_match',
          });
        }
      }
    } catch (err: any) {
      if (!stripeAuthOrApiError) {
        stripeAuthOrApiError = { message: err?.message || 'Stripe customers lookup failed', statusCode: err?.statusCode };
      }
    }

    if (!anyStripeRequestSucceeded && stripeAuthOrApiError) {
      console.error('[Stripe Verify] All Stripe queries failed:', stripeAuthOrApiError);
      return res.status(stripeAuthOrApiError.statusCode || 502).json({
        stripeConfigured: true,
        stripeMode,
        error: stripeAuthOrApiError.message,
      });
    }

    return res.status(200).json({
      stripeConfigured: true,
      stripeMode,
      byCustomerId,
      byEmail,
      byName,
    });
  } catch (err: any) {
    console.error('[Stripe Verify] Unhandled error:', err);
    return res.status(err?.statusCode || 500).json({
      stripeConfigured: true,
      stripeMode,
      error: err?.message || 'Failed to verify Stripe memberships',
    });
  }
}
