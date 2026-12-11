import {
  extractBearerToken,
  getSafeAppOrigin,
  getStripeKeyMode,
  getStripeSecretKey,
  isVerifiedAdmin,
  stripeApiRequest,
  verifyFirebaseIdToken,
} from './utils.js';
import { findOrCreateStripeCustomer } from './customers.js';

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  const idToken = extractBearerToken(req);
  if (!idToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const verifiedUser = await verifyFirebaseIdToken(idToken);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return res.status(401).json({ error: 'Invalid or unverified Firebase session' });
  }

  if (!(await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken))) {
    return res.status(403).json({ error: 'Admin access required for custom sales' });
  }

  const stripeSecret = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(stripeSecret);

  if (req.method === 'GET') {
    const sessionId = String(req.query?.session_id || '').trim();
    if (!/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
      return res.status(400).json({ error: 'Valid Stripe session_id required' });
    }
    if (!stripeSecret) {
      return res.status(200).json({ stripeConfigured: false, stripeMode, approved: false });
    }
    try {
      const session = await stripeApiRequest<any>(
        `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent`,
        'GET'
      );
      const sessionStatus = String(session?.status || 'open');
      const paymentStatus = String(session?.payment_status || 'unpaid');
      const approved = sessionStatus === 'complete' && paymentStatus === 'paid';

      const meta = session?.metadata || {};
      const amountTotal = typeof session?.amount_total === 'number' ? session.amount_total / 100 : Number(meta.exact_amount || 0);

      return res.status(200).json({
        stripeConfigured: true,
        stripeMode,
        approved,
        sessionId: session?.id || sessionId,
        saleName: meta.sale_name || 'Custom Sale',
        amountTotal,
        paymentDate: new Date().toISOString().slice(0, 10),
        expiryDate: meta.expiry_date || '',
        durationLabel: meta.duration_label || '',
        coveredUserIds: meta.covered_user_ids ? meta.covered_user_ids.split(',') : [],
        coveredMemberNames: meta.covered_member_names ? meta.covered_member_names.split('|') : [],
        primaryUserId: meta.primary_user_id || '',
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        error: err?.message || 'Unable to inspect custom sale Stripe session',
      });
    }
  }

  if (req.method === 'POST') {
    if (!stripeSecret) {
      return res.status(200).json({
        stripeConfigured: false,
        stripeMode,
        error: 'STRIPE_SECRET_KEY is not configured in server secrets.',
      });
    }

    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const saleName = String(body.saleName || '').trim().slice(0, 120);
    const exactAmount = Number(body.exactAmount);
    const primaryUserId = String(body.primaryUserId || '').trim().slice(0, 128);
    const customerEmail = String(body.customerEmail || verifiedUser.email || '').trim().toLowerCase();
    const customerName = String(body.customerName || 'WTX Client').trim().slice(0, 120);
    const durationLabel = String(body.durationLabel || 'Custom Duration').trim().slice(0, 80);
    const expiryDate = String(body.expiryDate || '').trim().slice(0, 40);
    const coveredUserIds: string[] = Array.isArray(body.coveredUserIds) ? body.coveredUserIds.map(String) : [];
    const coveredMemberNames: string[] = Array.isArray(body.coveredMemberNames) ? body.coveredMemberNames.map(String) : [];

    if (!saleName) {
      return res.status(400).json({ error: 'Sale name is required' });
    }
    if (!Number.isFinite(exactAmount) || exactAmount <= 0) {
      return res.status(400).json({ error: 'Valid custom dollar amount (> 0) is required' });
    }

    try {
      const unitAmountCents = Math.round(exactAmount * 100);
      const appOrigin = getSafeAppOrigin(req);

      let stripeCustomerId = '';
      if (customerEmail) {
        try {
          const custRes = await findOrCreateStripeCustomer({
            email: customerEmail,
            name: customerName,
          });
          stripeCustomerId = custRes.stripeCustomerId;
        } catch {
          // ignore
        }
      }

      const uiMode: 'embedded' | 'hosted' = body.uiMode === 'embedded' ? 'embedded' : 'hosted';
      const sessionParams: Record<string, any> = {
        mode: 'payment', // One-time payment mode, never subscription
        client_reference_id: verifiedUser.uid,
        'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][unit_amount]': unitAmountCents,
        'line_items[0][price_data][product_data][name]': saleName,
        'line_items[0][price_data][product_data][description]': `${durationLabel} · Covered Members: ${coveredMemberNames.join(', ')}`,
        'line_items[0][quantity]': 1,
        'metadata[kind]': 'custom_sale',
        'metadata[sale_name]': saleName,
        'metadata[exact_amount]': String(exactAmount),
        'metadata[primary_user_id]': primaryUserId,
        'metadata[duration_label]': durationLabel,
        'metadata[expiry_date]': expiryDate,
        'metadata[covered_user_ids]': coveredUserIds.join(',').slice(0, 480),
        'metadata[covered_member_names]': coveredMemberNames.join('|').slice(0, 480),
      };

      if (uiMode === 'embedded') {
        sessionParams.ui_mode = 'embedded_page';
        sessionParams.redirect_on_completion = 'if_required';
        sessionParams.return_url = `${appOrigin}/?stripe_checkout=success&kind=custom_sale&session_id={CHECKOUT_SESSION_ID}`;
      } else {
        sessionParams.success_url = `${appOrigin}/?stripe_checkout=success&kind=custom_sale&session_id={CHECKOUT_SESSION_ID}`;
        sessionParams.cancel_url = `${appOrigin}/?stripe_checkout=cancelled&kind=custom_sale`;
      }

      if (stripeCustomerId) {
        sessionParams.customer = stripeCustomerId;
      } else if (customerEmail) {
        sessionParams.customer_email = customerEmail;
      }

      const session = await stripeApiRequest<any>('/checkout/sessions', 'POST', sessionParams);

      return res.status(200).json({
        stripeConfigured: true,
        stripeMode,
        uiMode,
        sessionId: session.id,
        checkoutUrl: session.url || null,
        clientSecret: session.client_secret || null,
        startDate: new Date().toISOString().slice(0, 10),
        expiryDate,
        exactAmount,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        error: err?.message || 'Failed to create custom sale Stripe checkout session',
      });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
