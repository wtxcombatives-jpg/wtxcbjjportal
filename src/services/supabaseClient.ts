/// <reference types="vite/client" />
import { createClient, SupabaseClient, User as SupabaseUser, Session as SupabaseSession } from '@supabase/supabase-js';
import type { UserProfile } from '../types';

// Read configuration from client-side Vite environment variables
const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
export const DEFAULT_SUPABASE_URL = 'https://hybgbcuzuaofbuvzqctw.supabase.co';
const configuredSupabaseUrl = env.VITE_SUPABASE_URL?.trim() || DEFAULT_SUPABASE_URL;
const rawSupabaseUrl = configuredSupabaseUrl.replace(
  /^https:\/\/hybgbcuzuaofbuvzqctw\.supabase\.com\/?$/i,
  DEFAULT_SUPABASE_URL
);
// VITE_SUPABASE_PUBLISHABLE_KEY (with VITE_SUPABASE_ANON_KEY fallback)
const rawSupabaseKey = (
  env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  env.VITE_SUPABASE_ANON_KEY ||
  ''
).trim();

const isConfigured = Boolean(
  rawSupabaseUrl &&
    rawSupabaseKey &&
    /^https?:\/\//i.test(rawSupabaseUrl) &&
    !rawSupabaseUrl.includes('placeholder')
);

let supabaseInstance: SupabaseClient | null = null;

if (isConfigured) {
  try {
    supabaseInstance = createClient(rawSupabaseUrl, rawSupabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch (err) {
    console.warn('[Supabase] Initialization warning:', err);
  }
}

export const supabase = supabaseInstance;

export function isSupabaseConfigured(): boolean {
  return isConfigured && Boolean(supabaseInstance);
}

export function getSupabaseConfig(): {
  url: string;
  hasKey: boolean;
  isConfigured: boolean;
} {
  return {
    url: rawSupabaseUrl,
    hasKey: Boolean(rawSupabaseKey),
    isConfigured: isSupabaseConfigured(),
  };
}

export function getSupabaseClient(): SupabaseClient | null {
  return supabaseInstance;
}

/**
 * Returns the exact preview return URL to register in the Supabase Dashboard
 * under Authentication -> URL Configuration -> Redirect URLs.
 */
export function getSupabasePreviewReturnUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return 'https://wtxcbjjportal.vercel.app';
}

/**
 * Initiates Google OAuth sign-in via Supabase
 */
export async function signInWithSupabaseGoogle(customRedirectUrl?: string) {
  if (!supabaseInstance) {
    throw new Error(
      'Supabase is not configured yet. Please define VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in your environment.'
    );
  }

  const redirectTo = customRedirectUrl || getSupabasePreviewReturnUrl();
  console.log('[Supabase Auth] Starting Google Sign-In with redirectTo:', redirectTo);

  const { data, error } = await supabaseInstance.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      queryParams: {
        prompt: 'select_account',
      },
    },
  });

  if (error) throw error;
  return data;
}

/**
 * Initiates Email / Password sign-in via Supabase
 */
export async function signInWithSupabaseEmail(email: string, password: string) {
  if (!supabaseInstance) {
    throw new Error('Supabase is not configured.');
  }
  const { data, error } = await supabaseInstance.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  if (error) throw error;
  return data;
}

/**
 * Initiates Sign-Up via Supabase
 */
export async function signUpWithSupabaseEmail(
  email: string,
  password: string,
  displayName?: string
) {
  if (!supabaseInstance) {
    throw new Error('Supabase is not configured.');
  }
  const redirectTo = getSupabasePreviewReturnUrl();
  const { data, error } = await supabaseInstance.auth.signUp({
    email: email.trim().toLowerCase(),
    password,
    options: {
      data: displayName ? { full_name: displayName.trim(), display_name: displayName.trim() } : {},
      emailRedirectTo: redirectTo,
    },
  });
  if (error) throw error;
  return data;
}

/**
 * Sends a password reset email via Supabase
 */
