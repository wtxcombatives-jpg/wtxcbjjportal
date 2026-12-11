import {
  extractBearerToken,
  getStripeKeyMode,
  getStripeSecretKey,
  isVerifiedAdmin,
  stripeApiRequest,
  verifyAnyAuthSession,
} from './utils.js';

interface StripeCustomerObject {
  id: string;
  object: 'customer';
  name?: string | null;
  email?: string | null;
  phone?: string | null;
  description?: string | null;
  deleted?: boolean;
  created: number;
  shipping?: {
    name?: string | null;
    phone?: string | null;
  } | null;
  address?: {
    line1?: string | null;
    line2?: string | null;
    city?: string | null;
    state?: string | null;
    postal_code?: string | null;
    country?: string | null;
  } | null;
  metadata?: Record<string, string>;
}

export interface PreparedStripeMember {
  docId: string;
  uid: string;
  displayName: string;
  firstName?: string;
  lastName?: string;
  email: string;
  hasRealEmail: boolean;
  phone?: string;
  stripeCustomerId: string;
  role: 'member';
  membershipType: string;
  membershipBillingLabel?: string;
  purchasedMembershipRate?: number;
  membershipStripePriceId?: string;
  accountType?: 'trial';
  trialStartDate?: string;
  trialEndDate?: string;
  belt: 'White';
  stripes: number;
  academy: string;
  attendanceCount: number;
  joinedDate: string;
  hasSignedWaiver: boolean;
  status: 'active';
  streetNumber?: string;
  streetName?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  permissions: {
    videoLibrary: boolean;
    aiCoach: boolean;
    scheduleBooking: boolean;
    trainingJournal: boolean;
    digitalWaivers: boolean;
  };
  allowedMenus: string[];
  isEctorMartinez: boolean;
  originalStripeCreated: number;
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

