import {
  extractBearerToken,
  fetchAuthorizedTargetUser,
  getStripeKeyMode,
  getStripeSecretKey,
  isVerifiedAdmin,
  loadFirebaseConfig,
  stripeApiRequest,
  verifyFirebaseIdToken,
} from './utils.js';

export interface StripePaymentScheduleResponse {
  stripeConfigured: boolean;
  stripeMode?: string;
  hasCustomer: boolean;
  stripeCustomerId?: string;
  hasActiveSchedule: boolean;
  status: string;
  nextPaymentDate: string | null;
  nextPaymentTimestamp: number | null;
  amount: number | null;
  currency?: string;
  intervalLabel: string | null;
  cancelAtPeriodEnd: boolean;
  planName: string | null;
  source: 'subscription' | 'subscription_schedule' | 'upcoming_invoice' | 'none';
}

function formatIntervalLabel(interval?: string, intervalCount = 1): string | null {
  const clean = String(interval || '').toLowerCase();
  const count = Math.max(1, Number(intervalCount) || 1);
  if (!clean) return null;
  if (clean === 'month') {
    if (count === 1) return 'Monthly';
    if (count === 3) return 'Quarterly';
    if (count === 6) return 'Every 6 Months';
    if (count === 12) return 'Yearly';
    return `Every ${count} Months`;
  }
  if (clean === 'year') return count === 1 ? 'Yearly' : `Every ${count} Years`;
  if (clean === 'week') return count === 1 ? 'Weekly' : `Every ${count} Weeks`;
  if (clean === 'day') return count === 1 ? 'Daily' : `Every ${count} Days`;
  return clean;
}

async function fetchUserStripeIdFromFirestore(
  uid: string,
  idToken: string
): Promise<string> {
  const { projectId, firestoreDatabaseId } = loadFirebaseConfig();
  if (!projectId || !uid || !idToken) return '';
  try {
    const safeDb = encodeURIComponent(firestoreDatabaseId);
    const safeUid = encodeURIComponent(uid);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${safeDb}/documents/users/${safeUid}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return '';
    const json: any = await res.json().catch(() => null);
    const cid = String(json?.fields?.stripeCustomerId?.stringValue || '').trim();
    return /^cus_[a-zA-Z0-9]+$/.test(cid) ? cid : '';
  } catch {
    return '';
  }
}