export async function sendSupabasePasswordResetEmail(email: string) {
  if (!supabaseInstance) {
    throw new Error('Supabase is not configured.');
  }
  const redirectTo = getSupabasePreviewReturnUrl();
  const { data, error } = await supabaseInstance.auth.resetPasswordForEmail(
    email.trim().toLowerCase(),
    { redirectTo }
  );
  if (error) throw error;
  return data;
}

/**
 * Signs out of Supabase
 */
export async function signOutSupabase(): Promise<void> {
  if (!supabaseInstance) return;
  try {
    await supabaseInstance.auth.signOut();
  } catch (err) {
    console.warn('[Supabase Auth] Sign-out warning:', err);
  }
}

/**
 * Gets the current active Supabase session
 */
export async function getSupabaseSession(): Promise<SupabaseSession | null> {
  if (!supabaseInstance) return null;
  const { data } = await supabaseInstance.auth.getSession();
  return data.session;
}

export type { SupabaseUser, SupabaseSession };

// ==============================================================================
// ATHLETE ROSTER & TRIAL ONBOARDING (SUPABASE PREVIEW)
// ==============================================================================

export function mapDbRowToUserProfile(row: any): UserProfile {
  return {
    id: String(row.id),
    authUid: row.auth_user_id ? String(row.auth_user_id) : undefined,
    email: String(row.email || '').toLowerCase().trim(),
    name: String(row.name || row.email?.split('@')[0] || 'WTX Athlete'),
    firstName: row.first_name ? String(row.first_name) : undefined,
    lastName: row.last_name ? String(row.last_name) : undefined,
    phone: row.phone ? String(row.phone) : undefined,
    role: (row.role || 'member') as UserProfile['role'],
    status: (row.status || 'pending_approval') as UserProfile['status'],
    membershipType: (row.membership_type || 'Trial Member') as UserProfile['membershipType'],
    belt: (row.belt || 'White') as UserProfile['belt'],
    stripes: Number(row.stripes || 0),
    academy: String(row.academy || 'WTX Combatives HQ'),
    attendanceCount: Number(row.attendance_count || 0),
    joinedDate: String(row.joined_date || 'Dec 2026'),
    avatarUrl: String(row.avatar_url || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=150'),
    dateOfBirth: row.date_of_birth ? String(row.date_of_birth) : undefined,
    beltPromotionDate: row.belt_promotion_date ? String(row.belt_promotion_date) : undefined,
    hasSignedWaiver: Boolean(row.has_signed_waiver),
    onboarded: Boolean(row.onboarded),
    accountType: (row.account_type || undefined) as UserProfile['accountType'],
    guardianIds: Array.isArray(row.guardian_ids) ? row.guardian_ids.map(String) : [],
    managedAthleteIds: Array.isArray(row.managed_athlete_ids) ? row.managed_athlete_ids.map(String) : [],
    dependents: Array.isArray(row.dependents) ? row.dependents : [],
    permissions: (row.permissions && typeof row.permissions === 'object')
      ? row.permissions
      : {
          videoLibrary: false,
          aiCoach: false,
          scheduleBooking: true,
          trainingJournal: false,
          digitalWaivers: true,
        },
    allowedMenus: Array.isArray(row.allowed_menus)
      ? row.allowed_menus
      : ['dashboard', 'schedule', 'techniques', 'news', 'belts', 'waivers', 'family', 'messages', 'gear', 'profile', 'membership-store'],
    stripeCustomerId: row.stripe_customer_id ? String(row.stripe_customer_id) : undefined,
    stripeSubscriptionId: row.stripe_subscription_id ? String(row.stripe_subscription_id) : undefined,
    membershipStripePriceId: row.membership_stripe_price_id ? String(row.membership_stripe_price_id) : undefined,
    purchasedMembershipRate: typeof row.purchased_membership_rate === 'number' ? row.purchased_membership_rate : undefined,
    membershipBillingLabel: row.membership_billing_label ? String(row.membership_billing_label) : undefined,
    trialStartDate: row.trial_start_date ? String(row.trial_start_date) : undefined,
    trialEndDate: row.trial_end_date ? String(row.trial_end_date) : undefined,
    linkStatus: (row.link_status || 'verified') as UserProfile['linkStatus'],
    linkReviewNotes: row.link_review_notes ? String(row.link_review_notes) : undefined,
    createdAt: row.created_at ? String(row.created_at) : undefined,
  };
}

export function userProfileToDbRow(profile: Partial<UserProfile>): Record<string, any> {
  const row: Record<string, any> = {};
  if (profile.id !== undefined) row.id = profile.id;
  if (profile.authUid !== undefined) row.auth_user_id = profile.authUid || null;
  if (profile.email !== undefined) row.email = (profile.email || '').toLowerCase().trim();
  if (profile.name !== undefined) row.name = profile.name;
  if (profile.firstName !== undefined) row.first_name = profile.firstName || null;
  if (profile.lastName !== undefined) row.last_name = profile.lastName || null;
  if (profile.phone !== undefined) row.phone = profile.phone || null;
  if (profile.role !== undefined) row.role = profile.role;
  if (profile.status !== undefined) row.status = profile.status;
  if (profile.membershipType !== undefined) row.membership_type = profile.membershipType;
  if (profile.belt !== undefined) row.belt = profile.belt;
  if (profile.stripes !== undefined) row.stripes = profile.stripes;
  if (profile.academy !== undefined) row.academy = profile.academy;
  if (profile.attendanceCount !== undefined) row.attendance_count = profile.attendanceCount;
  if (profile.joinedDate !== undefined) row.joined_date = profile.joinedDate;
  if (profile.avatarUrl !== undefined) row.avatar_url = profile.avatarUrl;
  if (profile.dateOfBirth !== undefined) row.date_of_birth = profile.dateOfBirth || null;
  if (profile.beltPromotionDate !== undefined) row.belt_promotion_date = profile.beltPromotionDate || null;
  if (profile.hasSignedWaiver !== undefined) row.has_signed_waiver = Boolean(profile.hasSignedWaiver);
  if (profile.onboarded !== undefined) row.onboarded = Boolean(profile.onboarded);
  if (profile.accountType !== undefined) row.account_type = profile.accountType || null;
  if (profile.guardianIds !== undefined) row.guardian_ids = profile.guardianIds || [];
  if (profile.managedAthleteIds !== undefined) row.managed_athlete_ids = profile.managedAthleteIds || [];
  if (profile.dependents !== undefined) row.dependents = profile.dependents || [];
  if (profile.permissions !== undefined) row.permissions = profile.permissions;
  if (profile.allowedMenus !== undefined) row.allowed_menus = profile.allowedMenus;
  if (profile.stripeCustomerId !== undefined) row.stripe_customer_id = profile.stripeCustomerId || null;
  if (profile.stripeSubscriptionId !== undefined) row.stripe_subscription_id = profile.stripeSubscriptionId || null;
  if (profile.membershipStripePriceId !== undefined) row.membership_stripe_price_id = profile.membershipStripePriceId || null;
  if (profile.purchasedMembershipRate !== undefined) row.purchased_membership_rate = profile.purchasedMembershipRate ?? null;
  if (profile.membershipBillingLabel !== undefined) row.membership_billing_label = profile.membershipBillingLabel || null;
  if (profile.trialStartDate !== undefined) row.trial_start_date = profile.trialStartDate || null;
  if (profile.trialEndDate !== undefined) row.trial_end_date = profile.trialEndDate || null;
  if (profile.linkStatus !== undefined) row.link_status = profile.linkStatus || 'verified';
  if (profile.linkReviewNotes !== undefined) row.link_review_notes = profile.linkReviewNotes || null;
  row.updated_at = new Date().toISOString();
  return row;
}

/**
 * Fetches all athlete profiles from the Supabase athletes table
 */
export async function fetchSupabaseAthletes(): Promise<UserProfile[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  try {
    const { data, error } = await client
      .from('athletes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.warn('[Supabase Athletes] Fetch warning:', error.message);
      return [];
    }
    return (data || []).map(mapDbRowToUserProfile);
  } catch (err) {
    console.error('[Supabase Athletes] Fetch error:', err);
    return [];
  }
}

/**
 * Subscribes to live real-time changes on the Supabase athletes table
 */
export function subscribeSupabaseAthletes(
  onChange: (athletes: UserProfile[]) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  // Initial fetch
  fetchSupabaseAthletes().then((athletes) => {
    if (athletes.length > 0) onChange(athletes);
  });

  const channel = client
    .channel('public:athletes:changes')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'athletes' },
      async () => {
        const fresh = await fetchSupabaseAthletes();
        onChange(fresh);
      }
    )
    .subscribe();

  return () => {
    client.removeChannel(channel).catch(() => {});
  };
}