  const verifiedUser = await verifyAnyAuthSession(idToken);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return res.status(401).json({ error: 'Invalid or unverified session' });
  }

  const adminOk = await isVerifiedAdmin(
    verifiedUser.uid,
    verifiedUser.email,
    idToken,
    verifiedUser.provider
  );
  if (!adminOk) {
    return res.status(403).json({ error: 'Administrator access required to import Stripe customers' });
  }

  const secretKey = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(secretKey);
  if (!secretKey) {
    return res.status(400).json({
      error:
        'STRIPE_SECRET_KEY is not configured in server secrets. Add your Stripe Secret or Restricted Key (sk_live_... / rk_live_...) in AI Studio App Settings -> Secrets, then retry.',
      stripeConfigured: false,
      stripeMode,
    });
  }

  try {
    // 1. Fetch all active customers from Stripe with pagination (up to 2,000 customers)
    const rawCustomers: StripeCustomerObject[] = [];
    let startingAfter = '';

    for (let page = 0; page < 20; page++) {
      const qs = new URLSearchParams({ limit: '100' });
      if (startingAfter) qs.set('starting_after', startingAfter);

      const resp = await stripeApiRequest<{
        data: StripeCustomerObject[];
        has_more?: boolean;
      }>(`/customers?${qs.toString()}`, 'GET', undefined, secretKey);

      const items = Array.isArray(resp?.data) ? resp.data : [];
      const activeItems = items.filter((c) => !c?.deleted);
      rawCustomers.push(...activeItems);

      if (!resp?.has_more || items.length === 0) break;
      startingAfter = items[items.length - 1].id;
    }

    // 2. Fetch active subscriptions (best-effort) so we prefer customers with live subscriptions & capture rate/priceId
    const activeSubByCustomerId = new Map<
      string,
      { priceId?: string; amount?: number; nickname?: string }
    >();
    try {
      const subResp = await stripeApiRequest<{ data?: any[] }>(
        '/subscriptions?status=active&limit=100',
        'GET',
        undefined,
        secretKey
      );
      for (const sub of Array.isArray(subResp?.data) ? subResp.data : []) {
        const cid =
          typeof sub?.customer === 'string' ? sub.customer : sub?.customer?.id || '';
        if (!cid) continue;
        const firstItem = Array.isArray(sub?.items?.data) ? sub.items.data[0] : null;
        const priceObj = firstItem?.price || sub?.plan || null;
        const unitAmount =
          typeof priceObj?.unit_amount === 'number'
            ? Number((priceObj.unit_amount / 100).toFixed(2))
            : typeof priceObj?.amount === 'number'
            ? Number((priceObj.amount / 100).toFixed(2))
            : undefined;
        activeSubByCustomerId.set(cid, {
          priceId: typeof priceObj?.id === 'string' ? priceObj.id : undefined,
          amount: unitAmount,
          nickname:
            typeof priceObj?.nickname === 'string' && priceObj.nickname.trim()
              ? priceObj.nickname.trim().slice(0, 80)
              : undefined,
        });
      }
    } catch {
      // Optional if key lacks subscription read permission
    }

    // 3. Deduplicate customers sharing the same email:
    //    Prefer customer with active subscription -> real non-"Test Customer" name -> newest created timestamp
    const byEmail = new Map<string, StripeCustomerObject>();
    const noEmailCustomers: StripeCustomerObject[] = [];

    const scoreCustomer = (c: StripeCustomerObject): number => {
      let score = 0;
      if (activeSubByCustomerId.has(c.id)) score += 1_000_000_000_000;
      const lowerName = String(c.name || '').trim().toLowerCase();
      if (lowerName && !lowerName.includes('test customer')) score += 100_000_000_000;
      if (c.metadata?.firebase_uid) score += 10_000_000_000;
      score += Number(c.created || 0);
      return score;
    };

    for (const c of rawCustomers) {
      const em = String(c.email || '').trim().toLowerCase();
      if (!em || !em.includes('@')) {
        noEmailCustomers.push(c);
        continue;
      }
      const prev = byEmail.get(em);
      if (!prev || scoreCustomer(c) > scoreCustomer(prev)) {
        byEmail.set(em, c);
      }
    }

    const allCustomers = [...byEmail.values(), ...noEmailCustomers];
    const nowIso = new Date().toISOString();
    const trialEndIso = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    let ectorFound = false;

    // 4. Map every Stripe customer to Trial Member, EXCEPT Ector Martinez -> OG College Student
    const members: PreparedStripeMember[] = allCustomers.map((c) => {
      const rawName = String(c.name || c.shipping?.name || '').trim();
      const rawDesc = String(c.description || '').trim();
      const rawEmail = String(c.email || '').trim().toLowerCase();
      const rawPhone = String(c.phone || c.shipping?.phone || '').trim().slice(0, 40);

      const metaValues = c.metadata ? Object.values(c.metadata).join(' ') : '';
      const combinedText = `${rawName} ${rawDesc} ${rawEmail} ${metaValues}`
        .replace(/\s+/g, ' ')
        .toLowerCase();

      const isEctor =
        (combinedText.includes('ector') && combinedText.includes('martinez')) ||
        rawEmail.includes('ector.martinez') ||
        rawEmail.includes('ectormartinez') ||
        rawEmail === 'ector.m06@gmail.com';

      if (isEctor) ectorFound = true;

      const hasRealEmail = rawEmail.length >= 3 && rawEmail.includes('@');
      const safeEmail = (
        hasRealEmail
          ? rawEmail
          : isEctor
          ? 'ector.martinez@wtxcbjj.com'
          : `${c.id.toLowerCase()}@stripe-import.local`
      ).slice(0, 254);

      const displayName = (
        rawName ||
        (isEctor ? 'Ector Martinez' : '') ||
        rawDesc ||
        (hasRealEmail ? rawEmail.split('@')[0] : 'WTX Athlete')
      )
        .trim()
        .slice(0, 120);

      const nameParts = displayName.split(/\s+/).filter(Boolean);
      const firstName = nameParts[0] ? nameParts[0].slice(0, 60) : undefined;
      const lastName =
        nameParts.length > 1 ? nameParts.slice(1).join(' ').slice(0, 60) : undefined;

      const createdDate = new Date((c.created || Math.floor(Date.now() / 1000)) * 1000);
      const joinedDateStr = createdDate
        .toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric',
        })
        .slice(0, 40);

      const addrLine1 = String(c.address?.line1 || '').trim();
      const streetNumMatch = addrLine1.match(/^(\d+[\w-]*)\s+(.*)$/);
      const streetNumber = (streetNumMatch ? streetNumMatch[1] : '').slice(0, 30);
      const streetName = (streetNumMatch ? streetNumMatch[2] : addrLine1).slice(0, 100);

      const docId = `stripe-${c.id}`.slice(0, 128);
      const activeSub = activeSubByCustomerId.get(c.id);

      if (isEctor) {
        return {
          docId,
          uid: docId,
          displayName: rawName ? displayName : 'Ector Martinez',
          firstName: firstName || 'Ector',
          lastName: lastName || 'Martinez',
          email: safeEmail,
          hasRealEmail,
          phone: rawPhone,
          stripeCustomerId: c.id,
          role: 'member' as const,
          membershipType: 'OG College Student',
          membershipBillingLabel: activeSub?.nickname || 'OG College Student',
          purchasedMembershipRate: activeSub?.amount ?? 120,
          ...(activeSub?.priceId ? { membershipStripePriceId: activeSub.priceId } : {}),
          belt: 'White' as const,
          stripes: 0,
          academy: 'WTX Combatives HQ',
          attendanceCount: 0,
          joinedDate: joinedDateStr,
          hasSignedWaiver: false,
          status: 'active' as const,
          streetNumber,
          streetName,
          city: String(c.address?.city || '').slice(0, 60),
          state: String(c.address?.state || 'TX').slice(0, 60),
          zipCode: String(c.address?.postal_code || '').slice(0, 20),
          permissions: {
            videoLibrary: true,
            aiCoach: true,
            scheduleBooking: true,
            trainingJournal: true,
            digitalWaivers: true,
          },
          allowedMenus: [
            'dashboard',
            'schedule',
            'techniques',
            'news',
            'belts',
            'waivers',
            'family',
            'messages',
            'membership-store',
            'gear',
            'profile',
          ],
          isEctorMartinez: true,
          originalStripeCreated: c.created,
        };
      }

      return {
        docId,
        uid: docId,
        displayName,
        ...(firstName ? { firstName } : {}),
        ...(lastName ? { lastName } : {}),
        email: safeEmail,
        hasRealEmail,
        phone: rawPhone,
        stripeCustomerId: c.id,
        role: 'member' as const,
        membershipType: 'Trial Member',
        accountType: 'trial' as const,
        trialStartDate: nowIso,
        trialEndDate: trialEndIso,
        belt: 'White' as const,
        stripes: 0,
        academy: 'WTX Combatives HQ',
        attendanceCount: 0,
        joinedDate: joinedDateStr,
        hasSignedWaiver: false,
        status: 'active' as const,
        streetNumber,
        streetName,
        city: String(c.address?.city || '').slice(0, 60),
        state: String(c.address?.state || 'TX').slice(0, 60),
        zipCode: String(c.address?.postal_code || '').slice(0, 20),
        permissions: {
          videoLibrary: false,
          aiCoach: false,
          scheduleBooking: true,
          trainingJournal: false,
          digitalWaivers: true,
        },
        allowedMenus: [
          'dashboard',
          'schedule',
          'news',
          'waivers',
          'membership-store',
          'gear',
          'profile',
        ],
        isEctorMartinez: false,
        originalStripeCreated: c.created,
      };
    });

    return res.status(200).json({
      success: true,
      stripeConfigured: true,
      stripeMode,
      rawCustomerCount: rawCustomers.length,
      totalCustomers: allCustomers.length,
      ectorFound,
      members,
    });
  } catch (err: any) {
    return res.status(err?.statusCode || 500).json({
      error: err?.message || 'Failed to pull customers from Stripe',
    });
  }
}