async function findStripeCustomerIdByEmail(
  email: string,
  secretKey: string
): Promise<string> {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@') || cleanEmail.endsWith('@stripe-import.local')) {
    return '';
  }
  try {
    const list = await stripeApiRequest<{ data?: any[] }>(
      `/customers?email=${encodeURIComponent(cleanEmail)}&limit=10`,
      'GET',
      undefined,
      secretKey
    );
    const candidates = (Array.isArray(list?.data) ? list.data : []).filter(
      (c) => !c?.deleted && String(c?.email || '').trim().toLowerCase() === cleanEmail
    );
    if (candidates.length === 1) return String(candidates[0].id || '');
    if (candidates.length > 1) {
      for (const cand of candidates) {
        try {
          const subs = await stripeApiRequest<{ data?: any[] }>(
            `/subscriptions?customer=${encodeURIComponent(cand.id)}&status=active&limit=1`,
            'GET',
            undefined,
            secretKey
          );
          if (Array.isArray(subs?.data) && subs.data.length > 0) {
            return String(cand.id || '');
          }
        } catch {
          // ignore
        }
      }
      return String(candidates[0].id || '');
    }
  } catch {
    // ignore
  }
  return '';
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

  const verifiedUser = await verifyFirebaseIdToken(idToken);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return res.status(401).json({ error: 'Invalid or unverified Firebase session' });
  }

  const secretKey = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(secretKey);
  if (!secretKey) {
    return res.status(200).json({
      stripeConfigured: false,
      stripeMode,
      hasCustomer: false,
      hasActiveSchedule: false,
      status: 'unconfigured',
      nextPaymentDate: null,
      nextPaymentTimestamp: null,
      amount: null,
      intervalLabel: null,
      cancelAtPeriodEnd: false,
      planName: null,
      source: 'none',
    } satisfies StripePaymentScheduleResponse);
  }

  try {
    const body =
      req.method === 'POST'
        ? typeof req.body === 'string'
          ? JSON.parse(req.body || '{}')
          : req.body || {}
        : req.query || {};

    const admin = await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken);
    const requestedCustomerId = String(body.stripeCustomerId || '').trim();
    const requestedEmail = String(body.email || '').trim().toLowerCase();
    const targetUid = String(body.targetUid || '').trim();
    const verifiedEmail = String(verifiedUser.email || '').trim().toLowerCase();

    let resolvedCustomerId = '';

    if (targetUid && targetUid !== verifiedUser.uid) {
      const targetUser = await fetchAuthorizedTargetUser({
        targetUid,
        requesterUid: verifiedUser.uid,
        idToken,
        isAdmin: admin,
      });
      if (!targetUser.authorized) {
        return res
          .status(403)
          .json({ error: 'Forbidden: you do not have guardianship over this athlete' });
      }
      if (admin && /^cus_[a-zA-Z0-9]+$/.test(requestedCustomerId)) {
        resolvedCustomerId = requestedCustomerId;
      } else if (targetUser.stripeCustomerId) {
        resolvedCustomerId = targetUser.stripeCustomerId;
      } else {
        const lookupEmail =
          targetUser.email &&
          !targetUser.email.endsWith('@stripe-import.local') &&
          !targetUser.email.endsWith('@guardian-managed.local')
            ? targetUser.email
            : admin
            ? requestedEmail
            : '';
        if (lookupEmail) {
          resolvedCustomerId = await findStripeCustomerIdByEmail(lookupEmail, secretKey);
        }
      }
    } else if (admin) {
      if (/^cus_[a-zA-Z0-9]+$/.test(requestedCustomerId)) {
        resolvedCustomerId = requestedCustomerId;
      } else if (requestedEmail) {
        resolvedCustomerId = await findStripeCustomerIdByEmail(requestedEmail, secretKey);
      }
    } else {
      const ownFirestoreCid = await fetchUserStripeIdFromFirestore(verifiedUser.uid, idToken);
      if (/^cus_[a-zA-Z0-9]+$/.test(requestedCustomerId)) {
        if (ownFirestoreCid && requestedCustomerId !== ownFirestoreCid) {
          return res.status(403).json({ error: 'Forbidden: Stripe customer does not belong to your account' });
        }
        if (!ownFirestoreCid) {
          const cust = await stripeApiRequest<any>(
            `/customers/${encodeURIComponent(requestedCustomerId)}`,
            'GET',
            undefined,
            secretKey
          ).catch(() => null);
          const custEmail = String(cust?.email || '').trim().toLowerCase();
          const custUid = String(cust?.metadata?.firebase_uid || '').trim();
          if (custUid !== verifiedUser.uid && (!verifiedEmail || custEmail !== verifiedEmail)) {
            return res.status(403).json({ error: 'Forbidden: Stripe customer does not match your account' });
          }
        }
        resolvedCustomerId = requestedCustomerId;
      } else if (ownFirestoreCid) {
        resolvedCustomerId = ownFirestoreCid;
      } else if (verifiedEmail) {
        resolvedCustomerId = await findStripeCustomerIdByEmail(verifiedEmail, secretKey);
      }
    }

    if (!resolvedCustomerId) {
      return res.status(200).json({
        stripeConfigured: true,
        stripeMode,
        hasCustomer: false,
        hasActiveSchedule: false,
        status: 'none',
        nextPaymentDate: null,
        nextPaymentTimestamp: null,
        amount: null,
        intervalLabel: null,
        cancelAtPeriodEnd: false,
        planName: null,
        source: 'none',
      } satisfies StripePaymentScheduleResponse);
    }

    // 1. Check customer's subscriptions in Stripe
    const subsResp = await stripeApiRequest<{ data?: any[] }>(
      `/subscriptions?customer=${encodeURIComponent(resolvedCustomerId)}&status=all&limit=20`,
      'GET',
      undefined,
      secretKey
    ).catch(() => ({ data: [] }));

    const allSubs = Array.isArray(subsResp?.data) ? subsResp.data : [];
    const statusPriority: Record<string, number> = {
      active: 1,
      trialing: 2,
      past_due: 3,
      unpaid: 4,
      incomplete: 5,
      paused: 6,
    };

    const activeSubs = allSubs
      .filter((s) => s && s.status !== 'canceled' && s.status !== 'incomplete_expired')
      .sort((a, b) => {
        const pa = statusPriority[String(a.status)] ?? 99;
        const pb = statusPriority[String(b.status)] ?? 99;
        if (pa !== pb) return pa - pb;
        return Number(b.created || 0) - Number(a.created || 0);
      });

    let nextTimestamp: number | null = null;
    let amount: number | null = null;
    let currency = 'usd';
    let intervalLabel: string | null = null;
    let cancelAtPeriodEnd = false;
    let status = 'none';
    let planName: string | null = null;
    let source: StripePaymentScheduleResponse['source'] = 'none';

    const topSub = activeSubs[0] || null;
    if (topSub) {
      source = 'subscription';
      const isPaused = Boolean(topSub.pause_collection) || topSub.status === 'paused';
      status = isPaused ? 'paused' : String(topSub.status || 'active');
      cancelAtPeriodEnd = Boolean(topSub.cancel_at_period_end);

      const firstItem = Array.isArray(topSub.items?.data) ? topSub.items.data[0] : null;
      const priceObj = firstItem?.price || topSub.plan || null;
      if (priceObj) {
        const rawUnitAmount =
          typeof priceObj.unit_amount === 'number'
            ? priceObj.unit_amount
            : typeof priceObj.amount === 'number'
            ? priceObj.amount
            : null;
        if (rawUnitAmount !== null) {
          const qty = Math.max(1, Number(firstItem?.quantity || 1));
          amount = Number(((rawUnitAmount * qty) / 100).toFixed(2));
        }
        if (typeof priceObj.currency === 'string') {
          currency = priceObj.currency.toLowerCase();
        }
        intervalLabel = formatIntervalLabel(
          priceObj.recurring?.interval || priceObj.interval,
          priceObj.recurring?.interval_count || priceObj.interval_count || 1
        );
        if (typeof priceObj.nickname === 'string' && priceObj.nickname.trim()) {
          planName = priceObj.nickname.trim();
        }
      }

      if (!isPaused) {
        const itemPeriodEnd = Number(firstItem?.current_period_end || 0);
        const subPeriodEnd = Number(topSub.current_period_end || 0);
        const trialEnd = Number(topSub.trial_end || 0);
        const cancelAt = Number(topSub.cancel_at || 0);

        if (status === 'trialing' && trialEnd > 0) {
          nextTimestamp = trialEnd;
        } else if (cancelAtPeriodEnd && cancelAt > 0) {
          nextTimestamp = cancelAt;
        } else if (subPeriodEnd > 0) {
          nextTimestamp = subPeriodEnd;
        } else if (itemPeriodEnd > 0) {
          nextTimestamp = itemPeriodEnd;
        }
      }
    }

    // 2. Check upcoming invoice (confirms exact next payment attempt timestamp if available)
    if (status !== 'paused') {
      try {
        const upcoming = await stripeApiRequest<any>(
          `/invoices/upcoming?customer=${encodeURIComponent(resolvedCustomerId)}`,
          'GET',
          undefined,
          secretKey
        );
        if (upcoming && !cancelAtPeriodEnd) {
          const upcomingTs = Number(
            upcoming.next_payment_attempt || upcoming.period_end || upcoming.created || 0
          );
          if (upcomingTs > 0) {
            nextTimestamp = upcomingTs;
            source = 'upcoming_invoice';
            if (status === 'none') status = 'active';
            if (amount === null && typeof upcoming.amount_due === 'number') {
              amount = Number((upcoming.amount_due / 100).toFixed(2));
            }
            if (typeof upcoming.currency === 'string') {
              currency = upcoming.currency.toLowerCase();
            }
          }
        }
      } catch {
        // 404 when no upcoming invoice exists, or restricted key lacks invoice read — safe to ignore
      }
    }

    // 3. Check subscription schedules if no next payment date was found yet
    if (!nextTimestamp && status !== 'paused') {
      try {
        const schedResp = await stripeApiRequest<{ data?: any[] }>(
          `/subscription_schedules?customer=${encodeURIComponent(resolvedCustomerId)}&limit=10`,
          'GET',
          undefined,
          secretKey
        );
        const schedules = (Array.isArray(schedResp?.data) ? schedResp.data : []).filter(
          (sc) => sc && (sc.status === 'active' || sc.status === 'not_started')
        );
        const sched = schedules[0] || null;
        if (sched) {
          const phases = Array.isArray(sched.phases) ? sched.phases : [];
          let schedTs = 0;
          if (sched.status === 'not_started' && phases[0]?.start_date) {
            schedTs = Number(phases[0].start_date);
          } else if (sched.current_phase?.end_date) {
            schedTs = Number(sched.current_phase.end_date);
          } else if (phases[0]?.end_date) {
            schedTs = Number(phases[0].end_date);
          }
          if (schedTs > 0) {
            nextTimestamp = schedTs;
            source = 'subscription_schedule';
            if (status === 'none') status = String(sched.status || 'active');
          }
        }
      } catch {
        // Safe to ignore if subscription_schedules is unavailable on restricted key
      }
    }

    const nextPaymentDate =
      nextTimestamp && Number.isFinite(nextTimestamp) && nextTimestamp > 0
        ? new Date(nextTimestamp * 1000).toISOString()
        : null;

    const hasActiveSchedule =
      status === 'active' ||
      status === 'trialing' ||
      status === 'past_due' ||
      status === 'unpaid' ||
      status === 'paused' ||
      status === 'not_started' ||
      Boolean(nextPaymentDate);

    return res.status(200).json({
      stripeConfigured: true,
      stripeMode,
      hasCustomer: true,
      stripeCustomerId: resolvedCustomerId,
      hasActiveSchedule,
      status,
      nextPaymentDate,
      nextPaymentTimestamp: nextTimestamp,
      amount,
      currency,
      intervalLabel,
      cancelAtPeriodEnd,
      planName,
      source,
    } satisfies StripePaymentScheduleResponse);
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({
      error: err?.message || 'Failed to check Stripe payment schedule',
    });
  }
}