/**
 * Resolves or creates an athlete profile upon Supabase Google sign-in
 */
export async function ensureSupabaseAthleteProfileOnLogin(
  supabaseUser: SupabaseUser
): Promise<UserProfile> {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error('Supabase is not configured.');
  }

  const userId = supabaseUser.id;
  const rawEmail = (supabaseUser.email || '').trim();
  const cleanEmail = rawEmail.toLowerCase();
  const isPrimaryAdmin = cleanEmail === 'wtxcombatives@gmail.com';
  const isCoach = cleanEmail === 'wtxcbjj@gmail.com';
  const rawName =
    supabaseUser.user_metadata?.full_name ||
    supabaseUser.user_metadata?.name ||
    supabaseUser.user_metadata?.display_name ||
    cleanEmail.split('@')[0] ||
    'WTX Athlete';
  const displayName = String(rawName).trim().slice(0, 120);
  const photoURL = String(
    supabaseUser.user_metadata?.avatar_url || supabaseUser.user_metadata?.picture || ''
  ).slice(0, 500);

  // 0. Server-verified RPC onboarding/resolution (enforces RLS & prevents duplicate rows)
  try {
    const { data: rpcData, error: rpcErr } = await client.rpc('resolve_my_athlete_profile');
    if (!rpcErr && Array.isArray(rpcData) && rpcData[0]) {
      console.log('[Supabase Onboarding] Resolved athlete via RPC:', rpcData[0].id);
      return mapDbRowToUserProfile(rpcData[0]);
    }
    if (rpcErr) {
      console.warn('[Supabase Onboarding] RPC fallback notice:', rpcErr.message);
    }
  } catch (err) {
    console.warn('[Supabase Onboarding] RPC call notice:', err);
  }

  // 1. Check if an athlete row is already linked to this Supabase Auth UID
  try {
    const { data: byAuthId } = await client
      .from('athletes')
      .select('*')
      .eq('auth_user_id', userId)
      .maybeSingle();

    if (byAuthId) {
      console.log('[Supabase Onboarding] Found linked profile for user:', byAuthId.id);
      return mapDbRowToUserProfile(byAuthId);
    }
  } catch (err) {
    console.warn('[Supabase Onboarding] Query by auth_user_id notice:', err);
  }

  // 2. Check if an imported athlete already exists with this email
  if (cleanEmail) {
    try {
      const { data: byEmail } = await client
        .from('athletes')
        .select('*')
        .ilike('email', cleanEmail)
        .maybeSingle();

      if (byEmail) {
        console.log('[Supabase Onboarding] Found existing imported athlete by email:', byEmail.id);
        if (isPrimaryAdmin) {
          const { data: updated } = await client
            .from('athletes')
            .update({
              auth_user_id: userId,
              role: 'admin',
              status: 'active',
              membership_type: 'Administrator',
              onboarded: true,
              link_status: 'verified',
              updated_at: new Date().toISOString(),
            })
            .eq('id', byEmail.id)
            .select()
            .single();
          return mapDbRowToUserProfile(updated || byEmail);
        }

        // Imported member first sign-in: link for admin review without creating duplicate or auto-approving
        const { data: linkedForReview } = await client
          .from('athletes')
          .update({
            auth_user_id: userId,
            link_status: 'pending_review',
            link_review_notes: `First Supabase sign-in on ${new Date().toLocaleDateString()}. Awaiting admin link verification.`,
            updated_at: new Date().toISOString(),
          })
          .eq('id', byEmail.id)
          .select()
          .single();

        return mapDbRowToUserProfile(linkedForReview || byEmail);
      }
    } catch (err) {
      console.warn('[Supabase Onboarding] Query by email notice:', err);
    }
  }

  // 3. Genuinely new user -> Create ONE Trial profile with Pending Approval
  const newRow = {
    id: `athlete-${userId.slice(0, 8)}-${Date.now().toString(36)}`,
    auth_user_id: userId,
    email: cleanEmail,
    name: displayName,
    role: isPrimaryAdmin ? 'admin' : isCoach ? 'coach' : 'member',
    status: isPrimaryAdmin ? 'active' : 'pending_approval',
    membership_type: isPrimaryAdmin ? 'Administrator' : isCoach ? 'Coach' : 'Trial Member',
    belt: isPrimaryAdmin || isCoach ? 'Black' : 'White',
    stripes: isPrimaryAdmin ? 4 : isCoach ? 2 : 0,
    academy: 'WTX Combatives HQ',
    attendance_count: 0,
    joined_date: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
    avatar_url: photoURL || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=150',
    has_signed_waiver: isPrimaryAdmin,
    onboarded: isPrimaryAdmin,
    account_type: 'trial',
    trial_start_date: new Date().toISOString(),
    trial_end_date: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    link_status: 'verified',
    permissions: isPrimaryAdmin
      ? { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true }
      : { videoLibrary: false, aiCoach: false, scheduleBooking: true, trainingJournal: false, digitalWaivers: true },
    allowed_menus: [
      'dashboard', 'schedule', 'techniques', 'news', 'belts',
      'waivers', 'family', 'messages', 'gear', 'profile', 'membership-store'
    ],
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  try {
    const { data: created, error: insertErr } = await client
      .from('athletes')
      .insert(newRow)
      .select()
      .single();

    if (insertErr) {
      console.warn('[Supabase Onboarding] Insert notice:', insertErr.message);
      const { data: fallbackExisting } = await client
        .from('athletes')
        .select('*')
        .eq('auth_user_id', userId)
        .maybeSingle();
      if (fallbackExisting) return mapDbRowToUserProfile(fallbackExisting);
    }
    return mapDbRowToUserProfile(created || newRow);
  } catch (err) {
    console.error('[Supabase Onboarding] Create failed:', err);
    return mapDbRowToUserProfile(newRow);
  }
}

