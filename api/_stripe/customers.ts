import {
  extractBearerToken,
  getStripeKeyMode,
  getStripeSecretKey,
  isVerifiedAdmin,
  stripeApiRequest,
  verifyFirebaseIdToken,
} from './utils.js';

export interface EnsureStripeCustomerParams {
  email: string;
  name?: string;
  phone?: string;
  streetNumber?: string;
  streetName?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  firebaseUid?: string;
}

export async function findOrCreateStripeCustomer(
  input: EnsureStripeCustomerParams
): Promise<{
  stripeCustomerId: string;
  matchedCustomerIds: string[];
  created: boolean;
  matchedExisting: boolean;
}> {
  const cleanEmail = String(input.email || '').trim().toLowerCase().slice(0, 254);
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('A valid email address is required to sync a Stripe customer');
  }

  const emailMatchedCandidates: any[] = [];
  const addCandidate = (c: any) => {
    if (!c || c.deleted || typeof c.id !== 'string' || !/^cus_[a-zA-Z0-9]+$/.test(c.id)) return;
    if (!emailMatchedCandidates.some((x) => x.id === c.id)) {
      emailMatchedCandidates.push(c);
    }
  };

  // 1. Exact email lookup (fast, indexed in Stripe)
  try {
    const list = await stripeApiRequest<{ data?: any[] }>(
      `/customers?email=${encodeURIComponent(cleanEmail)}&limit=20`,
      'GET'
    );
    const candidates = Array.isArray(list?.data) ? list.data : [];
    candidates
      .filter((c) => !c?.deleted && String(c?.email || '').trim().toLowerCase() === cleanEmail)
      .forEach(addCandidate);
  } catch {
    // Continue to search fallback
  }

  // 2. Fallback case-insensitive search in Stripe in case customer email has mixed case
  try {
    const escapedEmail = cleanEmail.replace(/["\\]/g, '');
    const searchRes = await stripeApiRequest<{ data?: any[] }>(
      `/customers/search?query=${encodeURIComponent(`email:"${escapedEmail}"`)}&limit=20`,
      'GET'
    );
    const candidates = Array.isArray(searchRes?.data) ? searchRes.data : [];
    candidates
      .filter((c) => !c?.deleted && String(c?.email || '').trim().toLowerCase() === cleanEmail)
      .forEach(addCandidate);
  } catch {
    // Search API may not be enabled on older restricted keys; ignore safely
  }

  const line1 = [String(input.streetNumber || '').trim(), String(input.streetName || '').trim()]
    .filter(Boolean)
    .join(' ')
    .slice(0, 200);
  const city = String(input.city || '').trim().slice(0, 80);
  const state = String(input.state || '').trim().slice(0, 40);
  const zipCode = String(input.zipCode || '').trim().slice(0, 20);
  const name = String(input.name || '').trim().slice(0, 120);
  const phone = String(input.phone || '').trim().slice(0, 40);
  const uid = String(input.firebaseUid || '').trim().slice(0, 128);

  // 3. Fallback search by member name in Stripe if no customer was matched by email
  if (emailMatchedCandidates.length === 0 && name && name.length >= 3) {
    try {
      const escapedName = name.replace(/["\\]/g, '');
      const searchRes = await stripeApiRequest<{ data?: any[] }>(
        `/customers/search?query=${encodeURIComponent(`name:"${escapedName}"`)}&limit=10`,
        'GET'
      );
      const candidates = Array.isArray(searchRes?.data) ? searchRes.data : [];
      candidates
        .filter(
          (c) =>
            !c?.deleted &&
            String(c?.name || '').trim().toLowerCase() === name.toLowerCase()
        )
        .forEach(addCandidate);
    } catch {
      // Ignore if search API not enabled
    }
  }

  // Score candidates identically to importCustomers (active sub / real name / firebase_uid / newest created)
  let matched: any = null;
  let matchedCustomerIds: string[] = [];
  if (emailMatchedCandidates.length > 0) {
    const activeSubCustomerIds = new Set<string>();
    if (emailMatchedCandidates.length > 1) {
      await Promise.all(
        emailMatchedCandidates.slice(0, 6).map(async (c) => {
          try {
            const subRes = await stripeApiRequest<{ data?: any[] }>(
              `/subscriptions?customer=${encodeURIComponent(c.id)}&status=active&limit=1`,
              'GET'
            );
            if (Array.isArray(subRes?.data) && subRes.data.length > 0) {
              activeSubCustomerIds.add(c.id);
            }
          } catch {
            // Optional if key lacks subscription read
          }
        })
      );
    }

    const scoreCandidate = (c: any): number => {
      let score = 0;
      if (activeSubCustomerIds.has(c.id)) score += 1_000_000_000_000;
      const lowerName = String(c.name || '').trim().toLowerCase();
      if (lowerName && !lowerName.includes('test customer')) score += 100_000_000_000;
      if (c.metadata?.firebase_uid) score += 10_000_000_000;
      score += Number(c.created || 0);
      return score;
    };

    const sorted = [...emailMatchedCandidates].sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
    matched = sorted[0];
    matchedCustomerIds = sorted.map((c) => c.id);
  }

  if (matched && typeof matched.id === 'string' && /^cus_[a-zA-Z0-9]+$/.test(matched.id)) {
    // Backfill missing contact/UID metadata on the existing Stripe customer without creating a duplicate
    const updateParams: Record<string, string> = {};
    if (cleanEmail && (!matched.email || String(matched.email).endsWith('@stripe-import.local'))) {
      updateParams.email = cleanEmail;
    }
    if (name && !matched.name) updateParams.name = name;
    if (phone && !matched.phone) updateParams.phone = phone;
    if (uid && !matched.metadata?.firebase_uid) updateParams['metadata[firebase_uid]'] = uid;
    if (line1 && !matched.address?.line1) {
      updateParams['address[line1]'] = line1;
      if (city) updateParams['address[city]'] = city;
      if (state) updateParams['address[state]'] = state;
      if (zipCode) updateParams['address[postal_code]'] = zipCode;
      updateParams['address[country]'] = 'US';
    }
    if (Object.keys(updateParams).length > 0) {
      try {
        await stripeApiRequest(`/customers/${encodeURIComponent(matched.id)}`, 'POST', updateParams);
      } catch {
        // Non-fatal if restricted key lacks customer write permission when already matched
      }
    }
    return {
      stripeCustomerId: matched.id,
      matchedCustomerIds,
      created: false,
      matchedExisting: true,
    };
  }

  // Create new Stripe customer
  const createParams: Record<string, string> = {
    email: cleanEmail,
    'metadata[source]': 'wtx_combatives_portal',
  };
  if (uid) createParams['metadata[firebase_uid]'] = uid;
  if (name) createParams.name = name;
  if (phone) createParams.phone = phone;
  if (line1) {
    createParams['address[line1]'] = line1;
    if (city) createParams['address[city]'] = city;
    if (state) createParams['address[state]'] = state;
    if (zipCode) createParams['address[postal_code]'] = zipCode;
    createParams['address[country]'] = 'US';
  }

  const created = await stripeApiRequest<{ id: string }>('/customers', 'POST', createParams);
  if (!created?.id || !/^cus_[a-zA-Z0-9]+$/.test(created.id)) {
    throw new Error('Stripe did not return a valid customer ID');
  }

  return {
    stripeCustomerId: created.id,
    matchedCustomerIds: [created.id],
    created: true,
    matchedExisting: false,
  };
}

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

  const stripeSecret = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(stripeSecret);
  if (!stripeSecret) {
    console.error(
      '[Stripe Customers] Stripe server key not configured — new signups cannot create a Stripe customer'
    );
    return res.status(200).json({
      stripeConfigured: false,
      stripeMode,
      stripeCustomerId: null,
      matchedCustomerIds: [],
      error: 'Stripe server key not configured — new signups cannot create a Stripe customer',
    });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const admin = await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken);

    const requestedEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const verifiedEmail = String(verifiedUser.email || '').trim().toLowerCase();

    // Regular members are pinned to their verified Firebase email to prevent cross-account lookup
    const targetEmail = admin && requestedEmail ? requestedEmail : verifiedEmail;
    const targetUid =
      admin && typeof body.targetUid === 'string' && body.targetUid.trim()
        ? body.targetUid.trim()
        : verifiedUser.uid;

    if (!targetEmail) {
      return res.status(400).json({ error: 'Verified email address is required' });
    }

    const result = await findOrCreateStripeCustomer({
      email: targetEmail,
      name: typeof body.name === 'string' ? body.name : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      streetNumber: typeof body.streetNumber === 'string' ? body.streetNumber : undefined,
      streetName: typeof body.streetName === 'string' ? body.streetName : undefined,
      city: typeof body.city === 'string' ? body.city : undefined,
      state: typeof body.state === 'string' ? body.state : undefined,
      zipCode: typeof body.zipCode === 'string' ? body.zipCode : undefined,
      firebaseUid: targetUid,
    });

    return res.status(200).json({
      stripeConfigured: true,
      stripeMode,
      stripeCustomerId: result.stripeCustomerId,
      matchedCustomerIds: result.matchedCustomerIds,
      created: result.created,
      matchedExisting: result.matchedExisting,
    });
  } catch (err: any) {
    console.error('[Stripe Customers] Failed to sync Stripe customer:', err);
    return res.status(err?.statusCode || 500).json({
      stripeConfigured: true,
      stripeMode,
      error: err?.message || 'Failed to sync Stripe customer',
    });
  }
}
