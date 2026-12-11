import {
  extractBearerToken,
  fetchAuthorizedTargetUser,
  getSafeAppOrigin,
  getStripeKeyMode,
  getStripeSecretKey,
  isSafePublicHttpsUrl,
  isVerifiedAdmin,
  stripeApiRequest,
  verifyFirebaseIdToken,
} from './utils.js';
import { findOrCreateStripeCustomer } from './customers.js';

interface CheckoutItemPayload {
  itemKind?: 'gear' | 'membership';
  itemName: string;
  stripePriceId?: string;
  amount: number;
  quantity?: number;
  interval?: 'one_time' | 'week' | 'month' | 'year';
  intervalCount?: number;
  selectedColor?: string;
  selectedSize?: string;
  imageUrl?: string;
}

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

  const stripeSecret = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(stripeSecret);

  if (req.method === 'GET') {
    const sessionId = String(req.query?.session_id || '').trim();
    if (!/^cs_[a-zA-Z0-9_]+$/.test(sessionId)) {
      return res.status(400).json({ error: 'Valid Stripe checkout session_id required' });
    }
    if (!stripeSecret) {
      return res.status(200).json({ stripeConfigured: false, stripeMode, status: 'unavailable' });
    }
    try {
      const session = await stripeApiRequest<any>(
        `/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent&expand[]=subscription&expand[]=line_items&expand[]=line_items.data.price`,
        'GET'
      );
      if (session?.client_reference_id && session.client_reference_id !== verifiedUser.uid) {
        return res.status(403).json({ error: 'Forbidden session lookup' });
      }
      const sessionStatus = String(session?.status || 'open');
      const paymentStatus = String(session?.payment_status || 'unpaid');
      const pi =
        session?.payment_intent && typeof session.payment_intent === 'object'
          ? session.payment_intent
          : null;
      const piStatus = String(pi?.status || '');
      const lastPaymentError = String(pi?.last_payment_error?.message || '').trim();
      const declined =
        Boolean(lastPaymentError) ||
        (piStatus === 'requires_payment_method' && sessionStatus !== 'open') ||
        sessionStatus === 'expired';
      const approved =
        sessionStatus === 'complete' &&
        (paymentStatus === 'paid' || paymentStatus === 'no_payment_required') &&
        !declined;
      const reason = approved
        ? ''
        : lastPaymentError ||
          (sessionStatus === 'expired'
            ? 'Stripe checkout session expired without completing payment.'
            : declined
            ? 'Payment was declined by Stripe. Access has not been granted.'
            : 'Payment has not been completed in Stripe.');

      const lineItems: any[] = Array.isArray(session?.line_items?.data)
        ? session.line_items.data
        : [];
      const metaKind = String(session?.metadata?.kind || '');
      const metaPriceId = String(session?.metadata?.membership_price_id || '').trim();
      const matchedMembershipLi =
        (metaPriceId
          ? lineItems.find((li) => li?.price?.id === metaPriceId)
          : undefined) ||
        lineItems.find((li) => Boolean(li?.price?.recurring)) ||
        (metaKind === 'membership' ? lineItems[0] : undefined);

      const rawVerifiedMemAmount =
        typeof matchedMembershipLi?.price?.unit_amount === 'number'
          ? Number((matchedMembershipLi.price.unit_amount / 100).toFixed(2))
          : typeof matchedMembershipLi?.amount_total === 'number'
          ? Number((matchedMembershipLi.amount_total / 100).toFixed(2))
          : metaKind === 'membership' && typeof session?.amount_total === 'number'
          ? Number((session.amount_total / 100).toFixed(2))
          : session?.metadata?.membership_amount !== undefined
          ? Number(session.metadata.membership_amount)
          : undefined;

      const verifiedMembershipAmount =
        rawVerifiedMemAmount !== undefined && Number.isFinite(rawVerifiedMemAmount)
          ? rawVerifiedMemAmount
          : undefined;
      const verifiedStripePriceId = String(
        matchedMembershipLi?.price?.id || metaPriceId || ''
      ).trim();
      const verifiedMembershipInterval = String(
        matchedMembershipLi?.price?.recurring?.interval ||
          session?.metadata?.membership_interval ||
          ''
      ).trim();
      const rawIntCount =
        matchedMembershipLi?.price?.recurring?.interval_count ||
        Number(session?.metadata?.membership_interval_count || 0);
      const verifiedMembershipIntervalCount =
        Number.isFinite(rawIntCount) && rawIntCount > 0 ? rawIntCount : undefined;
      const verifiedFrequencyLabel = String(
        session?.metadata?.frequency_label || matchedMembershipLi?.price?.nickname || ''
      ).trim();

      const verifiedSubscriptionId = String(
        typeof session?.subscription === 'object'
          ? session?.subscription?.id || ''
          : session?.subscription || ''
      ).trim();
      const verifiedCustomerId = String(
        typeof session?.customer === 'object'
          ? session?.customer?.id || ''
          : session?.customer || ''
      ).trim();

      const familyCount = Math.max(
        0,
        Math.min(25, Number(session?.metadata?.family_count || 0) || 0)
      );
      const verifiedFamilyAssignments: Array<{
        userId: string;
        name: string;
        spotNumber: number;
        spotLabel: string;
        ageGroup: 'adult' | 'youth';
        amount: number;
        stripePriceId?: string;
      }> = [];
      if (metaKind === 'family_membership' && familyCount > 0) {
        for (let idx = 0; idx < familyCount; idx++) {
          const rawMeta = session?.metadata?.[`family_m_${idx}`];
          if (typeof rawMeta !== 'string' || !rawMeta.trim()) continue;
          try {
            const parsed = JSON.parse(rawMeta);
            if (parsed && typeof parsed.u === 'string' && parsed.u.trim()) {
              verifiedFamilyAssignments.push({
                userId: String(parsed.u).trim(),
                name: String(parsed.n || 'WTX Member').trim(),
                spotNumber: Number(parsed.s || idx + 1),
                spotLabel: String(parsed.l || `${idx + 1}`).trim(),
                ageGroup: parsed.g === 'youth' ? 'youth' : 'adult',
                amount: Number(parsed.a ?? 0),
                ...(typeof parsed.p === 'string' && parsed.p ? { stripePriceId: parsed.p } : {}),
              });
            }
          } catch {
            // ignore malformed metadata entry
          }
        }
      }

      return res.status(200).json({
        stripeConfigured: true,
        stripeMode,
        sessionId: session?.id || sessionId,
        status: sessionStatus,
        paymentStatus,
        approved,
        declined,
        reason,
        customerEmail: session?.customer_details?.email || session?.customer_email || '',
        amountTotal: typeof session?.amount_total === 'number' ? session.amount_total / 100 : 0,
        ...(verifiedMembershipAmount !== undefined ? { verifiedMembershipAmount } : {}),
        ...(verifiedStripePriceId ? { verifiedStripePriceId } : {}),
        ...(verifiedMembershipInterval ? { verifiedMembershipInterval } : {}),
        ...(verifiedMembershipIntervalCount ? { verifiedMembershipIntervalCount } : {}),
        ...(verifiedFrequencyLabel ? { verifiedFrequencyLabel } : {}),
        ...(verifiedSubscriptionId ? { verifiedSubscriptionId } : {}),
        ...(verifiedCustomerId ? { verifiedCustomerId } : {}),
        ...(verifiedFamilyAssignments.length > 0 ? { verifiedFamilyAssignments } : {}),
        targetUserId: String(session?.metadata?.target_uid || session?.metadata?.uid || '').trim(),
        metadata: session?.metadata || {},
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        error: err?.message || 'Unable to inspect Stripe checkout session',
      });
    }
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!stripeSecret) {
    return res.status(200).json({
      stripeConfigured: false,
      stripeMode,
      checkoutUrl: null,
      clientSecret: null,
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const requestedKind =
      body.kind === 'family_membership'
        ? 'family_membership'
        : body.kind === 'combined'
        ? 'combined'
        : body.kind === 'gear'
        ? 'gear'
        : 'membership';
    const uiMode: 'embedded' | 'hosted' = body.uiMode === 'embedded' ? 'embedded' : 'hosted';
    const origin = getSafeAppOrigin(req);

    if (requestedKind === 'family_membership') {
      const rawAssignments: any[] = Array.isArray(body.familyAssignments)
        ? body.familyAssignments.slice(0, 25)
        : [];
      if (rawAssignments.length === 0) {
        return res.status(400).json({ error: 'Select at least one family member for checkout.' });
      }

      const rawTier = String(body.membershipType || '').trim();
      const lowerTier = rawTier.toLowerCase();
      const canonicalTier: 'Guardian' | 'Responder / Military Service Member' =
        lowerTier.includes('responder') || lowerTier.includes('military')
          ? 'Responder / Military Service Member'
          : 'Guardian';

      const requesterAdmin = await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken);
      const payerUid = String(body.targetUserId || body.payerUserId || verifiedUser.uid).trim();
      let resolvedCustomerId =
        typeof body.stripeCustomerId === 'string' && /^cus_[a-zA-Z0-9]+$/.test(body.stripeCustomerId)
          ? body.stripeCustomerId
          : '';
      let customerLookupEmail = verifiedUser.email || '';

      if (payerUid && payerUid !== verifiedUser.uid) {
        const payerTarget = await fetchAuthorizedTargetUser({
          targetUid: payerUid,
          requesterUid: verifiedUser.uid,
          idToken,
          isAdmin: requesterAdmin,
        });
        if (!payerTarget.authorized) {
          return res.status(403).json({ error: 'Forbidden: unauthorized payer profile' });
        }
        if (!resolvedCustomerId && payerTarget.stripeCustomerId) {
          resolvedCustomerId = payerTarget.stripeCustomerId;
        }
        if (
          payerTarget.email &&
          !payerTarget.email.endsWith('@stripe-import.local') &&
          !payerTarget.email.endsWith('@guardian-managed.local')
        ) {
          customerLookupEmail = payerTarget.email;
        }
      }

      const normalizedAssignments: Array<{
        userId: string;
        name: string;
        spotNumber: number;
        spotLabel: string;
        ageGroup: 'adult' | 'youth';
        amount: number;
        stripePriceId?: string;
      }> = [];

      for (let i = 0; i < rawAssignments.length; i++) {
        const a = rawAssignments[i] || {};
        const uid = String(a.userId || '').trim();
        if (!uid) {
          return res.status(400).json({ error: 'Each family spot must reference a valid member.' });
        }
        if (uid !== verifiedUser.uid) {
          const authMember = await fetchAuthorizedTargetUser({
            targetUid: uid,
            requesterUid: verifiedUser.uid,
            idToken,
            isAdmin: requesterAdmin,
          });
          if (!authMember.authorized) {
            return res
              .status(403)
              .json({ error: `Forbidden: you cannot check out for family member ${uid}` });
          }
        }
        const spotNum = Math.max(1, Math.min(25, Math.round(Number(a.spotNumber) || i + 1)));
        const spotLabel = String(
          a.spotLabel || (spotNum === 1 ? '1st' : spotNum === 2 ? '2nd' : spotNum === 3 ? '3rd' : '4th+')
        )
          .trim()
          .slice(0, 12);
        const ageGroup: 'adult' | 'youth' = a.ageGroup === 'youth' ? 'youth' : 'adult';
        const amount = Math.max(0, Math.min(5000, Number(Number(a.amount || 0).toFixed(2))));
        const cleanPriceId =
          typeof a.stripePriceId === 'string' && /^price_[a-zA-Z0-9]+$/.test(a.stripePriceId)
            ? a.stripePriceId
            : '';

        normalizedAssignments.push({
          userId: uid,
          name: String(a.name || 'WTX Member').trim().slice(0, 80),
          spotNumber: spotNum,
          spotLabel,
          ageGroup,
          amount,
          ...(cleanPriceId ? { stripePriceId: cleanPriceId } : {}),
        });
      }

      if (!resolvedCustomerId && customerLookupEmail) {
        try {
          const synced = await findOrCreateStripeCustomer({
            email: customerLookupEmail,
            firebaseUid: payerUid || verifiedUser.uid,
          });
          resolvedCustomerId = synced.stripeCustomerId;
        } catch {
          resolvedCustomerId = '';
        }
      }

      const totalMonthly = Number(
        normalizedAssignments.reduce((sum, a) => sum + a.amount, 0).toFixed(2)
      );

      const params: Record<string, string | number> = {
        mode: 'subscription',
        client_reference_id: verifiedUser.uid,
        'metadata[uid]': verifiedUser.uid,
        'metadata[target_uid]': payerUid || verifiedUser.uid,
        'metadata[kind]': 'family_membership',
        'metadata[membership_type]': canonicalTier,
        'metadata[frequency_label]': 'Monthly Family Ladder',
        'metadata[membership_amount]': String(totalMonthly),
        'metadata[membership_interval]': 'month',
        'metadata[membership_interval_count]': '1',
        'metadata[family_count]': String(normalizedAssignments.length),
        'metadata[item_summary]': `Family ${canonicalTier} (${normalizedAssignments
          .map((a) => `${a.name} $${a.amount}/mo`)
          .join(', ')})`.slice(0, 480),
      };

      if (resolvedCustomerId) {
        params.customer = resolvedCustomerId;
      } else if (customerLookupEmail) {
        params.customer_email = customerLookupEmail;
      }

      if (uiMode === 'embedded') {
        params.ui_mode = 'embedded_page';
        params.redirect_on_completion = 'if_required';
        params.return_url = `${origin}/?stripe_checkout=success&kind=family_membership&session_id={CHECKOUT_SESSION_ID}`;
      } else {
        params.success_url = `${origin}/?stripe_checkout=success&kind=family_membership&session_id={CHECKOUT_SESSION_ID}`;
        params.cancel_url = `${origin}/?stripe_checkout=cancelled&kind=family_membership`;
      }

      for (let idx = 0; idx < normalizedAssignments.length; idx++) {
        const a = normalizedAssignments[idx];
        params[`line_items[${idx}][quantity]`] = 1;
        let usedPrice = false;
        if (a.stripePriceId) {
          try {
            const pObj = await stripeApiRequest<any>(
              `/prices/${encodeURIComponent(a.stripePriceId)}`,
              'GET'
            );
            if (
              pObj?.active &&
              pObj?.recurring?.interval === 'month' &&
              Number(pObj?.recurring?.interval_count || 1) === 1 &&
              pObj?.unit_amount === Math.round(a.amount * 100)
            ) {
              params[`line_items[${idx}][price]`] = a.stripePriceId;
              usedPrice = true;
            }
          } catch {
            usedPrice = false;
          }
        }
        if (!usedPrice) {
          params[`line_items[${idx}][price_data][currency]`] = 'usd';
          params[`line_items[${idx}][price_data][unit_amount]`] = Math.round(a.amount * 100);
          params[`line_items[${idx}][price_data][product_data][name]`] = `${canonicalTier} — ${
            a.spotLabel
          } Spot (${a.ageGroup === 'youth' ? 'Youth' : 'Adult'}) · ${a.name}`.slice(0, 200);
          params[`line_items[${idx}][price_data][recurring][interval]`] = 'month';
          params[`line_items[${idx}][price_data][recurring][interval_count]`] = 1;
        }
        params[`metadata[family_m_${idx}]`] = JSON.stringify({
          u: a.userId,
          n: a.name.slice(0, 60),
          s: a.spotNumber,
          l: a.spotLabel,
          g: a.ageGroup,
          a: a.amount,
          ...(a.stripePriceId ? { p: a.stripePriceId } : {}),
        }).slice(0, 490);
      }

      const session = await stripeApiRequest<{
        id: string;
        url?: string;
        client_secret?: string;
      }>('/checkout/sessions', 'POST', params);

      return res.status(200).json({
        stripeConfigured: true,
        stripeMode,
        uiMode,
        sessionId: session.id,
        clientSecret: session.client_secret || null,
        checkoutUrl: session.url || null,
      });
    }

    const requestedTargetUserId = String(body.targetUserId || '').trim();
    const isTargetingOtherUser =
      Boolean(requestedTargetUserId) && requestedTargetUserId !== verifiedUser.uid;
    let targetStripeCustomerId = '';
    let targetEmailForCustomer = '';

    if (isTargetingOtherUser) {
      const admin = await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken);
      const targetUser = await fetchAuthorizedTargetUser({
        targetUid: requestedTargetUserId,
        requesterUid: verifiedUser.uid,
        idToken,
        isAdmin: admin,
      });
      if (!targetUser.authorized) {
        return res
          .status(403)
          .json({ error: 'Forbidden: you cannot check out for this athlete profile' });
      }
      targetStripeCustomerId = targetUser.stripeCustomerId;
      if (
        targetUser.email &&
        !targetUser.email.endsWith('@stripe-import.local') &&
        !targetUser.email.endsWith('@guardian-managed.local')
      ) {
        targetEmailForCustomer = targetUser.email;
      }
    }

    const effectiveTargetUid = isTargetingOtherUser ? requestedTargetUserId : verifiedUser.uid;
    const customerId =
      typeof body.stripeCustomerId === 'string' && /^cus_[a-zA-Z0-9]+$/.test(body.stripeCustomerId)
        ? body.stripeCustomerId
        : targetStripeCustomerId;

    const rawItems: CheckoutItemPayload[] =
      Array.isArray(body.items) && body.items.length > 0
        ? body.items.slice(0, 25)
        : [
            {
              itemKind: requestedKind === 'gear' ? 'gear' : 'membership',
              itemName: String(body.itemName || 'WTX Combatives Purchase').trim(),
              stripePriceId: body.stripePriceId,
              amount: Number(body.amount) || 0,
              quantity: Number(body.quantity) || 1,
              interval: body.interval,
              intervalCount: body.intervalCount,
              selectedColor: body.selectedColor,
              selectedSize: body.selectedSize,
              imageUrl: body.imageUrl,
            },
          ];

    const hasMembershipItem =
      requestedKind === 'membership' ||
      rawItems.some((it) => it.itemKind === 'membership') ||
      (typeof body.membershipType === 'string' && body.membershipType.trim().length > 0);
    const hasGearItem =
      requestedKind === 'gear' || rawItems.some((it) => it.itemKind === 'gear');
    const kind: 'membership' | 'gear' | 'combined' =
      hasMembershipItem && hasGearItem
        ? 'combined'
        : hasMembershipItem
        ? 'membership'
        : 'gear';

    const params: Record<string, string | number> = {
      client_reference_id: verifiedUser.uid,
      'metadata[uid]': verifiedUser.uid,
      'metadata[target_uid]': effectiveTargetUid,
      'metadata[kind]': kind,
      'metadata[item_count]': String(rawItems.length),
    };
    if (hasMembershipItem) {
      if (typeof body.membershipType === 'string' && body.membershipType.trim()) {
        params['metadata[membership_type]'] = body.membershipType.trim().slice(0, 80);
      }
      if (typeof body.frequencyLabel === 'string' && body.frequencyLabel.trim()) {
        params['metadata[frequency_label]'] = body.frequencyLabel.trim().slice(0, 80);
      }
      if (typeof body.membershipAmount === 'number' && Number.isFinite(body.membershipAmount)) {
        params['metadata[membership_amount]'] = String(body.membershipAmount);
      }
    }

    if (uiMode === 'embedded') {
      params.ui_mode = 'embedded_page';
      params.redirect_on_completion = 'if_required';
      params.return_url = `${origin}/?stripe_checkout=success&kind=${kind}&session_id={CHECKOUT_SESSION_ID}`;
    } else {
      params.success_url = `${origin}/?stripe_checkout=success&kind=${kind}&session_id={CHECKOUT_SESSION_ID}`;
      params.cancel_url = `${origin}/?stripe_checkout=cancelled&kind=${kind}`;
    }

    let resolvedCustomerId = customerId;
    const customerLookupEmail = targetEmailForCustomer || verifiedUser.email || '';
    if (!resolvedCustomerId && customerLookupEmail) {
      try {
        const synced = await findOrCreateStripeCustomer({
          email: customerLookupEmail,
          firebaseUid: effectiveTargetUid,
        });
        resolvedCustomerId = synced.stripeCustomerId;
      } catch {
        resolvedCustomerId = '';
      }
    }

    if (resolvedCustomerId) {
      params.customer = resolvedCustomerId;
    } else if (customerLookupEmail) {
      params.customer_email = customerLookupEmail;
    }

    let mode: 'payment' | 'subscription' = 'payment';
    const summaryNames: string[] = [];
    const gearSummaryNames: string[] = [];
    let gearTotalAmount = 0;

    for (let idx = 0; idx < rawItems.length; idx++) {
      const it = rawItems[idx];
      const itKind: 'gear' | 'membership' =
        it.itemKind === 'membership'
          ? 'membership'
          : it.itemKind === 'gear'
          ? 'gear'
          : kind === 'membership'
          ? 'membership'
          : 'gear';
      const itemName = String(it.itemName || 'WTX Item').trim().slice(0, 160);
      const qty = Math.max(1, Math.min(50, Math.round(Number(it.quantity) || 1)));
      const amount = Math.max(0, Math.min(50000, Number(it.amount) || 0));
      const interval: 'one_time' | 'week' | 'month' | 'year' =
        it.interval === 'week' || it.interval === 'month' || it.interval === 'year'
          ? it.interval
          : 'one_time';
      const intervalCount = Math.max(1, Math.min(12, Math.round(Number(it.intervalCount) || 1)));
      const selectedColor = String(it.selectedColor || '').trim().slice(0, 40);
      const selectedSize = String(it.selectedSize || '').trim().slice(0, 40);
      const variantDetails = [selectedColor, selectedSize].filter(Boolean).join(' / ');
      const stripePriceId =
        typeof it.stripePriceId === 'string' && /^price_[a-zA-Z0-9]+$/.test(it.stripePriceId)
          ? it.stripePriceId
          : '';

      const itemSummaryLabel = variantDetails ? `${itemName} (${variantDetails})` : itemName;
      summaryNames.push(itemSummaryLabel);
      if (itKind === 'gear') {
        gearSummaryNames.push(qty > 1 ? `${qty}× ${itemSummaryLabel}` : itemSummaryLabel);
        gearTotalAmount += amount * qty;
      }
      params[`line_items[${idx}][quantity]`] = qty;

      let usedExistingPrice = false;
      let resolvedPriceUnitAmount: number | null = null;
      let resolvedPriceInterval: string | null = null;
      let resolvedPriceIntervalCount: number | null = null;
      let resolvedPriceNickname = '';

      if (stripePriceId && (itKind === 'membership' || !variantDetails)) {
        try {
          const priceObj = await stripeApiRequest<any>(
            `/prices/${encodeURIComponent(stripePriceId)}`,
            'GET'
          );
          if (priceObj?.active) {
            if (priceObj.recurring) mode = 'subscription';
            params[`line_items[${idx}][price]`] = stripePriceId;
            usedExistingPrice = true;
            if (typeof priceObj.unit_amount === 'number') {
              resolvedPriceUnitAmount = Number((priceObj.unit_amount / 100).toFixed(2));
            }
            if (priceObj.recurring?.interval) {
              resolvedPriceInterval = String(priceObj.recurring.interval);
              resolvedPriceIntervalCount = Number(priceObj.recurring.interval_count || 1);
            } else {
              resolvedPriceInterval = 'one_time';
              resolvedPriceIntervalCount = 1;
            }
            if (typeof priceObj.nickname === 'string' && priceObj.nickname.trim()) {
              resolvedPriceNickname = priceObj.nickname.trim().slice(0, 80);
            }
          }
        } catch {
          usedExistingPrice = false;
        }
      } else if (stripePriceId && itKind === 'gear') {
        try {
          const priceObj = await stripeApiRequest<any>(
            `/prices/${encodeURIComponent(stripePriceId)}`,
            'GET'
          );
          if (priceObj?.active && !priceObj?.recurring) {
            params[`line_items[${idx}][price]`] = stripePriceId;
            usedExistingPrice = true;
          }
        } catch {
          usedExistingPrice = false;
        }
      }

      if (!usedExistingPrice) {
        if (amount < 0 || (amount === 0 && itKind !== 'membership')) {
          return res.status(400).json({ error: `Valid amount required for "${itemName}"` });
        }
        if (interval !== 'one_time') {
          mode = 'subscription';
        }
        params[`line_items[${idx}][price_data][currency]`] = 'usd';
        params[`line_items[${idx}][price_data][unit_amount]`] = Math.round(amount * 100);
        params[`line_items[${idx}][price_data][product_data][name]`] = variantDetails
          ? `${itemName} — ${variantDetails}`
          : itemName;
        if (typeof it.imageUrl === 'string' && isSafePublicHttpsUrl(it.imageUrl)) {
          params[`line_items[${idx}][price_data][product_data][images][0]`] = it.imageUrl.slice(
            0,
            2000
          );
        }
        if (interval !== 'one_time') {
          params[`line_items[${idx}][price_data][recurring][interval]`] = interval;
          params[`line_items[${idx}][price_data][recurring][interval_count]`] = intervalCount;
        }
      }

      if (itKind === 'membership') {
        const authoritativeAmount =
          usedExistingPrice && resolvedPriceUnitAmount !== null
            ? resolvedPriceUnitAmount
            : Number(amount.toFixed(2));
        params['metadata[membership_amount]'] = String(authoritativeAmount);
        if (usedExistingPrice && stripePriceId) {
          params['metadata[membership_price_id]'] = stripePriceId;
        }
        params['metadata[membership_interval]'] = resolvedPriceInterval || interval;
        params['metadata[membership_interval_count]'] = String(
          resolvedPriceIntervalCount || intervalCount
        );
        if (!params['metadata[frequency_label]'] && resolvedPriceNickname) {
          params['metadata[frequency_label]'] = resolvedPriceNickname;
        }
      }
    }

    params.mode = mode;
    params['metadata[item_summary]'] = summaryNames.join(', ').slice(0, 480);
    if (gearSummaryNames.length > 0) {
      params['metadata[gear_summary]'] = gearSummaryNames.join(', ').slice(0, 480);
      params['metadata[gear_amount]'] = String(Number(gearTotalAmount.toFixed(2)));
    }

    const session = await stripeApiRequest<{
      id: string;
      url?: string;
      client_secret?: string;
    }>('/checkout/sessions', 'POST', params);

    return res.status(200).json({
      stripeConfigured: true,
      stripeMode,
      uiMode,
      sessionId: session.id,
      clientSecret: session.client_secret || null,
      checkoutUrl: session.url || null,
    });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({
      error: err?.message || 'Failed to create Stripe Checkout session',
    });
  }
}