/**
 * Updates an athlete profile in Supabase
 */
export async function updateSupabaseAthlete(
  id: string,
  patch: Partial<UserProfile> & { displayName?: string; photoURL?: string }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');

  const normalizedPatch: Partial<UserProfile> = {
    ...patch,
    ...(patch.displayName ? { name: patch.displayName } : {}),
    ...(patch.photoURL ? { avatarUrl: patch.photoURL } : {}),
  };
  if (normalizedPatch.status === 'active') {
    normalizedPatch.onboarded = true;
    if (!normalizedPatch.linkStatus) {
      normalizedPatch.linkStatus = 'verified';
    }
  }

  const dbRow = userProfileToDbRow(normalizedPatch);
  delete dbRow.id; // Do not overwrite ID

  const { error } = await client
    .from('athletes')
    .update(dbRow)
    .eq('id', id);

  if (error) {
    console.error('[Supabase Update] Error updating athlete:', error);
    throw new Error(error.message);
  }
}

/**
 * Approves a pending trial or pending-review athlete in Supabase
 */
export async function approveSupabaseAthlete(
  id: string,
  options?: {
    role?: UserProfile['role'];
    membershipType?: string;
  }
): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');

  const updatePayload: Record<string, any> = {
    status: 'active',
    onboarded: true,
    link_status: 'verified',
    link_review_notes: null,
    permissions: {
      videoLibrary: true,
      aiCoach: true,
      scheduleBooking: true,
      trainingJournal: true,
      digitalWaivers: true,
    },
    updated_at: new Date().toISOString(),
  };
  if (options?.role) updatePayload.role = options.role;
  if (options?.membershipType) updatePayload.membership_type = options.membershipType;

  const { error } = await client
    .from('athletes')
    .update(updatePayload)
    .eq('id', id);

  if (error) {
    console.error('[Supabase Approval] Error approving athlete:', error);
    throw new Error(error.message);
  }
}

/**
 * Deletes an athlete profile in Supabase
 */
export async function deleteSupabaseAthlete(id: string): Promise<void> {
  const client = getSupabaseClient();
  if (!client) throw new Error('Supabase is not configured.');

  const { error } = await client
    .from('athletes')
    .delete()
    .eq('id', id);

  if (error) {
    console.error('[Supabase Delete] Error deleting athlete:', error);
    throw new Error(error.message);
  }
}

/**
 * Imports existing Firestore roster profiles into the Supabase athletes table
 */
export async function syncFirestoreRosterToSupabase(
  firestoreProfiles: UserProfile[]
): Promise<{ inserted: number; updated: number; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { inserted: 0, updated: 0, error: 'Supabase is not configured.' };

  let inserted = 0;
  let updated = 0;

  for (const prof of firestoreProfiles) {
    const row = userProfileToDbRow(prof);
    try {
      const { data: existing } = await client
        .from('athletes')
        .select('id')
        .eq('id', prof.id)
        .maybeSingle();

      if (existing) {
        await client.from('athletes').update(row).eq('id', prof.id);
        updated++;
      } else {
        await client.from('athletes').insert(row);
        inserted++;
      }
    } catch (err: any) {
      console.warn(`[Roster Sync] Warning syncing ${prof.name}:`, err);
    }
  }

  return { inserted, updated };
}

/**
 * Pulls and syncs Stripe customers into Supabase athletes table
 */
export async function pullAndSyncStripeCustomersToSupabase(
  existingAthletes: UserProfile[],
  idToken?: string
): Promise<{
  success: boolean;
  stripeConfigured?: boolean;
  stripeMode?: string;
  total: number;
  totalCustomers: number;
  updated: number;
  updatedCount: number;
  created: number;
  createdCount: number;
  skippedStaffCount: number;
  ectorFound: boolean;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      success: false,
      stripeConfigured: false,
      total: 0,
      totalCustomers: 0,
      updated: 0,
      updatedCount: 0,
      created: 0,
      createdCount: 0,
      skippedStaffCount: 0,
      ectorFound: false,
      error: 'Supabase is not configured',
    };
  }

  try {
    let bearer = idToken;
    if (!bearer) {
      const { data: sessionData } = await client.auth.getSession();
      bearer = sessionData?.session?.access_token;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (bearer) headers.Authorization = `Bearer ${bearer}`;

    const res = await fetch('/api/stripe?action=import-customers', {
      method: 'POST',
      headers,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success) {
      return {
        success: false,
        stripeConfigured: data?.stripeConfigured,
        stripeMode: data?.stripeMode,
        total: 0,
        totalCustomers: 0,
        updated: 0,
        updatedCount: 0,
        created: 0,
        createdCount: 0,
        skippedStaffCount: 0,
        ectorFound: false,
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    // Fetch fresh Supabase roster so we never rely on stale React state or create duplicates
    const freshAthletes = await fetchSupabaseAthletes();
    const roster = freshAthletes.length > 0 ? freshAthletes : existingAthletes;

    const members: any[] = Array.isArray(data?.members) ? data.members : [];
    let updated = 0;
    let created = 0;
    let skippedStaffCount = 0;

    for (const m of members) {
      const cleanEmail = String(m.email || '').toLowerCase().trim();
      const stripeCid = String(m.stripeCustomerId || '').trim();
      const lowerName = String(m.displayName || m.name || '').trim().toLowerCase();

      // Match existing by Stripe Customer ID first, then email (case-insensitive)
      const matched = roster.find(
        (a) =>
          (stripeCid && a.stripeCustomerId === stripeCid) ||
          (cleanEmail && !cleanEmail.endsWith('@stripe-import.local') && a.email.toLowerCase() === cleanEmail)
      );

      if (matched) {
        const isStaffOrGuardian =
          matched.role === 'admin' ||
          matched.role === 'coach' ||
          matched.role === 'guardian' ||
          matched.email.toLowerCase() === 'wtxcombatives@gmail.com' ||
          matched.email.toLowerCase() === 'wtxcbjj@gmail.com';

        if (isStaffOrGuardian) {
          // Only attach Stripe Customer ID if missing; preserve staff/guardian role & tier
          if (stripeCid && !matched.stripeCustomerId) {
            await client
              .from('athletes')
              .update({
                stripe_customer_id: stripeCid,
                updated_at: new Date().toISOString(),
              })
              .eq('id', matched.id);
          }
          skippedStaffCount++;
          continue;
        }

        // Preserve existing profile ID, existing Stripe Customer ID (if already set), and existing active paid tier
        const preserveExistingTier =
          matched.membershipType &&
          matched.membershipType !== 'Trial Member' &&
          m.membershipType === 'Trial Member';

        const updatePayload: Record<string, any> = {
          stripe_customer_id: matched.stripeCustomerId || stripeCid || null,
          membership_billing_label: m.membershipBillingLabel || matched.membershipBillingLabel || null,
          purchased_membership_rate:
            m.purchasedMembershipRate ?? matched.purchasedMembershipRate ?? null,
          membership_stripe_price_id:
            m.membershipStripePriceId || matched.membershipStripePriceId || null,
          updated_at: new Date().toISOString(),
        };
        if (!preserveExistingTier && m.membershipType) {
          updatePayload.membership_type = m.membershipType;
        }

        await client.from('athletes').update(updatePayload).eq('id', matched.id);
        updated++;
      } else {
        const newId = m.docId || `stripe-${stripeCid || Date.now()}`;
        const isEctor =
          Boolean(m.isEctorMartinez) ||
          (lowerName.includes('ector') && lowerName.includes('martinez')) ||
          cleanEmail === 'ector.m06@gmail.com';
        await client.from('athletes').insert({
          id: newId,
          name: m.displayName || m.name || cleanEmail.split('@')[0] || 'WTX Athlete',
          first_name: m.firstName || null,
          last_name: m.lastName || null,
          phone: m.phone || null,
          email: cleanEmail || `${newId}@stripe-import.local`,
          stripe_customer_id: stripeCid || null,
          membership_type: isEctor
            ? 'OG College Student'
            : m.membershipType || 'Trial Member',
          membership_billing_label: m.membershipBillingLabel || null,
          purchased_membership_rate: m.purchasedMembershipRate ?? null,
          membership_stripe_price_id: m.membershipStripePriceId || null,
          status: 'active',
          role: 'member',
          onboarded: true,
          link_status: 'verified',
          belt: 'White',
          stripes: 0,
          academy: 'WTX Combatives HQ',
          attendance_count: 0,
          joined_date:
            m.joinedDate ||
            new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
          avatar_url:
            'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=150',
          has_signed_waiver: false,
          permissions: m.permissions || {
            videoLibrary: false,
            aiCoach: false,
            scheduleBooking: true,
            trainingJournal: false,
            digitalWaivers: true,
          },
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
        created++;
      }
    }

    return {
      success: true,
      stripeConfigured: data?.stripeConfigured ?? true,
      stripeMode: data?.stripeMode || 'live',
      total: members.length,
      totalCustomers: members.length,
      updated,
      updatedCount: updated,
      created,
      createdCount: created,
      skippedStaffCount,
      ectorFound: Boolean(data?.ectorFound),
    };
  } catch (err: any) {
    return {
      success: false,
      total: 0,
      totalCustomers: 0,
      updated: 0,
      updatedCount: 0,
      created: 0,
      createdCount: 0,
      skippedStaffCount: 0,
      ectorFound: false,
      error: err?.message || String(err),
    };
  }
}

