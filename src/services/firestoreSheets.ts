import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Unsubscribe,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { signOutSupabase } from './supabaseClient';
import {
  clearCalendarAccessToken,
  DEFAULT_GOOGLE_CALENDAR_ID,
} from './googleCalendar';
import {
  AcademyContactConfig,
  Announcement,
  BeltRequirementItem,
  BroadcastEmailRecord,
  BroadcastRecipientOutcome,
  ClassSession,
  CurriculumProgram,
  FamilyAssignmentBreakdown,
  GearItem,
  KioskConfig,
  LoginScreenConfig,
  MemberPermissions,
  MembershipPricingOption,
  MembershipStoreCategory,
  MembershipTierConfig,
  MembershipType,
  MenuNavConfigItem,
  PortalConfig,
  PortalIntegrationsConfig,
  PortalMenuId,
  StripeTransaction,
  Technique,
  TrainingLog,
  UserProfile,
  UserRole,
  VideoCategoryItem,
  VideoEntry,
  VideoProgram,
  VideoTechniqueItem,
  WaiverBlock,
  WaiverDocument,
  WaiverSignatureRecord,
} from '../types';
import { sanitizeMembershipCategories } from '../utils/membershipCategories';
import {
  getEffectiveAllowedMenus,
  sanitizeAllowedMenus,
  syncPermissionsFromAllowedMenus,
} from '../utils/menuPermissions';
import {
  extractYouTubeId,
  sanitizeSafeVideoUrl,
  sanitizeVideoAccessGroups,
} from '../utils/videoAccess';
import {
  buildInitialVideoLibrarySeed,
  buildSeedVideosForTechniques,
} from '../data/videoSeed';
import { buildInitialCurriculumPrograms } from '../data/curriculumSeed';
import {
  INITIAL_ANNOUNCEMENTS,
  INITIAL_GEAR_ITEMS,
  INITIAL_MEMBERSHIP_CONFIGS,
  INITIAL_REQUIREMENTS,
  INITIAL_TECHNIQUES,
  INITIAL_WAIVERS,
} from '../data/mockData';
import { hashKioskCode } from '../utils/kioskCode';
import {
  canonicalizeFamilyTierName,
  computeFamilyPricingForUsers,
} from '../utils/familyPricing';

const DEFAULT_AVATAR =
  'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&q=80&w=150';

const BOOTSTRAPPED_ADMIN_EMAIL = 'wtxcombatives@gmail.com';

export function toSafeDocId(raw: string): string {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return cleaned || `doc-${Date.now()}`;
}

export async function signInWithGoogleAccount(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signInWithEmailPassword(
  email: string,
  password: string
): Promise<User> {
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
}

export async function registerWithEmailPassword(
  displayName: string,
  email: string,
  password: string
): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = displayName.trim().slice(0, 120);
  try {
    const result = await createUserWithEmailAndPassword(auth, cleanEmail, password);
    if (cleanName) {
      await updateProfile(result.user, { displayName: cleanName });
    }
    await sendEmailVerification(result.user);
    return result.user;
  } catch (err: any) {
    if (err?.code === 'auth/email-already-in-use') {
      try {
        const signInResult = await signInWithEmailAndPassword(auth, cleanEmail, password);
        if (cleanName && !signInResult.user.displayName) {
          await updateProfile(signInResult.user, { displayName: cleanName }).catch(() => {});
        }
        if (!signInResult.user.emailVerified) {
          await sendEmailVerification(signInResult.user).catch(() => {});
        }
        return signInResult.user;
      } catch (signInErr: any) {
        const customErr: any = new Error(
          'An account with this email already exists in Firebase Authentication. Try Email Sign In, Google Authentication, or Reset Password below.'
        );
        customErr.code = 'auth/existing-account-needs-signin-or-reset';
        customErr.originalCode = signInErr?.code || err?.code;
        throw customErr;
      }
    }
    throw err;
  }
}

export async function sendPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('No active session waiting for verification.');
  }
  await sendEmailVerification(auth.currentUser);
}

export async function reloadCurrentAuthUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  await auth.currentUser.getIdToken(true);
  return auth.currentUser;
}

export async function signOutAccount(): Promise<void> {
  clearCalendarAccessToken();
  await Promise.allSettled([
    signOutSupabase().catch(() => {}),
    signOut(auth).catch(() => {}),
  ]);
}

function normalizeBeltFromLegacy(rawBelt: unknown, rawBeltRank?: unknown): UserProfile['belt'] {
  const candidate = String(rawBelt || rawBeltRank || '').trim().toLowerCase();
  if (candidate.startsWith('grey') || candidate.startsWith('gray')) return 'Grey';
  if (candidate.startsWith('yellow')) return 'Yellow';
  if (candidate.startsWith('orange')) return 'Orange';
  if (candidate.startsWith('green')) return 'Green';
  if (candidate.startsWith('blue')) return 'Blue';
  if (candidate.startsWith('purple')) return 'Purple';
  if (candidate.startsWith('brown')) return 'Brown';
  if (candidate.startsWith('black')) return 'Black';
  return 'White';
}

function getCanonicalUserDocScore(docId: string, data: any, authUid?: string): number {
  let score = 0;
  const status = String(data?.status || '').trim().toLowerCase();
  const membership = String(data?.membershipType || data?.membershipTier || '').trim().toLowerCase();
  const role = String(data?.role || '').trim().toLowerCase();
  const isGuardianDependent =
    Array.isArray(data?.guardianIds) &&
    data.guardianIds.length > 0 &&
    role !== 'guardian' &&
    role !== 'admin' &&
    role !== 'coach';
  if (isGuardianDependent) score -= 250;
  if (status === 'active') score += 100;
  else if (status === 'pending_approval') score += 20;
  else if (status === 'suspended') score -= 50;
  if (membership && membership !== 'trial member' && membership !== 'trial member (pending approval)') {
    score += 40;
  }
  if (typeof data?.stripeCustomerId === 'string' && /^cus_[a-zA-Z0-9]+$/.test(data.stripeCustomerId.trim())) {
    score += 30;
  }
  if (role === 'admin' || role === 'coach' || role === 'guardian') score += 35;
  if (authUid && (data?.authUid === authUid || docId === authUid)) score += 15;
  if (data?.hasSignedWaiver) score += 5;
  if (Number(data?.attendanceCount || 0) > 0) score += 5;
  return score;
}

function pickCanonicalUserDoc(
  docs: Array<{ id: string; data: () => any }>,
  authUid?: string
): { id: string; data: Record<string, any> } | null {
  if (!docs || docs.length === 0) return null;
  let best = docs[0];
  let bestScore = getCanonicalUserDocScore(best.id, best.data() || {}, authUid);
  for (let i = 1; i < docs.length; i++) {
    const candidate = docs[i];
    const score = getCanonicalUserDocScore(candidate.id, candidate.data() || {}, authUid);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return { id: best.id, data: best.data() || {} };
}

async function fetchJsonSafe(
  url: string,
  options?: RequestInit & { timeoutMs?: number }
): Promise<{
  ok: boolean;
  status: number;
  data: any;
  rawText: string;
  errorMessage?: string;
}> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutMs = options?.timeoutMs ?? 15000;
  const timer =
    controller && timeoutMs > 0
      ? setTimeout(() => {
          controller.abort();
        }, timeoutMs)
      : null;

  try {
    const { timeoutMs: _ignored, ...fetchOpts } = options || {};
    const res = await fetch(url, {
      ...fetchOpts,
      ...(controller ? { signal: controller.signal } : {}),
    });
    const rawText = await res.text().catch(() => '');
    let data: any = {};
    let parsedJson = false;
    if (rawText) {
      try {
        data = JSON.parse(rawText);
        parsedJson = true;
      } catch {
        data = {};
      }
    }

    if (!res.ok) {
      const serverMsg =
        (typeof data?.error === 'string' && data.error.trim()) ||
        (typeof data?.message === 'string' && data.message.trim()) ||
        (rawText && !rawText.trim().startsWith('<')
          ? rawText.trim().slice(0, 180)
          : `HTTP ${res.status} (${res.statusText || 'Server error'})`);
      console.error(`[API Error] ${url} -> HTTP ${res.status}:`, serverMsg);
      return {
        ok: false,
        status: res.status,
        data,
        rawText,
        errorMessage: serverMsg,
      };
    }

    if (rawText && !parsedJson) {
      const snippet = rawText.trim().slice(0, 140).replace(/\s+/g, ' ');
      const msg = `Server returned non-JSON response from ${url} (HTTP ${res.status}): ${snippet}`;
      console.error(`[API Non-JSON Response] ${url}:`, msg);
      return {
        ok: false,
        status: res.status,
        data: {},
        rawText,
        errorMessage: msg,
      };
    }

    return { ok: true, status: res.status, data, rawText };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    const rawMsg = String(err?.message || '').trim();
    const errorMessage = isAbort
      ? `Request to ${url} timed out after ${Math.round(timeoutMs / 1000)}s.`
      : rawMsg && rawMsg.toLowerCase() !== 'failed to fetch'
      ? rawMsg
      : `Could not reach ${url} — check your network connection or Vercel API deployment.`;
    console.error(`[API Network Failure] ${url}:`, err);
    return {
      ok: false,
      status: 0,
      data: {},
      rawText: '',
      errorMessage,
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function mapDocToUserProfile(
  docId: string,
  data: any,
  privateData?: { email?: string; phone?: string } | null
): UserProfile {
  const perms = data.permissions || {};
  const rawStripeCid = typeof data.stripeCustomerId === 'string' ? data.stripeCustomerId.trim() : '';
  const validStripeCid = /^cus_[a-zA-Z0-9]+$/.test(rawStripeCid) ? rawStripeCid : '';
  const topEmail = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const privateEmail = String(privateData?.email || '').trim().toLowerCase();
  const resolvedEmail =
    (topEmail && !topEmail.endsWith('@stripe-import.local') ? topEmail : '') ||
    (privateEmail && !privateEmail.endsWith('@stripe-import.local') ? privateEmail : '') ||
    privateEmail ||
    topEmail;
  const isPrimaryBootstrappedAdmin = resolvedEmail === BOOTSTRAPPED_ADMIN_EMAIL;
  const resolvedRole: UserRole = isPrimaryBootstrappedAdmin
    ? 'admin'
    : ((data.role === 'coach' || data.role === 'guardian' ? data.role : 'member') as UserRole);
  const rawMembershipType = String(data.membershipType || data.membershipTier || '').trim();
  const isNonAdminWithAdminTier =
    !isPrimaryBootstrappedAdmin && rawMembershipType.toLowerCase() === 'administrator';
  const isNoneTier = rawMembershipType.toLowerCase() === 'none';
  const resolvedMembershipType = (
    isPrimaryBootstrappedAdmin &&
    (!rawMembershipType || rawMembershipType === 'Trial Member')
      ? 'Administrator'
      : isNonAdminWithAdminTier
      ? resolvedRole === 'guardian'
        ? 'None'
        : 'Trial Member'
      : isNoneTier
      ? 'None'
      : rawMembershipType || (resolvedRole === 'guardian' ? 'None' : 'Trial Member')
  ) as MembershipType;
  return {
    id: docId,
    ...(typeof data.authUid === 'string' && data.authUid.trim()
      ? { authUid: data.authUid.trim() }
      : {}),
    name: String(data.displayName || (isPrimaryBootstrappedAdmin ? 'Jerimie Fry' : 'WTX Athlete')).slice(0, 120),
    email: resolvedEmail,
    phone: String(privateData?.phone || data.phone || ''),
    stripeCustomerId: validStripeCid,
    trialStartDate: data.trialStartDate ? String(data.trialStartDate) : undefined,
    trialEndDate: data.trialEndDate ? String(data.trialEndDate) : undefined,
    role: resolvedRole,
    membershipType: resolvedMembershipType,
    belt: normalizeBeltFromLegacy(data.belt, data.beltRank),
    stripes: Number(data.stripes ?? 0),
    academy: String(data.academy || 'WTX Combatives HQ'),
    attendanceCount: Number(data.attendanceCount ?? 0),
    joinedDate: String(data.joinedDate || 'Dec 2026'),
    avatarUrl: String(data.photoURL || DEFAULT_AVATAR),
    hasSignedWaiver: isPrimaryBootstrappedAdmin ? true : Boolean(data.hasSignedWaiver),
    status: isPrimaryBootstrappedAdmin
      ? 'active'
      : data.status === 'active' || data.status === 'suspended'
      ? data.status
      : 'pending_approval',
    permissions: isPrimaryBootstrappedAdmin
      ? {
          videoLibrary: true,
          aiCoach: true,
          scheduleBooking: true,
          trainingJournal: true,
          digitalWaivers: true,
        }
      : {
          videoLibrary: Boolean(perms.videoLibrary),
          aiCoach: Boolean(perms.aiCoach),
          scheduleBooking: perms.scheduleBooking === undefined ? true : Boolean(perms.scheduleBooking),
          trainingJournal: Boolean(perms.trainingJournal),
          digitalWaivers: perms.digitalWaivers === undefined ? true : Boolean(perms.digitalWaivers),
        },
    ...(Array.isArray(data.allowedMenus)
      ? { allowedMenus: sanitizeAllowedMenus(data.allowedMenus) ?? [] }
      : {}),
    ...(data.firstName ? { firstName: String(data.firstName) } : {}),
    ...(data.lastName ? { lastName: String(data.lastName) } : {}),
    ...(data.dateOfBirth ? { dateOfBirth: String(data.dateOfBirth) } : {}),
    ...(data.beltPromotionDate ? { beltPromotionDate: String(data.beltPromotionDate) } : {}),
    ...(Array.isArray(data.coachNotes) ? { coachNotes: data.coachNotes } : {}),
    ...(data.techniqueProgress && typeof data.techniqueProgress === 'object'
      ? { techniqueProgress: data.techniqueProgress }
      : {}),
    ...(data.streetNumber ? { streetNumber: String(data.streetNumber) } : {}),
    ...(data.streetName ? { streetName: String(data.streetName) } : {}),
    ...(data.city ? { city: String(data.city) } : {}),
    ...(data.state ? { state: String(data.state) } : {}),
    ...(data.zipCode ? { zipCode: String(data.zipCode) } : {}),
    ...(data.emergencyContact && typeof data.emergencyContact === 'object'
      ? { emergencyContact: data.emergencyContact }
      : {}),
    ...(isPrimaryBootstrappedAdmin
      ? { onboarded: true }
      : data.onboarded !== undefined
      ? { onboarded: Boolean(data.onboarded) }
      : {}),
    ...(data.accountType === 'trial' || data.accountType === 'guardian'
      ? { accountType: data.accountType }
      : {}),
    ...(Array.isArray(data.guardianIds)
      ? {
          guardianIds: data.guardianIds
            .map((id: unknown) => String(id || '').trim())
            .filter(Boolean)
            .slice(0, 25),
        }
      : {}),
    ...(Array.isArray(data.managedAthleteIds)
      ? {
          managedAthleteIds: data.managedAthleteIds
            .map((id: unknown) => String(id || '').trim())
            .filter(Boolean)
            .slice(0, 25),
        }
      : {}),
    ...(Array.isArray(data.dependents) ? { dependents: data.dependents } : {}),
    ...(data.customMembershipRate !== undefined
      ? { customMembershipRate: Number(data.customMembershipRate) }
      : {}),
    ...(data.purchasedMembershipRate !== undefined
      ? { purchasedMembershipRate: Number(data.purchasedMembershipRate) }
      : {}),
    ...(typeof data.membershipBillingLabel === 'string' && data.membershipBillingLabel.trim()
      ? { membershipBillingLabel: data.membershipBillingLabel }
      : {}),
    ...(typeof data.membershipBillingStartDate === 'string' && data.membershipBillingStartDate.trim()
      ? { membershipBillingStartDate: data.membershipBillingStartDate.trim() }
      : {}),
    ...(data.customAutoPay !== undefined ? { customAutoPay: Boolean(data.customAutoPay) } : {}),
    ...(typeof data.membershipStripePriceId === 'string' && data.membershipStripePriceId.trim()
      ? { membershipStripePriceId: data.membershipStripePriceId }
      : {}),
    ...(typeof data.stripeSubscriptionId === 'string' && data.stripeSubscriptionId.trim()
      ? { stripeSubscriptionId: data.stripeSubscriptionId.trim() }
      : {}),
    ...(typeof data.lastStripeSessionId === 'string' && data.lastStripeSessionId.trim()
      ? { lastStripeSessionId: data.lastStripeSessionId }
      : {}),
    ...(typeof data.kioskCodeHash === 'string' && /^[a-f0-9]{64}$/.test(data.kioskCodeHash)
      ? { kioskCodeHash: data.kioskCodeHash, hasKioskCode: true }
      : { hasKioskCode: false }),
    ...(typeof data.createdAt === 'string' && data.createdAt.trim()
      ? { createdAt: data.createdAt.trim() }
      : data.createdAt && typeof data.createdAt?.toDate === 'function'
      ? { createdAt: data.createdAt.toDate().toISOString() }
      : {}),
    ...(typeof data.familySpot === 'string' && data.familySpot.trim()
      ? { familySpot: data.familySpot.trim() }
      : {}),
    ...(data.familyAgeGroup === 'adult' || data.familyAgeGroup === 'youth'
      ? { familyAgeGroup: data.familyAgeGroup }
      : {}),
    ...(typeof data.familyPriceNotice === 'string' && data.familyPriceNotice.trim()
      ? { familyPriceNotice: data.familyPriceNotice.trim() }
      : {}),
    ...(typeof data.familyPreviousRate === 'number'
      ? { familyPreviousRate: Number(data.familyPreviousRate) }
      : {}),
    ...(typeof data.familyNextRate === 'number'
      ? { familyNextRate: Number(data.familyNextRate) }
      : {}),
    ...(typeof data.familyNoticeUpdatedAt === 'string' && data.familyNoticeUpdatedAt.trim()
      ? { familyNoticeUpdatedAt: data.familyNoticeUpdatedAt.trim() }
      : {}),
    ...(typeof data.accessExpiresAt === 'string' && data.accessExpiresAt.trim()
      ? { accessExpiresAt: data.accessExpiresAt.trim() }
      : {}),
    ...(data.customSaleAccess && typeof data.customSaleAccess === 'object'
      ? { customSaleAccess: data.customSaleAccess }
      : {}),
  };
}

export async function ensureUserProfileOnLogin(firebaseUser: User): Promise<UserProfile> {
  const uid = firebaseUser.uid;
  const rawEmail = (firebaseUser.email || '').trim();
  const email = rawEmail.toLowerCase();
  const rawDisplayName = (firebaseUser.displayName || '').trim();
  const displayName =
    (rawDisplayName || email.split('@')[0] || 'WTX Athlete').trim().slice(0, 120) || 'WTX Athlete';
  const photoURL = ((firebaseUser.photoURL || '').trim() || DEFAULT_AVATAR).slice(0, 500);
  const safeJoinedDate =
    new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).trim() ||
    'Dec 2026';

  const isBootstrappedAdmin =
    Boolean(firebaseUser.emailVerified) &&
    email === BOOTSTRAPPED_ADMIN_EMAIL;

  const loginWork = async (): Promise<UserProfile> => {
    const isoNow = new Date().toISOString();

    let matchedDocId: string | null = null;
    let matchedData: Record<string, any> | null = null;
    let resolvedStripeCidFromServer = '';

    // Step 1: EMAIL-FIRST LOOKUP (case-insensitive) before Stripe ID, UID, or creating any profile doc
    if (email) {
      const emailCandidates = Array.from(
        new Set([email, rawEmail].filter((val): val is string => Boolean(val)))
      );
      const emailDocs: Array<{ id: string; data: () => any }> = [];
      for (const candidateEmail of emailCandidates) {
        try {
          const emailSnap = await getDocs(
            query(collection(db, 'users'), where('email', '==', candidateEmail))
          );
          emailSnap.docs.forEach((d) => {
            if (!emailDocs.some((existingDoc) => existingDoc.id === d.id)) {
              emailDocs.push(d);
            }
          });
        } catch (err) {
          console.warn('[Sign-In] Email query notice:', err);
        }
      }
      if (emailDocs.length > 0) {
        const picked = pickCanonicalUserDoc(emailDocs, uid);
        if (picked) {
          matchedDocId = picked.id;
          matchedData = picked.data;
        }
      }
    }

    // Step 2: STRIPE CUSTOMER LOOKUP before checking raw UID or creating any doc
    if (!matchedDocId && email) {
      try {
        const stripeRes = await ensureStripeCustomerApi({
          email,
          name: displayName,
        });
        if (!stripeRes.stripeConfigured) {
          console.warn(
            '[Sign-In] Stripe customer lookup/creation skipped:',
            stripeRes.error || 'Stripe server key not configured — new signups cannot create a Stripe customer'
          );
        } else if (stripeRes.error) {
          console.error('[Sign-In] Stripe customer lookup/creation error:', stripeRes.error);
        } else {
          const allMatchedCids = Array.from(
            new Set(
              [
                ...(Array.isArray(stripeRes.matchedCustomerIds) ? stripeRes.matchedCustomerIds : []),
                stripeRes.stripeCustomerId || '',
              ].filter((cid): cid is string => isRealStripeCustomerId(cid))
            )
          );
          if (stripeRes.stripeCustomerId && isRealStripeCustomerId(stripeRes.stripeCustomerId)) {
            resolvedStripeCidFromServer = stripeRes.stripeCustomerId;
          } else if (allMatchedCids.length > 0) {
            resolvedStripeCidFromServer = allMatchedCids[0];
          }

          const stripeMatchedDocs: Array<{ id: string; data: () => any }> = [];
          for (const cid of allMatchedCids) {
            const candidateDocIds = [`stripe-${cid}`, cid];
            for (const cidDocId of candidateDocIds) {
              try {
                const cidSnap = await getDoc(doc(db, 'users', cidDocId));
                if (cidSnap.exists() && !stripeMatchedDocs.some((d) => d.id === cidSnap.id)) {
                  stripeMatchedDocs.push(cidSnap);
                }
              } catch {
                // Continue to next candidate
              }
            }

            try {
              const cidQuerySnap = await getDocs(
                query(
                  collection(db, 'users'),
                  where('stripeCustomerId', '==', cid),
                  limit(5)
                )
              );
              cidQuerySnap.docs.forEach((d) => {
                if (!stripeMatchedDocs.some((existingDoc) => existingDoc.id === d.id)) {
                  stripeMatchedDocs.push(d);
                }
              });
            } catch (cidErr) {
              console.warn('[Sign-In] Stripe customer ID query notice:', cidErr);
            }
          }

          if (stripeMatchedDocs.length > 0) {
            const picked = pickCanonicalUserDoc(stripeMatchedDocs, uid);
            if (picked) {
              matchedDocId = picked.id;
              matchedData = picked.data;
              if (
                isRealStripeCustomerId(picked.data?.stripeCustomerId)
              ) {
                resolvedStripeCidFromServer = String(picked.data.stripeCustomerId).trim();
              }
            }
          }
        }
      } catch (stripeErr) {
        console.error('[Sign-In] Stripe customer lookup failed (non-blocking):', stripeErr);
      }
    }

    // Step 3: Check authUid link if neither email nor Stripe ID matched
    if (!matchedDocId) {
      try {
        const authUidSnap = await getDocs(
          query(collection(db, 'users'), where('authUid', '==', uid))
        );
        if (!authUidSnap.empty) {
          const picked = pickCanonicalUserDoc(authUidSnap.docs, uid);
          if (picked) {
            matchedDocId = picked.id;
            matchedData = picked.data;
          }
        }
      } catch (err) {
        console.warn('[Sign-In] authUid query notice:', err);
      }
    }

    // Step 3b: Check direct users/{uid} document if still not matched
    let directUidDocExists = false;
    if (!matchedDocId) {
      try {
        const directSnap = await getDoc(doc(db, 'users', uid));
        if (directSnap.exists()) {
          directUidDocExists = true;
          matchedDocId = directSnap.id;
          matchedData = directSnap.data() || {};
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    }

    let isNewNonAdminAccount = false;

    if (!matchedDocId) {
      // Step 3: Neither email nor Stripe ID matched -> create ONE profile doc keyed by Auth UID
      matchedDocId = uid;
      const newProfilePayload = isBootstrappedAdmin
        ? {
            uid,
            authUid: uid,
            email,
            displayName,
            photoURL,
            stripeCustomerId: resolvedStripeCidFromServer,
            role: 'admin',
            membershipType: 'Administrator',
            membershipTier: 'Administrator',
            belt: 'Black',
            beltRank: 'Black Belt',
            stripes: 4,
            academy: 'WTX Combatives HQ',
            attendanceCount: 0,
            joinedDate: new Date().toLocaleDateString('en-US', { month: 'short', year: 'numeric' }),
            hasSignedWaiver: true,
            status: 'active',
            onboarded: true,
            permissions: {
              videoLibrary: true,
              aiCoach: true,
              scheduleBooking: true,
              trainingJournal: true,
              digitalWaivers: true,
            },
            createdAt: isoNow,
            updatedAt: isoNow,
          }
        : {
            uid,
            authUid: uid,
            email,
            displayName,
            photoURL,
            stripeCustomerId: resolvedStripeCidFromServer,
            trialStartDate: isoNow,
            trialEndDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            role: 'member',
            membershipType: 'Trial Member',
            membershipTier: 'Trial Member (Pending Approval)',
            belt: 'White',
            beltRank: 'White Belt',
            stripes: 0,
            academy: 'WTX Combatives HQ',
            attendanceCount: 0,
            joinedDate: safeJoinedDate,
            hasSignedWaiver: false,
            status: 'pending_approval',
            onboarded: false,
            permissions: {
              videoLibrary: false,
              aiCoach: false,
              scheduleBooking: true,
              trainingJournal: false,
              digitalWaivers: true,
            },
            createdAt: isoNow,
            updatedAt: isoNow,
          };

      if (!isBootstrappedAdmin) {
        isNewNonAdminAccount = true;
      }

      try {
        if (directUidDocExists) {
          await setDoc(doc(db, 'users', uid), newProfilePayload, { merge: true });
        } else {
          await setDoc(doc(db, 'users', uid), newProfilePayload);
        }
      } catch (err) {
        console.error(`[Sign-In] Failed creating profile users/${uid}:`, err, {
          directUidDocExists,
          role: newProfilePayload.role,
          status: newProfilePayload.status,
          membershipType: newProfilePayload.membershipType,
          displayNameLen: String(newProfilePayload.displayName || '').length,
          joinedDate: newProfilePayload.joinedDate,
          hasStripeCid: Boolean(newProfilePayload.stripeCustomerId),
          keys: Object.keys(newProfilePayload),
        });
        handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
      }

      if (isBootstrappedAdmin) {
        try {
          await setDoc(doc(db, 'admins', uid), { uid, updatedAt: isoNow }, { merge: true });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `admins/${uid}`);
        }
      }
    } else {
      // Matched an EXISTING doc -> link authUid + lowercased email onto THAT doc; do NOT create a new doc
      const existingData = matchedData || {};
      const userRef = doc(db, 'users', matchedDocId);
      const isAlreadyHealthyBootstrappedAdmin =
        isBootstrappedAdmin &&
        existingData.role === 'admin' &&
        existingData.status === 'active' &&
        existingData.membershipType === 'Administrator' &&
        existingData.hasSignedWaiver === true &&
        String(existingData.email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL &&
        existingData.authUid === uid;

      if (isAlreadyHealthyBootstrappedAdmin) {
        await setDoc(
          doc(db, 'admins', uid),
          { uid, updatedAt: isoNow },
          { merge: true }
        ).catch(() => {});
      } else {
        const linkAndRepairPatch: Record<string, any> = {};

        if (existingData.authUid !== uid) {
          linkAndRepairPatch.authUid = uid;
        }
        if (email && String(existingData.email || '').trim().toLowerCase() !== email) {
          linkAndRepairPatch.email = email;
        } else if (email && existingData.email !== email) {
          linkAndRepairPatch.email = email;
        }
        if (
          resolvedStripeCidFromServer &&
          !isRealStripeCustomerId(existingData.stripeCustomerId)
        ) {
          linkAndRepairPatch.stripeCustomerId = resolvedStripeCidFromServer;
        }
        if (existingData.onboarded !== true) {
          linkAndRepairPatch.onboarded = true;
        }

        if (isBootstrappedAdmin) {
          if (existingData.role !== 'admin') {
            linkAndRepairPatch.role = 'admin';
          }
          if (existingData.status !== 'active') {
            linkAndRepairPatch.status = 'active';
          }
          if (
            !existingData.membershipType ||
            existingData.membershipType === 'Trial Member' ||
            existingData.role !== 'admin'
          ) {
            linkAndRepairPatch.membershipType = 'Administrator';
          }
          if (existingData.hasSignedWaiver !== true) {
            linkAndRepairPatch.hasSignedWaiver = true;
          }
          const perms = existingData.permissions || {};
          if (
            !perms.videoLibrary ||
            !perms.aiCoach ||
            !perms.scheduleBooking ||
            !perms.trainingJournal ||
            !perms.digitalWaivers
          ) {
            linkAndRepairPatch.permissions = {
              videoLibrary: true,
              aiCoach: true,
              scheduleBooking: true,
              trainingJournal: true,
              digitalWaivers: true,
            };
          }

          await setDoc(
            doc(db, 'admins', uid),
            { uid, updatedAt: isoNow },
            { merge: true }
          ).catch(() => {});
        }

        if (Object.keys(linkAndRepairPatch).length > 0) {
          linkAndRepairPatch.updatedAt = isoNow;
          try {
            await updateDoc(userRef, linkAndRepairPatch);
          } catch (err) {
            console.error(`[Sign-In] Failed to link fields onto users/${matchedDocId}:`, err);
            handleFirestoreError(err, OperationType.UPDATE, `users/${matchedDocId}`);
          }
        }
      }

      // If this user is a guardian whose legacy doc ID differs from Auth UID, ensure managed dependents include auth.uid
      if (Array.isArray(existingData.managedAthleteIds) && matchedDocId !== uid) {
        for (const depId of existingData.managedAthleteIds.slice(0, 25)) {
          if (typeof depId === 'string' && depId.trim()) {
            await updateDoc(doc(db, 'users', depId.trim()), {
              guardianIds: arrayUnion(uid),
              updatedAt: isoNow,
            }).catch(() => {});
          }
        }
      }
    }

    const userRef = doc(db, 'users', matchedDocId);
    const privateRef = doc(db, 'users', matchedDocId, 'private', 'info');

    let privateSnap = null;
    try {
      privateSnap = await getDoc(privateRef);
    } catch {
      privateSnap = null;
    }

    if (!privateSnap || !privateSnap.exists()) {
      await setDoc(
        privateRef,
        {
          uid: matchedDocId,
          email: email || 'member@wtxcbjj.com',
          phone: (firebaseUser.phoneNumber || '').slice(0, 40),
          updatedAt: isoNow,
        },
        { merge: true }
      ).catch((err) => {
        console.warn(`[Sign-In] private/info create notice for ${matchedDocId}:`, err);
      });
    } else if (
      email &&
      String(privateSnap.data()?.email || '').trim().toLowerCase() !== email
    ) {
      await updateDoc(privateRef, {
        email,
        updatedAt: isoNow,
      }).catch(() => {});
    }

    const finalUserSnap = await getDoc(userRef).catch(() => null);
    const finalPrivateSnap = await getDoc(privateRef).catch(() => null);
    const finalUserData = finalUserSnap?.exists() ? finalUserSnap.data() : matchedData || {};
    const effectivePrivateData = isBootstrappedAdmin
      ? { ...(finalPrivateSnap?.data() || {}), email: BOOTSTRAPPED_ADMIN_EMAIL }
      : (finalPrivateSnap?.data() as any) || { email };

    const profile = mapDocToUserProfile(matchedDocId, finalUserData, effectivePrivateData);
    if (email && (!profile.email || profile.email.endsWith('@stripe-import.local'))) {
      profile.email = email;
    }
    if (!isNewNonAdminAccount && profile.onboarded !== true) {
      profile.onboarded = true;
    }
    if (isBootstrappedAdmin) {
      profile.role = 'admin';
      profile.status = 'active';
      profile.onboarded = true;
      profile.hasSignedWaiver = true;
      profile.permissions = {
        videoLibrary: true,
        aiCoach: true,
        scheduleBooking: true,
        trainingJournal: true,
        digitalWaivers: true,
      };
    }

    // Background Stripe customer creation / sync for existing profiles without a Stripe Customer ID
    if (!isRealStripeCustomerId(profile.stripeCustomerId) && profile.email) {
      ensureStripeCustomerApi({
        email: profile.email,
        name: profile.name,
        phone: profile.phone,
        streetNumber: profile.streetNumber,
        streetName: profile.streetName,
        city: profile.city,
        state: profile.state,
        zipCode: profile.zipCode,
      })
        .then(async (res) => {
          if (!res.stripeConfigured) {
            console.warn(
              '[Sign-In] Stripe customer sync skipped:',
              res.error || 'Stripe server key not configured — new signups cannot create a Stripe customer'
            );
            return;
          }
          if (res.error) {
            console.error('[Sign-In] Stripe customer sync did not complete:', res.error);
            return;
          }
          if (res.stripeCustomerId && isRealStripeCustomerId(res.stripeCustomerId)) {
            await updateDoc(userRef, {
              stripeCustomerId: res.stripeCustomerId,
              updatedAt: new Date().toISOString(),
            }).catch(() => {});
          }
        })
        .catch((err) => {
          console.error('[Sign-In] Stripe customer background sync error:', err);
        });
    }

    return profile;
  };

  const timeoutPromise = new Promise<UserProfile>((_, reject) => {
    setTimeout(() => {
      reject(new Error('Timed out loading your member profile. Please refresh and try again.'));
    }, 18000);
  });

  return Promise.race([loginWork(), timeoutPromise]);
}

let hasVerifiedAcademySeedThisSession = false;

export async function seedInitialAcademySheetsIfEmpty(): Promise<void> {
  if (hasVerifiedAcademySeedThisSession) return;
  hasVerifiedAcademySeedThisSession = true;

  const checkEmpty = async (colName: string) => {
    try {
      const snap = await getDocs(query(collection(db, colName), limit(1)));
      return snap.empty;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colName);
    }
  };

  try {
    const reqSentinel = await getDoc(doc(db, 'curriculumRequirements', 'req-w1-1'));
    if (!reqSentinel.exists()) {
      const batch = writeBatch(db);
      for (const item of INITIAL_REQUIREMENTS) {
        const id = toSafeDocId(item.id);
        batch.set(
          doc(db, 'curriculumRequirements', id),
          {
            id,
            belt: item.belt,
            requirement: item.requirement.slice(0, 500),
            category: item.category,
            completed: Boolean(item.completed),
            ...(item.stripe !== undefined ? { stripe: String(item.stripe) } : {}),
            ...(item.targetClasses !== undefined
              ? { targetClasses: Math.max(0, Math.round(Number(item.targetClasses))) }
              : {}),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'curriculumRequirements');
  }

  // Note: classes and announcements are intentionally not auto-seeded when empty so admins manage them manually.

  if (await checkEmpty('waivers')) {
    const batch = writeBatch(db);
    for (const w of INITIAL_WAIVERS) {
      const id = toSafeDocId(w.id);
      batch.set(doc(db, 'waivers', id), serializeWaiverDoc(w, true));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'waivers');
    }
  } else {
    try {
      const w1Ref = doc(db, 'waivers', 'waiver-1');
      const w1Snap = await getDoc(w1Ref);
      if (w1Snap.exists() && !Array.isArray(w1Snap.data()?.blocks)) {
        const defaultW1 = INITIAL_WAIVERS[0];
        if (defaultW1) {
          await setDoc(w1Ref, serializeWaiverDoc(defaultW1, true));
        }
      }
    } catch {
      // Non-fatal check
    }
  }

  const wasMembershipsEmpty = await checkEmpty('membershipConfigs');
  if (wasMembershipsEmpty) {
    const batch = writeBatch(db);
    for (const cfg of INITIAL_MEMBERSHIP_CONFIGS) {
      const id = toSafeDocId(cfg.type);
      batch.set(doc(db, 'membershipConfigs', id), {
        id,
        type: cfg.type.slice(0, 80),
        ...(cfg.description ? { description: cfg.description.slice(0, 500) } : {}),
        monthlyTuition: cfg.monthlyTuition,
        color: cfg.color.slice(0, 20),
        defaultPermissions: cfg.defaultPermissions,
        ...(Array.isArray(cfg.allowedMenus) ? { allowedMenus: cfg.allowedMenus } : {}),
        ...(cfg.isAvailableInStore !== undefined ? { isAvailableInStore: cfg.isAvailableInStore } : {}),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'membershipConfigs');
    }
  } else {
    try {
      const noneSnap = await getDoc(doc(db, 'membershipConfigs', 'none'));
      if (!noneSnap.exists()) {
        const noneCfg = INITIAL_MEMBERSHIP_CONFIGS.find((c) => c.type === 'None');
        if (noneCfg) {
          await setDoc(doc(db, 'membershipConfigs', 'none'), {
            id: 'none',
            type: 'None',
            description: (noneCfg.description || '').slice(0, 500),
            monthlyTuition: 0,
            color: noneCfg.color.slice(0, 20),
            defaultPermissions: noneCfg.defaultPermissions,
            allowedMenus: ['profile', 'schedule', 'news', 'family'],
            isAvailableInStore: false,
            updatedAt: serverTimestamp(),
          });
        }
      }
    } catch {
      // Non-fatal check
    }
  }

  if (wasMembershipsEmpty && (await checkEmpty('gearItems'))) {
    const batch = writeBatch(db);
    for (const g of INITIAL_GEAR_ITEMS) {
      const id = toSafeDocId(g.id);
      batch.set(doc(db, 'gearItems', id), {
        id,
        name: g.name.slice(0, 160),
        category: g.category,
        description: (g.description || '').slice(0, 500),
        price: g.price,
        stock: g.stock,
        colors: Array.isArray(g.colors) ? g.colors.slice(0, 20) : [],
        sizes: Array.isArray(g.sizes) ? g.sizes.slice(0, 20) : [],
        stripePriceId: g.stripePriceId.slice(0, 120),
        isActive: g.isActive !== false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'gearItems');
    }
  }

  if (await checkEmpty('techniques')) {
    const chunkSize = 350;
    for (let i = 0; i < INITIAL_TECHNIQUES.length; i += chunkSize) {
      const slice = INITIAL_TECHNIQUES.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const tech of slice) {
        const id = toSafeDocId(tech.id);
        batch.set(doc(db, 'techniques', id), {
          id,
          title: tech.title.slice(0, 200),
          category: tech.category,
          beltLevel: tech.beltLevel,
          curriculumLevel: tech.curriculumLevel,
          description: tech.description.slice(0, 1500),
          keyDetails: tech.keyDetails.slice(0, 10),
          videoDuration: tech.videoDuration.slice(0, 20),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'techniques');
      }
    }
  }

  if (await checkEmpty('videoPrograms')) {
    const seed = buildInitialVideoLibrarySeed();
    const progBatch = writeBatch(db);
    for (const prog of seed.programs) {
      progBatch.set(doc(db, 'videoPrograms', prog.id), {
        id: prog.id,
        name: prog.name.slice(0, 120),
        ...(prog.description ? { description: prog.description.slice(0, 500) } : {}),
        order: prog.order,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    try {
      await progBatch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'videoPrograms');
    }

    const chunkSize = 350;
    for (let i = 0; i < seed.categories.length; i += chunkSize) {
      const catBatch = writeBatch(db);
      for (const cat of seed.categories.slice(i, i + chunkSize)) {
        catBatch.set(doc(db, 'videoCategories', cat.id), {
          id: cat.id,
          programId: cat.programId,
          name: cat.name.slice(0, 120),
          order: cat.order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await catBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'videoCategories');
      }
    }

    for (let i = 0; i < seed.techniques.length; i += chunkSize) {
      const techBatch = writeBatch(db);
      for (const t of seed.techniques.slice(i, i + chunkSize)) {
        techBatch.set(doc(db, 'videoTechniques', t.id), {
          id: t.id,
          programId: t.programId,
          categoryId: t.categoryId,
          name: t.name.slice(0, 160),
          order: t.order,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await techBatch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'videoTechniques');
      }
    }
  }

  // Quota-efficient sentinel check for Fundamental Combatives Lessons 1–36 curriculum & videos
  try {
    const fundCurrSnap = await getDoc(doc(db, 'curriculumPrograms', 'curriculum-fundamentals'));
    const existingFundLessonsCount = Array.isArray(fundCurrSnap.data()?.categories)
      ? fundCurrSnap.data()!.categories.reduce(
          (sum: number, c: any) => sum + (Array.isArray(c?.lessons) ? c.lessons.length : 0),
          0
        )
      : 0;

    if (!fundCurrSnap.exists() || existingFundLessonsCount < 36) {
      const defaults = buildInitialCurriculumPrograms();
      const emptyCurriculum = await checkEmpty('curriculumPrograms');
      if (emptyCurriculum) {
        for (const prog of defaults) {
          await saveCurriculumProgramInDb(prog);
        }
      } else if (defaults[0]) {
        await saveCurriculumProgramInDb(defaults[0]);
      }
    }
  } catch (err) {
    console.warn('Curriculum seed check notice:', err);
  }

  // Quota-efficient sentinel check for Fundamental Combatives, Master Class 1 & Master Class 2 videos
  try {
    const [fundSentinelSnap, mc1SentinelSnap, mc2SentinelSnap] = await Promise.all([
      getDoc(doc(db, 'videoItems', 'vid-fund-l36-2')),
      getDoc(doc(db, 'videoItems', 'vid-mc1-l60-3')),
      getDoc(doc(db, 'videoItems', 'vid-mc2-l57-3')),
    ]);
    const fundSentinelTitle = String(fundSentinelSnap.data()?.title || '').trim();
    const fundSentinelUrl = String(fundSentinelSnap.data()?.videoUrl || '').trim();
    const mc1SentinelTitle = String(mc1SentinelSnap.data()?.title || '').trim();
    const mc1SentinelUrl = String(mc1SentinelSnap.data()?.videoUrl || '').trim();
    const mc2SentinelTitle = String(mc2SentinelSnap.data()?.title || '').trim();
    const mc2SentinelUrl = String(mc2SentinelSnap.data()?.videoUrl || '').trim();

    const needsVideoLibrarySync =
      !fundSentinelSnap.exists() ||
      fundSentinelTitle !== 'DMBrazilianJiuJitsu — multi-lesson class' ||
      fundSentinelUrl !== 'https://www.youtube.com/watch?v=sU4GtV53Ots' ||
      !mc1SentinelSnap.exists() ||
      mc1SentinelTitle !== 'Nakama BJJ — Double Leg Defence — The Sprawl | BJJ Fundamentals Course S2E1' ||
      mc1SentinelUrl !== 'https://www.youtube.com/watch?v=Q7Sjr9yhfqg' ||
      !mc2SentinelSnap.exists() ||
      mc2SentinelTitle !== 'Merge Grappling – 10 Single Leg Takedown Finishes' ||
      mc2SentinelUrl !== 'https://www.youtube.com/watch?v=4am6E_Hm-Ew';

    if (needsVideoLibrarySync) {
      const targetProgramIds = new Set([
        'prog-fundamental-combatives',
        'prog-master-class-1',
        'prog-master-class-2',
      ]);
      const seed = buildInitialVideoLibrarySeed();
      const [progSnap, catSnap, techSnap, vidItemsSnap] = await Promise.all([
        getDocs(collection(db, 'videoPrograms')),
        getDocs(collection(db, 'videoCategories')),
        getDocs(collection(db, 'videoTechniques')),
        getDocs(collection(db, 'videoItems')),
      ]);

      const existingProgIds = new Set(progSnap.docs.map((d) => d.id));
      for (const targetProgId of targetProgramIds) {
        if (!existingProgIds.has(targetProgId)) {
          const seedProg = seed.programs.find((p) => p.id === targetProgId);
          if (seedProg) {
            await setDoc(doc(db, 'videoPrograms', seedProg.id), {
              id: seedProg.id,
              name: seedProg.name.slice(0, 120),
              ...(seedProg.description ? { description: seedProg.description.slice(0, 500) } : {}),
              order: seedProg.order,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      }

      const liveCategories: VideoCategoryItem[] = catSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          programId: String(data.programId || ''),
          name: String(data.name || ''),
          order: Number(data.order ?? 0),
        };
      });

      const catByProgAndName = new Map<string, string>();
      const existingCatIds = new Set<string>();
      liveCategories.forEach((cat) => {
        existingCatIds.add(cat.id);
        if (targetProgramIds.has(cat.programId)) {
          catByProgAndName.set(
            `${cat.programId}::${cat.name.trim().toLowerCase()}`,
            cat.id
          );
        }
      });

      const resolvedCatIdBySeedCatId = new Map<string, string>();
      const missingCats: VideoCategoryItem[] = [];
      for (const seedCat of seed.categories.filter((c) => targetProgramIds.has(c.programId))) {
        const compositeKey = `${seedCat.programId}::${seedCat.name.trim().toLowerCase()}`;
        const liveCatId =
          (existingCatIds.has(seedCat.id) ? seedCat.id : undefined) ||
          catByProgAndName.get(compositeKey);
        if (liveCatId) {
          resolvedCatIdBySeedCatId.set(seedCat.id, liveCatId);
        } else {
          resolvedCatIdBySeedCatId.set(seedCat.id, seedCat.id);
          missingCats.push(seedCat);
          liveCategories.push(seedCat);
          existingCatIds.add(seedCat.id);
          catByProgAndName.set(compositeKey, seedCat.id);
        }
      }

      const chunkSize = 350;
      for (let i = 0; i < missingCats.length; i += chunkSize) {
        const catBatch = writeBatch(db);
        for (const cat of missingCats.slice(i, i + chunkSize)) {
          catBatch.set(doc(db, 'videoCategories', cat.id), {
            id: cat.id,
            programId: cat.programId,
            name: cat.name.slice(0, 120),
            order: cat.order,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await catBatch.commit();
      }

      const liveTechniques: VideoTechniqueItem[] = techSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          programId: String(data.programId || ''),
          categoryId: String(data.categoryId || ''),
          name: String(data.name || ''),
          order: Number(data.order ?? 0),
        };
      });

      const existingTechByCatAndName = new Map<string, VideoTechniqueItem>();
      const existingTechIds = new Set<string>();
      for (const t of liveTechniques) {
        existingTechIds.add(t.id);
        if (targetProgramIds.has(t.programId)) {
          existingTechByCatAndName.set(
            `${t.categoryId}::${t.name.trim().toLowerCase()}`,
            t
          );
        }
      }

      const missingTechs: VideoTechniqueItem[] = [];
      for (const seedTech of seed.techniques.filter((t) => targetProgramIds.has(t.programId))) {
        const targetCategoryId =
          resolvedCatIdBySeedCatId.get(seedTech.categoryId) || seedTech.categoryId;
        const compositeKey = `${targetCategoryId}::${seedTech.name.trim().toLowerCase()}`;
        if (!existingTechIds.has(seedTech.id) && !existingTechByCatAndName.has(compositeKey)) {
          const resolvedTech: VideoTechniqueItem = {
            ...seedTech,
            categoryId: targetCategoryId,
          };
          missingTechs.push(resolvedTech);
          liveTechniques.push(resolvedTech);
          existingTechIds.add(resolvedTech.id);
          existingTechByCatAndName.set(compositeKey, resolvedTech);
        }
      }

      for (let i = 0; i < missingTechs.length; i += chunkSize) {
        const techBatch = writeBatch(db);
        for (const t of missingTechs.slice(i, i + chunkSize)) {
          techBatch.set(doc(db, 'videoTechniques', t.id), {
            id: t.id,
            programId: t.programId,
            categoryId: t.categoryId,
            name: t.name.slice(0, 160),
            order: t.order,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await techBatch.commit();
      }

      const existingVideoById = new Map<string, Record<string, any>>();
      vidItemsSnap.docs.forEach((d) => {
        existingVideoById.set(d.id, d.data());
      });

      const plannedVideos = buildSeedVideosForTechniques(liveTechniques, liveCategories);
      const creates: VideoEntry[] = [];
      const updates: Array<{ id: string; data: Record<string, any> }> = [];

      for (const v of plannedVideos) {
        const existing = existingVideoById.get(v.id);
        const safeTitle = v.title.slice(0, 160);
        const safeUrl = v.videoUrl.slice(0, 1000);
        const safeTechName = v.techniqueName.slice(0, 160);
        const safeDesc = String(v.description || '').slice(0, 1500);

        if (!existing) {
          creates.push(v);
        } else {
          const curTitle = String(existing.title || '').trim();
          const curUrl = String(existing.videoUrl || '').trim();
          const curTechName = String(existing.techniqueName || '').trim();
          const curTechId = String(existing.techniqueId || '').trim();
          const curCatId = String(existing.categoryId || '').trim();
          const curProgId = String(existing.programId || '').trim();
          const curDesc = String(existing.description || '').trim();
          if (
            curTitle !== safeTitle ||
            curUrl !== safeUrl ||
            curTechName !== safeTechName ||
            curTechId !== v.techniqueId ||
            curCatId !== v.categoryId ||
            curProgId !== v.programId ||
            curDesc !== safeDesc
          ) {
            updates.push({
              id: v.id,
              data: {
                programId: v.programId,
                categoryId: v.categoryId,
                techniqueId: v.techniqueId,
                techniqueName: safeTechName,
                title: safeTitle,
                videoUrl: safeUrl,
                level: v.level,
                beltSection: v.beltSection,
                description: safeDesc,
                order: v.order,
                updatedAt: serverTimestamp(),
              },
            });
          }
        }
      }

      for (let i = 0; i < creates.length; i += chunkSize) {
        const vBatch = writeBatch(db);
        for (const v of creates.slice(i, i + chunkSize)) {
          vBatch.set(doc(db, 'videoItems', v.id), {
            id: v.id,
            programId: v.programId,
            categoryId: v.categoryId,
            techniqueId: v.techniqueId,
            techniqueName: v.techniqueName.slice(0, 160),
            title: v.title.slice(0, 160),
            videoUrl: v.videoUrl.slice(0, 1000),
            level: v.level,
            beltSection: v.beltSection,
            description: String(v.description || '').slice(0, 1500),
            allowedMemberships: [],
            order: v.order,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await vBatch.commit();
      }

      for (let i = 0; i < updates.length; i += chunkSize) {
        const uBatch = writeBatch(db);
        for (const u of updates.slice(i, i + chunkSize)) {
          uBatch.update(doc(db, 'videoItems', u.id), u.data);
        }
        await uBatch.commit();
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'videoItems');
  }
}

export function subscribeCurrentUser(
  docId: string,
  onUpdate: (profile: UserProfile | null) => void
): Unsubscribe {
  let latestUser: any = null;
  let latestPrivate: any = null;

  const emit = () => {
    if (!latestUser) return;
    const authEmail = (auth.currentUser?.email || '').trim().toLowerCase();
    const isLinkedAuthOwner =
      auth.currentUser?.uid === docId ||
      (typeof latestUser?.authUid === 'string' && latestUser.authUid === auth.currentUser?.uid);
    const isAuthBootstrappedAdmin =
      Boolean(auth.currentUser?.emailVerified) &&
      isLinkedAuthOwner &&
      authEmail === BOOTSTRAPPED_ADMIN_EMAIL;
    const effectivePrivate = isAuthBootstrappedAdmin
      ? { ...(latestPrivate || {}), email: BOOTSTRAPPED_ADMIN_EMAIL }
      : latestPrivate;
    onUpdate(mapDocToUserProfile(docId, latestUser, effectivePrivate));
  };

  const unsubUser = onSnapshot(
    doc(db, 'users', docId),
    (snap) => {
      latestUser = snap.exists() ? snap.data() : null;
      emit();
    },
    (err) => {
      console.error(`[Subscription] users/${docId} listener error:`, err);
    }
  );

  const unsubPrivate = onSnapshot(
    doc(db, 'users', docId, 'private', 'info'),
    (snap) => {
      latestPrivate = snap.exists() ? snap.data() : null;
      emit();
    },
    () => {
      latestPrivate = null;
      emit();
    }
  );

  return () => {
    unsubUser();
    unsubPrivate();
  };
}

export function subscribeAllUsersForAdmin(
  onUpdate: (users: UserProfile[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'users'),
    async (snap) => {
      const profiles = await Promise.all(
        snap.docs.map(async (d) => {
          let privateData: any = null;
          try {
            const pSnap = await getDoc(doc(db, 'users', d.id, 'private', 'info'));
            privateData = pSnap.exists() ? pSnap.data() : null;
          } catch {
            // Skip unreadable private doc if any
          }
          return mapDocToUserProfile(d.id, d.data(), privateData);
        })
      );
      onUpdate(profiles);
    },
    (err) => {
      console.error('[Subscription] users collection listener error:', err);
    }
  );
}

export function subscribeCollectionSheet<T>(
  path: string,
  mapFn: (id: string, data: any) => T,
  onUpdate: (items: T[]) => void,
  uidFilter?: string
): Unsubscribe {
  const authUid = auth.currentUser?.uid || '';
  const supportsAuthUidDualQuery =
    Boolean(uidFilter) &&
    Boolean(authUid) &&
    (path === 'trainingLogs' || path === 'transactions');

  if (supportsAuthUidDualQuery) {
    let byUserIdItems: Array<{ id: string; item: T }> = [];
    let byAuthUidItems: Array<{ id: string; item: T }> = [];
    let byCoveredItems: Array<{ id: string; item: T }> = [];

    const emitMerged = () => {
      const merged = new Map<string, T>();
      [...byUserIdItems, ...byAuthUidItems, ...byCoveredItems].forEach((entry) => {
        if (entry && entry.id && !merged.has(entry.id)) {
          merged.set(entry.id, entry.item);
        }
      });
      onUpdate(Array.from(merged.values()));
    };

    const unsubByUserId = onSnapshot(
      query(collection(db, path), where('userId', '==', authUid)),
      (snap) => {
        byUserIdItems = snap.docs.map((d) => ({ id: d.id, item: mapFn(d.id, d.data()) }));
        emitMerged();
      },
      (err) => {
        console.warn(`[Subscription] ${path} userId query notice:`, err);
        byUserIdItems = [];
        emitMerged();
      }
    );

    const unsubByAuthUid = onSnapshot(
      query(collection(db, path), where('authUid', '==', authUid)),
      (snap) => {
        byAuthUidItems = snap.docs.map((d) => ({ id: d.id, item: mapFn(d.id, d.data()) }));
        emitMerged();
      },
      (err) => {
        console.warn(`[Subscription] ${path} authUid query notice:`, err);
        byAuthUidItems = [];
        emitMerged();
      }
    );

    const unsubByCovered =
      path === 'transactions'
        ? onSnapshot(
            query(collection(db, path), where('coveredUserIds', 'array-contains', authUid)),
            (snap) => {
              byCoveredItems = snap.docs.map((d) => ({ id: d.id, item: mapFn(d.id, d.data()) }));
              emitMerged();
            },
            (err) => {
              console.warn(`[Subscription] ${path} coveredUserIds query notice:`, err);
              byCoveredItems = [];
              emitMerged();
            }
          )
        : () => {};

    return () => {
      unsubByUserId();
      unsubByAuthUid();
      unsubByCovered();
    };
  }

  const ref = uidFilter
    ? query(collection(db, path), where('userId', '==', uidFilter))
    : collection(db, path);

  return onSnapshot(
    ref,
    (snap) => {
      const items = snap.docs.map((d) => mapFn(d.id, d.data()));
      onUpdate(items);
    },
    (err) => {
      console.error(`[Subscription] ${path} listener error:`, err);
    }
  );
}

export function subscribeMemberAndGuardianWaiverSignatures(
  uid: string,
  mapFn: (id: string, data: any) => WaiverSignatureRecord,
  onUpdate: (items: WaiverSignatureRecord[]) => void
): Unsubscribe {
  const cleanUid = String(uid || '').trim();
  const currentAuthUid = auth.currentUser?.uid || '';
  const effectiveAuthUid = currentAuthUid || cleanUid;
  if (!cleanUid && !effectiveAuthUid) {
    onUpdate([]);
    return () => {};
  }

  const buckets: Record<'own' | 'signedBy' | 'guardian', WaiverSignatureRecord[]> = {
    own: [],
    signedBy: [],
    guardian: [],
  };

  const emitMerged = () => {
    const byId = new Map<string, WaiverSignatureRecord>();
    [...buckets.own, ...buckets.signedBy, ...buckets.guardian].forEach((item) => {
      if (item && item.id && !byId.has(item.id)) {
        byId.set(item.id, item);
      }
    });
    const sorted = Array.from(byId.values()).sort((a, b) =>
      String(b.signedAtIso || b.signedDate).localeCompare(String(a.signedAtIso || a.signedDate))
    );
    onUpdate(sorted);
  };

  // Query by Firebase Auth UID (which satisfies Firestore allow list rules even for stripe-cus_* profiles)
  const unsubOwn = onSnapshot(
    query(collection(db, 'waiverSignatures'), where('userId', '==', effectiveAuthUid)),
    (snap) => {
      buckets.own = snap.docs.map((d) => mapFn(d.id, d.data()));
      emitMerged();
    },
    (err) => {
      console.warn('[Subscription] waiverSignatures own query notice:', err);
      buckets.own = [];
      emitMerged();
    }
  );

  const unsubSignedBy = onSnapshot(
    query(collection(db, 'waiverSignatures'), where('signedByUid', '==', effectiveAuthUid)),
    (snap) => {
      buckets.signedBy = snap.docs.map((d) => mapFn(d.id, d.data()));
      emitMerged();
    },
    () => {
      buckets.signedBy = [];
      emitMerged();
    }
  );

  const unsubGuardian = onSnapshot(
    query(collection(db, 'waiverSignatures'), where('guardianIds', 'array-contains', effectiveAuthUid)),
    (snap) => {
      buckets.guardian = snap.docs.map((d) => mapFn(d.id, d.data()));
      emitMerged();
    },
    () => {
      buckets.guardian = [];
      emitMerged();
    }
  );

  return () => {
    unsubOwn();
    unsubSignedBy();
    unsubGuardian();
  };
}

export function subscribeUserBookings(
  uid: string,
  onUpdate: (bookedMap: Record<string, boolean>) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'users', uid, 'bookings'),
    (snap) => {
      const map: Record<string, boolean> = {};
      snap.docs.forEach((d) => {
        map[d.id] = Boolean(d.data()?.booked);
      });
      onUpdate(map);
    },
    (err) => {
      console.warn(`[Subscription] users/${uid}/bookings notice:`, err);
      onUpdate({});
    }
  );
}

export function subscribeUserBeltProgress(
  uid: string,
  onUpdate: (progressMap: Record<string, boolean>) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'users', uid, 'beltProgress'),
    (snap) => {
      const map: Record<string, boolean> = {};
      snap.docs.forEach((d) => {
        map[d.id] = Boolean(d.data()?.completed);
      });
      onUpdate(map);
    },
    (err) => {
      console.warn(`[Subscription] users/${uid}/beltProgress notice:`, err);
      onUpdate({});
    }
  );
}

// --- CRUD Operations for Backend Data Sheets ---

export async function createCurriculumRequirementInDb(item: BeltRequirementItem): Promise<void> {
  const id = toSafeDocId(item.id);
  try {
    await setDoc(doc(db, 'curriculumRequirements', id), {
      id,
      belt: item.belt,
      requirement: item.requirement.trim().slice(0, 500),
      category: item.category,
      completed: Boolean(item.completed),
      ...(item.stripe !== undefined ? { stripe: String(item.stripe) } : {}),
      ...(item.targetClasses !== undefined ? { targetClasses: Number(item.targetClasses) } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `curriculumRequirements/${id}`);
  }
}

export async function updateCurriculumRequirementInDb(
  id: string,
  patch: Partial<Pick<BeltRequirementItem, 'belt' | 'requirement' | 'category' | 'completed' | 'stripe' | 'targetClasses'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.belt !== undefined) payload.belt = patch.belt;
  if (patch.requirement !== undefined) payload.requirement = patch.requirement.trim().slice(0, 500);
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.completed !== undefined) payload.completed = Boolean(patch.completed);
  if (patch.stripe !== undefined) payload.stripe = String(patch.stripe);
  if (patch.targetClasses !== undefined) payload.targetClasses = Number(patch.targetClasses);

  try {
    await updateDoc(doc(db, 'curriculumRequirements', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `curriculumRequirements/${safeId}`);
  }
}

export async function deleteCurriculumRequirementInDb(id: string): Promise<void> {
  const safeId = toSafeDocId(id);
  try {
    await deleteDoc(doc(db, 'curriculumRequirements', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `curriculumRequirements/${safeId}`);
  }
}

export async function toggleMemberBeltProgressInDb(
  uid: string,
  reqId: string,
  completed: boolean,
  fallbackReq?: BeltRequirementItem
): Promise<void> {
  const safeId = toSafeDocId(reqId);
  try {
    if (fallbackReq) {
      const reqRef = doc(db, 'curriculumRequirements', safeId);
      const reqSnap = await getDoc(reqRef).catch(() => null);
      if (!reqSnap || !reqSnap.exists()) {
        await setDoc(reqRef, {
          id: safeId,
          belt: fallbackReq.belt,
          requirement: fallbackReq.requirement.trim().slice(0, 500),
          category: fallbackReq.category,
          completed: Boolean(fallbackReq.completed),
          ...(fallbackReq.stripe !== undefined ? { stripe: String(fallbackReq.stripe) } : {}),
          ...(fallbackReq.targetClasses !== undefined
            ? { targetClasses: Math.max(0, Math.round(Number(fallbackReq.targetClasses))) }
            : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
    await setDoc(doc(db, 'users', uid, 'beltProgress', safeId), {
      reqId: safeId,
      completed,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/beltProgress/${safeId}`);
  }
}

export async function createTechniqueInDb(tech: Technique): Promise<void> {
  const id = toSafeDocId(tech.id);
  try {
    await setDoc(doc(db, 'techniques', id), {
      id,
      title: tech.title.trim().slice(0, 200),
      category: tech.category,
      beltLevel: tech.beltLevel,
      curriculumLevel: tech.curriculumLevel,
      description: tech.description.trim().slice(0, 1500),
      keyDetails: (tech.keyDetails || []).slice(0, 10),
      videoDuration: (tech.videoDuration || '5:00').trim().slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `techniques/${id}`);
  }
}

export async function updateTechniqueInDb(
  id: string,
  patch: Partial<Omit<Technique, 'id' | 'isBookmarked'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 200);
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.beltLevel !== undefined) payload.beltLevel = patch.beltLevel;
  if (patch.curriculumLevel !== undefined) payload.curriculumLevel = patch.curriculumLevel;
  if (patch.description !== undefined) payload.description = patch.description.trim().slice(0, 1500);
  if (patch.keyDetails !== undefined) payload.keyDetails = patch.keyDetails.slice(0, 10);
  if (patch.videoDuration !== undefined) payload.videoDuration = patch.videoDuration.trim().slice(0, 20);

  try {
    await updateDoc(doc(db, 'techniques', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `techniques/${safeId}`);
  }
}

export async function deleteTechniqueInDb(id: string): Promise<void> {
  const safeId = toSafeDocId(id);
  try {
    await deleteDoc(doc(db, 'techniques', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `techniques/${safeId}`);
  }
}

// --- Hierarchical Video Library CRUD Operations ---

export async function createVideoProgramInDb(program: VideoProgram): Promise<void> {
  const id = toSafeDocId(program.id);
  try {
    await setDoc(doc(db, 'videoPrograms', id), {
      id,
      name: program.name.trim().slice(0, 120),
      ...(program.description?.trim()
        ? { description: program.description.trim().slice(0, 500) }
        : {}),
      order: Math.max(0, Math.min(1000, Math.trunc(program.order || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `videoPrograms/${id}`);
  }
}

export async function updateVideoProgramInDb(
  id: string,
  patch: Partial<Pick<VideoProgram, 'name' | 'description' | 'order'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = patch.name.trim().slice(0, 120);
  if (patch.description !== undefined) payload.description = patch.description.trim().slice(0, 500);
  if (patch.order !== undefined) {
    payload.order = Math.max(0, Math.min(1000, Math.trunc(patch.order)));
  }
  try {
    await updateDoc(doc(db, 'videoPrograms', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `videoPrograms/${safeId}`);
  }
}

export async function deleteVideoProgramCascadeInDb(programId: string): Promise<void> {
  const safeId = toSafeDocId(programId);
  try {
    const [catsSnap, techsSnap, vidsSnap] = await Promise.all([
      getDocs(query(collection(db, 'videoCategories'), where('programId', '==', safeId))),
      getDocs(query(collection(db, 'videoTechniques'), where('programId', '==', safeId))),
      getDocs(query(collection(db, 'videoItems'), where('programId', '==', safeId))),
    ]);
    const refs = [
      ...vidsSnap.docs.map((d) => d.ref),
      ...techsSnap.docs.map((d) => d.ref),
      ...catsSnap.docs.map((d) => d.ref),
      doc(db, 'videoPrograms', safeId),
    ];
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `videoPrograms/${safeId}`);
  }
}

export async function createVideoCategoryInDb(category: VideoCategoryItem): Promise<void> {
  const id = toSafeDocId(category.id);
  const programId = toSafeDocId(category.programId);
  try {
    await setDoc(doc(db, 'videoCategories', id), {
      id,
      programId,
      name: category.name.trim().slice(0, 120),
      order: Math.max(0, Math.min(1000, Math.trunc(category.order || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `videoCategories/${id}`);
  }
}

export async function updateVideoCategoryInDb(
  id: string,
  patch: Partial<Pick<VideoCategoryItem, 'name' | 'order' | 'programId'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = patch.name.trim().slice(0, 120);
  if (patch.programId !== undefined) payload.programId = toSafeDocId(patch.programId);
  if (patch.order !== undefined) {
    payload.order = Math.max(0, Math.min(1000, Math.trunc(patch.order)));
  }
  try {
    await updateDoc(doc(db, 'videoCategories', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `videoCategories/${safeId}`);
  }
}

export async function deleteVideoCategoryCascadeInDb(categoryId: string): Promise<void> {
  const safeId = toSafeDocId(categoryId);
  try {
    const [techsSnap, vidsSnap] = await Promise.all([
      getDocs(query(collection(db, 'videoTechniques'), where('categoryId', '==', safeId))),
      getDocs(query(collection(db, 'videoItems'), where('categoryId', '==', safeId))),
    ]);
    const refs = [
      ...vidsSnap.docs.map((d) => d.ref),
      ...techsSnap.docs.map((d) => d.ref),
      doc(db, 'videoCategories', safeId),
    ];
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `videoCategories/${safeId}`);
  }
}

export async function createVideoTechniqueInDb(technique: VideoTechniqueItem): Promise<void> {
  const id = toSafeDocId(technique.id);
  try {
    await setDoc(doc(db, 'videoTechniques', id), {
      id,
      programId: toSafeDocId(technique.programId),
      categoryId: toSafeDocId(technique.categoryId),
      name: technique.name.trim().slice(0, 160),
      order: Math.max(0, Math.min(2000, Math.trunc(technique.order || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `videoTechniques/${id}`);
  }
}

export async function updateVideoTechniqueInDb(
  id: string,
  patch: Partial<Pick<VideoTechniqueItem, 'name' | 'order' | 'categoryId' | 'programId'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = patch.name.trim().slice(0, 160);
  if (patch.programId !== undefined) payload.programId = toSafeDocId(patch.programId);
  if (patch.categoryId !== undefined) payload.categoryId = toSafeDocId(patch.categoryId);
  if (patch.order !== undefined) {
    payload.order = Math.max(0, Math.min(2000, Math.trunc(patch.order)));
  }
  try {
    await updateDoc(doc(db, 'videoTechniques', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `videoTechniques/${safeId}`);
  }
}

export async function deleteVideoTechniqueCascadeInDb(techniqueId: string): Promise<void> {
  const safeId = toSafeDocId(techniqueId);
  try {
    const vidsSnap = await getDocs(
      query(collection(db, 'videoItems'), where('techniqueId', '==', safeId))
    );
    const refs = [...vidsSnap.docs.map((d) => d.ref), doc(db, 'videoTechniques', safeId)];
    for (let i = 0; i < refs.length; i += 400) {
      const batch = writeBatch(db);
      refs.slice(i, i + 400).forEach((r) => batch.delete(r));
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `videoTechniques/${safeId}`);
  }
}

export async function createVideoEntryInDb(video: VideoEntry): Promise<void> {
  const id = toSafeDocId(video.id);
  const safeUrl = sanitizeSafeVideoUrl(video.videoUrl);
  if (!safeUrl) {
    throw new Error('Please enter a valid http:// or https:// video link.');
  }
  const allowedMemberships = sanitizeVideoAccessGroups(video.allowedMemberships);
  try {
    await setDoc(doc(db, 'videoItems', id), {
      id,
      programId: toSafeDocId(video.programId),
      categoryId: toSafeDocId(video.categoryId),
      techniqueId: toSafeDocId(video.techniqueId),
      techniqueName: video.techniqueName.trim().slice(0, 160),
      title: video.title.trim().slice(0, 160),
      videoUrl: safeUrl,
      level: video.level,
      beltSection: video.beltSection,
      description: String(video.description || '').trim().slice(0, 1500),
      allowedMemberships,
      order: Math.max(0, Math.min(5000, Math.trunc(video.order || 0))),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `videoItems/${id}`);
  }
}

export async function updateVideoEntryInDb(
  id: string,
  patch: Partial<Omit<VideoEntry, 'id'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.programId !== undefined) payload.programId = toSafeDocId(patch.programId);
  if (patch.categoryId !== undefined) payload.categoryId = toSafeDocId(patch.categoryId);
  if (patch.techniqueId !== undefined) payload.techniqueId = toSafeDocId(patch.techniqueId);
  if (patch.techniqueName !== undefined) {
    payload.techniqueName = patch.techniqueName.trim().slice(0, 160);
  }
  if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 160);
  if (patch.videoUrl !== undefined) {
    const safeUrl = sanitizeSafeVideoUrl(patch.videoUrl);
    if (!safeUrl) {
      throw new Error('Please enter a valid http:// or https:// video link.');
    }
    payload.videoUrl = safeUrl;
  }
  if (patch.level !== undefined) payload.level = patch.level;
  if (patch.beltSection !== undefined) payload.beltSection = patch.beltSection;
  if (patch.description !== undefined) {
    payload.description = String(patch.description || '').trim().slice(0, 1500);
  }
  if (patch.allowedMemberships !== undefined) {
    payload.allowedMemberships = sanitizeVideoAccessGroups(patch.allowedMemberships);
  }
  if (patch.order !== undefined) {
    payload.order = Math.max(0, Math.min(5000, Math.trunc(patch.order)));
  }

  try {
    await updateDoc(doc(db, 'videoItems', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `videoItems/${safeId}`);
  }
}

export async function deleteVideoEntryInDb(id: string): Promise<void> {
  const safeId = toSafeDocId(id);
  try {
    await deleteDoc(doc(db, 'videoItems', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `videoItems/${safeId}`);
  }
}

export async function saveCurriculumProgramInDb(program: CurriculumProgram): Promise<void> {
  const safeId = toSafeDocId(program.id);
  const cleanCategories = (program.categories || []).slice(0, 100).map((cat, cIdx) => ({
    id: toSafeDocId(cat.id || `ccat-${cIdx + 1}`),
    name: String(cat.name || 'Category').trim().slice(0, 120) || 'Category',
    order: Math.max(0, Math.min(1000, Math.trunc(cat.order ?? cIdx + 1))),
    lessons: (cat.lessons || []).slice(0, 200).map((les, lIdx) => ({
      id: toSafeDocId(les.id || `clesson-${cIdx + 1}-${lIdx + 1}`),
      title: String(les.title || 'Lesson').trim().slice(0, 200) || 'Lesson',
      order: Math.max(0, Math.min(5000, Math.trunc(les.order ?? lIdx + 1))),
      ...(les.description ? { description: String(les.description).trim().slice(0, 1500) } : {}),
      ...(les.videoDuration ? { videoDuration: String(les.videoDuration).trim().slice(0, 20) } : {}),
      ...(Array.isArray(les.keyDetails) && les.keyDetails.length > 0
        ? { keyDetails: les.keyDetails.slice(0, 10).map((k) => String(k).slice(0, 300)) }
        : {}),
    })),
  }));

  const ref = doc(db, 'curriculumPrograms', safeId);
  const baseFields: Record<string, any> = {
    id: safeId,
    name: String(program.name || 'Program').trim().slice(0, 120) || 'Program',
    beltLevel: program.beltLevel || 'White',
    ...(program.description ? { description: String(program.description).trim().slice(0, 500) } : {}),
    order: Math.max(0, Math.min(100, Math.trunc(program.order ?? 0))),
    categories: cleanCategories,
  };

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const updatePayload: Record<string, any> = {
        name: baseFields.name,
        beltLevel: baseFields.beltLevel,
        order: baseFields.order,
        categories: baseFields.categories,
        updatedAt: serverTimestamp(),
      };
      if (baseFields.description !== undefined) {
        updatePayload.description = baseFields.description;
      }
      await updateDoc(ref, updatePayload);
    } else {
      await setDoc(ref, {
        ...baseFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `curriculumPrograms/${safeId}`);
  }
}

export async function createClassSessionInDb(cls: ClassSession): Promise<void> {
  const id = toSafeDocId(cls.id);
  const payload: Record<string, any> = {
    id,
    title: cls.title.trim().slice(0, 160),
    type: cls.type,
    time: cls.time.trim().slice(0, 80),
    day: cls.day.trim().slice(0, 30),
    instructor: cls.instructor.trim().slice(0, 120),
    mats: cls.mats.trim().slice(0, 80),
    capacity: Math.max(1, Math.min(500, Number(cls.capacity) || 30)),
    bookedCount: Math.max(0, Math.min(500, Number(cls.bookedCount) || 0)),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cls.curriculumProgramId) {
    payload.curriculumProgramId = String(cls.curriculumProgramId).slice(0, 128);
  }
  if (cls.techniqueId) {
    payload.techniqueId = String(cls.techniqueId).slice(0, 128);
  }
  if (cls.techniqueTitle) {
    payload.techniqueTitle = String(cls.techniqueTitle).slice(0, 200);
  }
  if (cls.curriculumProgramId2) {
    payload.curriculumProgramId2 = String(cls.curriculumProgramId2).slice(0, 128);
  }
  if (cls.techniqueId2) {
    payload.techniqueId2 = String(cls.techniqueId2).slice(0, 128);
  }
  if (cls.techniqueTitle2) {
    payload.techniqueTitle2 = String(cls.techniqueTitle2).slice(0, 200);
  }
  if (cls.classDate) {
    payload.classDate = String(cls.classDate).slice(0, 40);
  }
  if (Array.isArray(cls.bookedUserIds)) {
    payload.bookedUserIds = cls.bookedUserIds.slice(0, 500).map((u) => String(u).slice(0, 128));
  }
  if (cls.attendanceByDate && typeof cls.attendanceByDate === 'object') {
    payload.attendanceByDate = cls.attendanceByDate;
  }
  if (typeof cls.price === 'number' && cls.price > 0) {
    payload.price = Math.max(0, Math.min(10000, cls.price));
  }
  if (cls.googleEventId) {
    payload.googleEventId = String(cls.googleEventId).trim().slice(0, 200);
  }

  try {
    await setDoc(doc(db, 'classes', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `classes/${id}`);
  }
}

export async function updateClassSessionInDb(
  id: string,
  patch: Partial<Omit<ClassSession, 'id' | 'isBooked'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 160);
  if (patch.type !== undefined) payload.type = patch.type;
  if (patch.time !== undefined) payload.time = patch.time.trim().slice(0, 80);
  if (patch.day !== undefined) payload.day = patch.day.trim().slice(0, 30);
  if (patch.instructor !== undefined) payload.instructor = patch.instructor.trim().slice(0, 120);
  if (patch.mats !== undefined) payload.mats = patch.mats.trim().slice(0, 80);
  if (patch.capacity !== undefined) payload.capacity = Math.max(1, Math.min(500, Number(patch.capacity)));
  if (patch.bookedCount !== undefined) payload.bookedCount = Math.max(0, Math.min(500, Number(patch.bookedCount)));
  if (patch.curriculumProgramId !== undefined) {
    payload.curriculumProgramId = String(patch.curriculumProgramId || '').slice(0, 128);
  }
  if (patch.techniqueId !== undefined) {
    payload.techniqueId = String(patch.techniqueId || '').slice(0, 128);
  }
  if (patch.techniqueTitle !== undefined) {
    payload.techniqueTitle = String(patch.techniqueTitle || '').slice(0, 200);
  }
  if (patch.curriculumProgramId2 !== undefined) {
    payload.curriculumProgramId2 = patch.curriculumProgramId2
      ? String(patch.curriculumProgramId2).slice(0, 128)
      : deleteField();
  }
  if (patch.techniqueId2 !== undefined) {
    payload.techniqueId2 = patch.techniqueId2
      ? String(patch.techniqueId2).slice(0, 128)
      : deleteField();
  }
  if (patch.techniqueTitle2 !== undefined) {
    payload.techniqueTitle2 = patch.techniqueTitle2
      ? String(patch.techniqueTitle2).slice(0, 200)
      : deleteField();
  }
  if (patch.classDate !== undefined) {
    payload.classDate = String(patch.classDate || '').slice(0, 40);
  }
  if (patch.bookedUserIds !== undefined) {
    payload.bookedUserIds = (patch.bookedUserIds || []).slice(0, 500).map((u) => String(u).slice(0, 128));
  }
  if (patch.attendanceByDate !== undefined) {
    payload.attendanceByDate = patch.attendanceByDate;
  }
  if (patch.price !== undefined) {
    payload.price = Math.max(0, Math.min(10000, Number(patch.price) || 0));
  }
  if (patch.googleEventId !== undefined) {
    payload.googleEventId = patch.googleEventId
      ? String(patch.googleEventId).trim().slice(0, 200)
      : deleteField();
  }

  try {
    await updateDoc(doc(db, 'classes', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `classes/${safeId}`);
  }
}

export async function deleteClassSessionInDb(id: string): Promise<void> {
  const safeId = toSafeDocId(id);
  try {
    await deleteDoc(doc(db, 'classes', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `classes/${safeId}`);
  }
}

export async function deleteAllClassesInDb(): Promise<number> {
  try {
    const snap = await getDocs(collection(db, 'classes'));
    if (snap.empty) return 0;
    const docs = snap.docs;
    const chunkSize = 400;
    for (let i = 0; i < docs.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + chunkSize)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
    return docs.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'classes');
    return 0;
  }
}

let hasCheckedLegacyClassClearThisSession = false;

export async function clearLegacyClassesOnceForAdmin(): Promise<number> {
  if (hasCheckedLegacyClassClearThisSession) return 0;
  hasCheckedLegacyClassClearThisSession = true;

  try {
    const migRef = doc(db, 'portalSettings', 'migrations');
    const migSnap = await getDoc(migRef);
    if (migSnap.exists() && migSnap.data()?.classesClearedV1 === true) {
      return 0;
    }

    const removedCount = await deleteAllClassesInDb();
    await setDoc(migRef, {
      id: 'migrations',
      classesClearedV1: true,
      updatedAt: serverTimestamp(),
    });
    return removedCount;
  } catch (err) {
    hasCheckedLegacyClassClearThisSession = false;
    console.warn('Legacy schedule cleanup notice:', err);
    return 0;
  }
}

export async function toggleClassBookingInDb(uid: string, cls: ClassSession): Promise<void> {
  const safeId = toSafeDocId(cls.id);
  const nextBooked = !cls.isBooked;
  const nextCount = nextBooked
    ? Math.min(cls.capacity, cls.bookedCount + 1)
    : Math.max(0, cls.bookedCount - 1);
  const currentBookedIds = Array.isArray(cls.bookedUserIds) ? cls.bookedUserIds : [];
  const nextBookedUserIds = nextBooked
    ? Array.from(new Set([...currentBookedIds, uid])).slice(0, 500)
    : currentBookedIds.filter((id) => id !== uid);

  try {
    await setDoc(doc(db, 'users', uid, 'bookings', safeId), {
      classId: safeId,
      booked: nextBooked,
      updatedAt: serverTimestamp(),
    });
    const classPatch: Record<string, any> = {
      bookedUserIds: nextBookedUserIds,
      updatedAt: serverTimestamp(),
    };
    if (nextCount !== cls.bookedCount) {
      classPatch.bookedCount = nextCount;
    }
    await updateDoc(doc(db, 'classes', safeId), classPatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classes/${safeId}`);
  }
}

export async function setAthletesClassBookingsInDb(
  cls: ClassSession,
  selectedAthleteIds: string[],
  candidateAthleteIds: string[]
): Promise<{ bookedUserIds: string[]; bookedCount: number }> {
  const safeId = toSafeDocId(cls.id);
  const classRef = doc(db, 'classes', safeId);
  const candidateSet = new Set(candidateAthleteIds.filter(Boolean));
  const selectedSet = new Set(selectedAthleteIds.filter((id) => candidateSet.has(id)));

  try {
    const txResult = await runTransaction(db, async (tx) => {
      const snap = await tx.get(classRef);
      const data = snap.exists() ? snap.data() : {};
      const capacity = Math.max(1, Number(data?.capacity ?? cls.capacity) || 30);
      const existingIds: string[] = Array.isArray(data?.bookedUserIds)
        ? data.bookedUserIds.map(String)
        : Array.isArray(cls.bookedUserIds)
        ? cls.bookedUserIds.map(String)
        : [];
      const existingSet = new Set(existingIds);
      const existingCount = Math.max(0, Number(data?.bookedCount ?? cls.bookedCount) || 0);

      const keptOtherIds = existingIds.filter((id) => !candidateSet.has(id));
      const nextBookedUserIds = Array.from(
        new Set([...keptOtherIds, ...Array.from(selectedSet)])
      ).slice(0, Math.min(500, capacity));

      const addedCount = Array.from(selectedSet).filter((id) => !existingSet.has(id)).length;
      const removedCount = Array.from(candidateSet).filter(
        (id) => existingSet.has(id) && !selectedSet.has(id)
      ).length;

      const nextCount =
        existingIds.length === existingCount
          ? Math.min(capacity, nextBookedUserIds.length)
          : Math.max(0, Math.min(capacity, existingCount + addedCount - removedCount));

      tx.update(classRef, {
        bookedUserIds: nextBookedUserIds,
        bookedCount: nextCount,
        updatedAt: serverTimestamp(),
      });

      return {
        bookedUserIds: nextBookedUserIds,
        bookedCount: nextCount,
        existingSet,
      };
    });

    const bookingWrites = Array.from(candidateSet)
      .filter((uid) => !uid.startsWith('dep-') && !uid.startsWith('fam-'))
      .filter((uid) => txResult.existingSet.has(uid) !== selectedSet.has(uid))
      .map((uid) =>
        setDoc(doc(db, 'users', uid, 'bookings', safeId), {
          classId: safeId,
          booked: selectedSet.has(uid),
          updatedAt: serverTimestamp(),
        })
      );

    if (bookingWrites.length > 0) {
      await Promise.all(bookingWrites);
    }

    return {
      bookedUserIds: txResult.bookedUserIds,
      bookedCount: txResult.bookedCount,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classes/${safeId}`);
    return {
      bookedUserIds: [...(cls.bookedUserIds || [])],
      bookedCount: cls.bookedCount,
    };
  }
}

export async function markAthleteClassAttendanceInDb(params: {
  classSession: ClassSession;
  dateKey: string;
  athleteId: string;
  attended: boolean;
  techniqueId?: string;
}): Promise<{
  attendanceByDate: Record<string, string[]>;
  nextProgress?: Record<string, number>;
  nextAttendanceCount?: number;
}> {
  const safeClassId = toSafeDocId(params.classSession.id);
  const safeDateKey = String(params.dateKey || new Date().toISOString().slice(0, 10)).slice(0, 20);
  const athleteId = params.athleteId;
  const classRef = doc(db, 'classes', safeClassId);
  const userRef = doc(db, 'users', athleteId);

  try {
    return await runTransaction(db, async (tx) => {
      const classSnap = await tx.get(classRef);
      const userSnap = await tx.get(userRef);

      const classData = classSnap.exists() ? classSnap.data() : {};
      const existingMap: Record<string, string[]> =
        classData?.attendanceByDate && typeof classData.attendanceByDate === 'object'
          ? { ...classData.attendanceByDate }
          : { ...(params.classSession.attendanceByDate || {}) };

      const prevList = Array.isArray(existingMap[safeDateKey])
        ? existingMap[safeDateKey].map(String)
        : [];
      const alreadyAttended = prevList.includes(athleteId);

      if (params.attended && alreadyAttended) {
        return { attendanceByDate: existingMap };
      }
      if (!params.attended && !alreadyAttended) {
        return { attendanceByDate: existingMap };
      }

      const nextList = params.attended
        ? [...prevList, athleteId].slice(0, 500)
        : prevList.filter((id) => id !== athleteId);

      const nextAttendanceByDate: Record<string, string[]> = {
        ...existingMap,
        [safeDateKey]: nextList,
      };
      if (nextList.length === 0) {
        delete nextAttendanceByDate[safeDateKey];
      }

      if (classSnap.exists()) {
        tx.update(classRef, {
          attendanceByDate: nextAttendanceByDate,
          updatedAt: serverTimestamp(),
        });
      }

      if (!userSnap.exists()) {
        return { attendanceByDate: nextAttendanceByDate };
      }

      const userData = userSnap.data() || {};
      const currentCount = Number(userData.attendanceCount || 0);
      const nextAttendanceCount = params.attended
        ? currentCount + 1
        : Math.max(0, currentCount - 1);

      const currentProgress: Record<string, number> =
        userData.techniqueProgress && typeof userData.techniqueProgress === 'object'
          ? { ...userData.techniqueProgress }
          : {};

      const resolvedTechId = String(
        params.techniqueId ?? classData?.techniqueId ?? params.classSession.techniqueId ?? ''
      ).trim();
      const resolvedTechId2 = String(
        classData?.techniqueId2 ?? params.classSession.techniqueId2 ?? ''
      ).trim();

      if (resolvedTechId) {
        const prevMarks = Number(currentProgress[resolvedTechId] || 0);
        currentProgress[resolvedTechId] = params.attended
          ? Math.min(3, prevMarks + 1)
          : Math.max(0, prevMarks - 1);
      }
      if (resolvedTechId2) {
        const prevMarks2 = Number(currentProgress[resolvedTechId2] || 0);
        currentProgress[resolvedTechId2] = params.attended
          ? Math.min(3, prevMarks2 + 1)
          : Math.max(0, prevMarks2 - 1);
      }

      tx.update(userRef, {
        attendanceCount: nextAttendanceCount,
        techniqueProgress: currentProgress,
        updatedAt: serverTimestamp(),
      });

      return {
        attendanceByDate: nextAttendanceByDate,
        nextProgress: currentProgress,
        nextAttendanceCount,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `classes/${safeClassId}`);
    return { attendanceByDate: params.classSession.attendanceByDate || {} };
  }
}

export async function recordKioskAttendanceInDb(params: {
  classSession: ClassSession;
  dateKey: string;
  athleteId: string;
  athleteLabel: string;
  techniqueId?: string;
}): Promise<{
  attendanceByDate: Record<string, string[]>;
  nextProgress?: Record<string, number>;
  nextAttendanceCount?: number;
  recordId: string;
}> {
  const safeClassId = toSafeDocId(params.classSession.id);
  const safeDateKey = String(params.dateKey || new Date().toISOString().slice(0, 10)).slice(0, 20);
  const athleteId = params.athleteId;
  const recordId = `${safeClassId}_${safeDateKey}_${athleteId}`
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);

  const attendanceRef = doc(db, 'attendanceRecords', recordId);
  const classRef = doc(db, 'classes', safeClassId);
  const userRef = doc(db, 'users', athleteId);

  try {
    return await runTransaction(db, async (tx) => {
      const attendanceSnap = await tx.get(attendanceRef);
      const classSnap = await tx.get(classRef);
      const userSnap = await tx.get(userRef);

      if (!classSnap.exists()) {
        throw new Error('Selected class was not found in the schedule database.');
      }
      if (!userSnap.exists()) {
        throw new Error('Selected athlete profile was not found.');
      }

      const classData = classSnap.data() || {};
      const existingMap: Record<string, string[]> =
        classData?.attendanceByDate && typeof classData.attendanceByDate === 'object'
          ? { ...classData.attendanceByDate }
          : { ...(params.classSession.attendanceByDate || {}) };

      const prevList = Array.isArray(existingMap[safeDateKey])
        ? existingMap[safeDateKey].map(String)
        : [];
      const alreadyAttended = prevList.includes(athleteId);

      if (attendanceSnap.exists() || alreadyAttended) {
        throw new Error('Already checked in for this class today.');
      }

      const nextList = [...prevList, athleteId].slice(0, 500);
      const nextAttendanceByDate: Record<string, string[]> = {
        ...existingMap,
        [safeDateKey]: nextList,
      };

      const userData = userSnap.data() || {};
      const currentCount = Number(userData.attendanceCount || 0);
      const nextAttendanceCount = currentCount + 1;

      const currentProgress: Record<string, number> =
        userData.techniqueProgress && typeof userData.techniqueProgress === 'object'
          ? { ...userData.techniqueProgress }
          : {};

      const resolvedTechId = String(
        params.techniqueId ?? classData?.techniqueId ?? params.classSession.techniqueId ?? ''
      ).trim();
      const resolvedTechId2 = String(
        classData?.techniqueId2 ?? params.classSession.techniqueId2 ?? ''
      ).trim();

      if (resolvedTechId) {
        const prevMarks = Number(currentProgress[resolvedTechId] || 0);
        currentProgress[resolvedTechId] = Math.min(3, prevMarks + 1);
      }
      if (resolvedTechId2) {
        const prevMarks2 = Number(currentProgress[resolvedTechId2] || 0);
        currentProgress[resolvedTechId2] = Math.min(3, prevMarks2 + 1);
      }

      tx.set(attendanceRef, {
        id: recordId,
        memberId: athleteId,
        classId: safeClassId,
        date: safeDateKey,
        memberName: params.athleteLabel.trim().slice(0, 120),
        classTitle: params.classSession.title.trim().slice(0, 160),
        source: 'kiosk',
        timestamp: serverTimestamp(),
      });

      tx.update(classRef, {
        attendanceByDate: nextAttendanceByDate,
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        attendanceCount: nextAttendanceCount,
        techniqueProgress: currentProgress,
        updatedAt: serverTimestamp(),
      });

      return {
        attendanceByDate: nextAttendanceByDate,
        nextProgress: currentProgress,
        nextAttendanceCount,
        recordId,
      };
    });
  } catch (err: any) {
    if (String(err?.message || '').toLowerCase().includes('already checked in')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `attendanceRecords/${recordId}`);
    throw err;
  }
}

function sanitizeAnnouncementImages(urls?: string[]): string[] {
  if (!Array.isArray(urls)) return [];
  return urls
    .map((u) => String(u || '').trim())
    .filter((u) => u.length > 0 && u.length <= 190000)
    .slice(0, 4);
}

export async function createAnnouncementInDb(ann: Announcement): Promise<void> {
  const id = toSafeDocId(ann.id);
  const cleanImages = sanitizeAnnouncementImages(ann.imageUrls);
  try {
    await setDoc(doc(db, 'announcements', id), {
      id,
      title: ann.title.trim().slice(0, 200),
      date: ann.date.trim().slice(0, 40),
      author: ann.author.trim().slice(0, 120),
      content: ann.content.trim().slice(0, 4000),
      priority: ann.priority,
      ...(cleanImages.length > 0 ? { imageUrls: cleanImages } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `announcements/${id}`);
  }
}

export async function updateAnnouncementInDb(
  id: string,
  patch: Partial<Omit<Announcement, 'id'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 200);
  if (patch.date !== undefined) payload.date = patch.date.trim().slice(0, 40);
  if (patch.author !== undefined) payload.author = patch.author.trim().slice(0, 120);
  if (patch.content !== undefined) payload.content = patch.content.trim().slice(0, 4000);
  if (patch.priority !== undefined) payload.priority = patch.priority;
  if (patch.imageUrls !== undefined) {
    const cleanImages = sanitizeAnnouncementImages(patch.imageUrls);
    payload.imageUrls = cleanImages.length > 0 ? cleanImages : deleteField();
  }

  try {
    await updateDoc(doc(db, 'announcements', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `announcements/${safeId}`);
  }
}

export async function deleteAnnouncementInDb(id: string): Promise<void> {
  const safeId = toSafeDocId(id);
  try {
    await deleteDoc(doc(db, 'announcements', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `announcements/${safeId}`);
  }
}

export async function deleteAllAnnouncementsInDb(): Promise<number> {
  try {
    const snap = await getDocs(collection(db, 'announcements'));
    if (snap.empty) return 0;
    const docs = snap.docs;
    const chunkSize = 400;
    for (let i = 0; i < docs.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const d of docs.slice(i, i + chunkSize)) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
    return docs.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, 'announcements');
    return 0;
  }
}

export async function compressNewsImageFile(file: File): Promise<string> {
  const compressed = await compressProductImageFile(file);
  if (compressed.length <= 185000) return compressed;
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load selected image'));
      el.src = objectUrl;
    });
    const maxDim = 560;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return compressed.slice(0, 185000);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.6).slice(0, 185000);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function sanitizeWaiverBlocks(blocks?: WaiverBlock[]): WaiverBlock[] {
  if (!Array.isArray(blocks)) return [];
  return blocks.slice(0, 40).map((b, idx) => ({
    id: String(b.id || `blk-${idx}`).slice(0, 80),
    type:
      b.type === 'checklist' || b.type === 'bullets' || b.type === 'form'
        ? b.type
        : 'text',
    title: String(b.title || 'Section').trim().slice(0, 180),
    ...(b.body !== undefined ? { body: String(b.body).slice(0, 12000) } : {}),
    ...(b.requireInitials !== undefined ? { requireInitials: Boolean(b.requireInitials) } : {}),
    ...(b.requireCheckbox !== undefined ? { requireCheckbox: Boolean(b.requireCheckbox) } : {}),
    ...(b.checkboxLabel !== undefined
      ? { checkboxLabel: String(b.checkboxLabel).slice(0, 200) }
      : {}),
    ...(Array.isArray(b.items)
      ? {
          items: b.items.slice(0, 30).map((it, itemIdx) => ({
            id: String(it.id || `item-${idx}-${itemIdx}`).slice(0, 80),
            text: String(it.text || '').trim().slice(0, 500),
            ...(it.required !== undefined ? { required: Boolean(it.required) } : {}),
          })),
        }
      : {}),
    ...(Array.isArray(b.fields)
      ? {
          fields: b.fields.slice(0, 25).map((f, fIdx) => ({
            id: String(f.id || `fld-${idx}-${fIdx}`).slice(0, 80),
            label: String(f.label || 'Field').trim().slice(0, 120),
            fieldType: f.fieldType || 'text',
            required: Boolean(f.required),
            ...(f.defaultValue !== undefined
              ? { defaultValue: String(f.defaultValue).slice(0, 200) }
              : {}),
            ...(f.placeholder !== undefined
              ? { placeholder: String(f.placeholder).slice(0, 200) }
              : {}),
            ...(f.halfWidth !== undefined ? { halfWidth: Boolean(f.halfWidth) } : {}),
            ...(Array.isArray(f.options)
              ? { options: f.options.slice(0, 10).map((o) => String(o).slice(0, 100)) }
              : {}),
          })),
        }
      : {}),
  }));
}

export function buildPlainTextFromWaiver(waiver: Pick<WaiverDocument, 'title' | 'intro' | 'content' | 'blocks'>): string {
  if (Array.isArray(waiver.blocks) && waiver.blocks.length > 0) {
    const parts: string[] = [];
    if (waiver.intro?.trim()) parts.push(waiver.intro.trim());
    for (const blk of waiver.blocks) {
      if (blk.title?.trim()) parts.push(blk.title.trim());
      if (blk.body?.trim()) parts.push(blk.body.trim());
      if (blk.items?.length) {
        parts.push(blk.items.map((it) => `• ${it.text}`).join('\n'));
      }
      if (blk.fields?.length) {
        parts.push(blk.fields.map((f) => `[${f.label}${f.required ? ' *' : ''}]`).join(' · '));
      }
    }
    const built = parts.join('\n\n').trim();
    if (built) return built.slice(0, 25000);
  }
  return (waiver.content || waiver.title || 'Waiver Agreement').trim().slice(0, 25000);
}

function serializeWaiverDoc(waiver: WaiverDocument, includeCreatedAt: boolean): Record<string, any> {
  const id = toSafeDocId(waiver.id);
  const cleanBlocks = sanitizeWaiverBlocks(waiver.blocks);
  const contentText = buildPlainTextFromWaiver({
    title: waiver.title,
    intro: waiver.intro,
    content: waiver.content,
    blocks: cleanBlocks,
  });

  return {
    id,
    title: waiver.title.trim().slice(0, 200) || 'Untitled Waiver',
    version: waiver.version.trim().slice(0, 30) || '1.0',
    effectiveDate: waiver.effectiveDate.trim().slice(0, 40) || 'Dec 1, 2026',
    content: contentText,
    targetAudience: waiver.targetAudience || 'All Members',
    createdBy: waiver.createdBy.trim().slice(0, 120) || 'Academy Admin',
    order: Math.max(0, Math.min(1000, Math.round(Number(waiver.order ?? 1)))),
    logoUrl: sanitizeSafeImageUrl(waiver.logoUrl || ''),
    intro: String(waiver.intro || '').slice(0, 2000),
    isActive: waiver.isActive === undefined ? true : Boolean(waiver.isActive),
    isArchived: Boolean(waiver.isArchived),
    requiredOnLogin:
      waiver.requiredOnLogin === undefined ? true : Boolean(waiver.requiredOnLogin),
    requireGuardianIfMinor: Boolean(waiver.requireGuardianIfMinor),
    blocks: cleanBlocks,
    ...(includeCreatedAt ? { createdAt: serverTimestamp() } : {}),
    updatedAt: serverTimestamp(),
  };
}

export async function createWaiverInDb(waiver: WaiverDocument): Promise<void> {
  const payload = serializeWaiverDoc(waiver, true);
  try {
    await setDoc(doc(db, 'waivers', payload.id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `waivers/${payload.id}`);
  }
}

export async function updateWaiverInDb(
  id: string,
  patch: Partial<Omit<WaiverDocument, 'id' | 'createdBy'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.title !== undefined) payload.title = patch.title.trim().slice(0, 200);
  if (patch.version !== undefined) payload.version = patch.version.trim().slice(0, 30);
  if (patch.effectiveDate !== undefined) payload.effectiveDate = patch.effectiveDate.trim().slice(0, 40);
  if (patch.targetAudience !== undefined) payload.targetAudience = patch.targetAudience;
  if (patch.order !== undefined) {
    payload.order = Math.max(0, Math.min(1000, Math.round(Number(patch.order) || 0)));
  }
  if (patch.logoUrl !== undefined) payload.logoUrl = sanitizeSafeImageUrl(patch.logoUrl);
  if (patch.intro !== undefined) payload.intro = String(patch.intro).slice(0, 2000);
  if (patch.isActive !== undefined) payload.isActive = Boolean(patch.isActive);
  if (patch.isArchived !== undefined) payload.isArchived = Boolean(patch.isArchived);
  if (patch.requiredOnLogin !== undefined) payload.requiredOnLogin = Boolean(patch.requiredOnLogin);
  if (patch.requireGuardianIfMinor !== undefined) {
    payload.requireGuardianIfMinor = Boolean(patch.requireGuardianIfMinor);
  }
  if (patch.blocks !== undefined) {
    payload.blocks = sanitizeWaiverBlocks(patch.blocks);
  }
  if (patch.content !== undefined || patch.blocks !== undefined) {
    payload.content = buildPlainTextFromWaiver({
      title: patch.title || 'Waiver Agreement',
      intro: patch.intro,
      content: patch.content || '',
      blocks: payload.blocks,
    });
  }

  try {
    await updateDoc(doc(db, 'waivers', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `waivers/${safeId}`);
  }
}

export async function deleteWaiverInDb(id: string): Promise<void> {
  const safeId = toSafeDocId(id);
  try {
    await deleteDoc(doc(db, 'waivers', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `waivers/${safeId}`);
  }
}

export async function signWaiverInDb(sig: WaiverSignatureRecord): Promise<void> {
  const id = toSafeDocId(sig.id);
  const waiverId = toSafeDocId(sig.waiverId);
  const isLocalDependent = sig.userId.startsWith('dep-') || sig.userId.startsWith('fam-');

  const sanitizedFormValues: Record<string, string> = {};
  if (sig.formValues) {
    for (const [k, v] of Object.entries(sig.formValues).slice(0, 40)) {
      sanitizedFormValues[String(k).slice(0, 80)] = String(v ?? '').slice(0, 1000);
    }
  }

  const sanitizedInitials: Record<string, string> = {};
  if (sig.initialsByBlockId) {
    for (const [k, v] of Object.entries(sig.initialsByBlockId).slice(0, 30)) {
      sanitizedInitials[String(k).slice(0, 80)] = String(v ?? '').slice(0, 20);
    }
  }

  const safeSigImg = sanitizeSafeImageUrl(sig.signatureImageDataUrl || '');
  const currentAuthUid = auth.currentUser?.uid ? String(auth.currentUser.uid).trim() : '';

  let resolvedGuardianIds: string[] = Array.isArray(sig.guardianIds)
    ? sig.guardianIds.map((g) => String(g).trim()).filter(Boolean).slice(0, 25)
    : [];

  if (!isLocalDependent && resolvedGuardianIds.length === 0) {
    const userSnap = await getDoc(doc(db, 'users', sig.userId)).catch(() => null);
    if (userSnap?.exists() && Array.isArray(userSnap.data()?.guardianIds)) {
      resolvedGuardianIds = userSnap
        .data()!
        .guardianIds.map((g: unknown) => String(g).trim())
        .filter(Boolean)
        .slice(0, 25);
    }
  }

  const payload: Record<string, any> = {
    id,
    waiverId,
    waiverTitle: String(sig.waiverTitle || 'Waiver Agreement').trim().slice(0, 200),
    waiverVersion: String(sig.waiverVersion || '1.0').trim().slice(0, 30),
    userId: sig.userId,
    userName: sig.userName.trim().slice(0, 120),
    userEmail: String(sig.userEmail || '').trim().slice(0, 254),
    signedDate: sig.signedDate.trim().slice(0, 80),
    signedAtIso: String(sig.signedAtIso || new Date().toISOString()).slice(0, 60),
    signatureText: sig.signatureText.trim().slice(0, 200),
    ...(safeSigImg ? { signatureImageDataUrl: safeSigImg.slice(0, 200000) } : {}),
    ...(sig.guardianSignatureText?.trim()
      ? { guardianSignatureText: sig.guardianSignatureText.trim().slice(0, 200) }
      : {}),
    ...(Object.keys(sanitizedFormValues).length > 0 ? { formValues: sanitizedFormValues } : {}),
    ...(Array.isArray(sig.checkedItemIds) && sig.checkedItemIds.length > 0
      ? {
          checkedItemIds: sig.checkedItemIds
            .slice(0, 200)
            .map((item) => String(item).slice(0, 80)),
        }
      : {}),
    ...(Object.keys(sanitizedInitials).length > 0
      ? { initialsByBlockId: sanitizedInitials }
      : {}),
    ...(sig.signerFor ? { signerFor: sig.signerFor } : {}),
    ...(currentAuthUid ? { signedByUid: currentAuthUid } : {}),
    ...(resolvedGuardianIds.length > 0 ? { guardianIds: resolvedGuardianIds } : {}),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'waiverSignatures', id), payload);
    if (!isLocalDependent) {
      await updateDoc(doc(db, 'users', sig.userId), {
        hasSignedWaiver: true,
        updatedAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `waiverSignatures/${id}`);
  }
}

function sanitizePricingOptions(options?: MembershipPricingOption[]): MembershipPricingOption[] {
  if (!Array.isArray(options)) return [];
  return options.slice(0, 12).map((opt, idx) => ({
    id: String(opt.id || `opt-${Date.now()}-${idx}`).slice(0, 80),
    label: String(opt.label || 'Standard').trim().slice(0, 80) || 'Standard',
    amount: Math.max(0, Math.min(50000, Number(opt.amount) || 0)),
    interval:
      opt.interval === 'week' || opt.interval === 'month' || opt.interval === 'year'
        ? opt.interval
        : 'one_time',
    intervalCount: Math.max(1, Math.min(12, Math.round(Number(opt.intervalCount) || 1))),
    ...(opt.stripePriceId?.trim() ? { stripePriceId: opt.stripePriceId.trim().slice(0, 120) } : {}),
  }));
}

export async function updateMembershipConfigInDb(cfg: MembershipTierConfig): Promise<void> {
  const id = toSafeDocId(cfg.id || cfg.type);
  const pricingOptions = sanitizePricingOptions(cfg.pricingOptions);
  const derivedTuition =
    Number(cfg.monthlyTuition) > 0
      ? Number(cfg.monthlyTuition)
      : pricingOptions[0]?.amount ?? 0;

  const cleanAllowedMenus = sanitizeAllowedMenus(cfg.allowedMenus);
  const syncedPerms = cleanAllowedMenus
    ? syncPermissionsFromAllowedMenus(cfg.defaultPermissions, cleanAllowedMenus)
    : cfg.defaultPermissions;

  const payload: Record<string, any> = {
    id,
    type: String(cfg.type || 'Custom Membership').trim().slice(0, 80),
    monthlyTuition: Math.max(0, Math.min(50000, derivedTuition)),
    color: String(cfg.color || '#dc2626').slice(0, 20),
    defaultPermissions: syncedPerms,
    updatedAt: serverTimestamp(),
  };

  if (cleanAllowedMenus !== undefined) {
    payload.allowedMenus = cleanAllowedMenus;
  }
  if (cfg.description !== undefined) {
    payload.description = String(cfg.description || '').trim().slice(0, 500);
  }
  if (cfg.imageUrl !== undefined) {
    payload.imageUrl = sanitizeSafeImageUrl(cfg.imageUrl);
  }
  if (pricingOptions.length > 0) {
    payload.pricingOptions = pricingOptions;
  }
  if (cfg.storeCategories !== undefined) {
    payload.storeCategories = sanitizeMembershipCategories(cfg.storeCategories) ?? [];
  }
  if (cfg.stripeProductId?.trim()) {
    payload.stripeProductId = cfg.stripeProductId.trim().slice(0, 120);
  }
  if (cfg.stripePriceId?.trim()) {
    payload.stripePriceId = cfg.stripePriceId.trim().slice(0, 120);
  } else if (pricingOptions[0]?.stripePriceId) {
    payload.stripePriceId = pricingOptions[0].stripePriceId.slice(0, 120);
  }
  if (cfg.isAvailableInStore !== undefined) {
    payload.isAvailableInStore = Boolean(cfg.isAvailableInStore);
  }
  if (cfg.syncedFromStripe !== undefined) {
    payload.syncedFromStripe = Boolean(cfg.syncedFromStripe);
  }

  try {
    await setDoc(doc(db, 'membershipConfigs', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `membershipConfigs/${id}`);
  }
}

export async function createMembershipConfigInDb(cfg: MembershipTierConfig): Promise<void> {
  return updateMembershipConfigInDb(cfg);
}

export async function deleteMembershipConfigInDb(idOrType: string): Promise<void> {
  const safeId = toSafeDocId(idOrType);
  try {
    await deleteDoc(doc(db, 'membershipConfigs', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `membershipConfigs/${safeId}`);
  }
}

function sanitizeStringArray(arr?: string[], maxLen = 20, itemMax = 40): string[] {
  if (!Array.isArray(arr)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of arr) {
    const clean = String(raw || '').trim().slice(0, itemMax);
    if (!clean || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
    if (out.length >= maxLen) break;
  }
  return out;
}

function sanitizeGearVariantOptions(raw: any): Array<{
  id: string;
  label: string;
  price: number;
  stripePriceId: string;
  size?: string;
  color?: string;
}> {
  if (!Array.isArray(raw)) return [];
  const out: Array<{
    id: string;
    label: string;
    price: number;
    stripePriceId: string;
    size?: string;
    color?: string;
  }> = [];
  for (let i = 0; i < raw.length && out.length < 25; i++) {
    const v = raw[i];
    if (!v || typeof v !== 'object') continue;
    const stripePriceId = String(v.stripePriceId || v.id || '').trim().slice(0, 120);
    const label = String(v.label || '').trim().slice(0, 60);
    if (!stripePriceId && !label) continue;
    const parsedPrice = Number(v.price);
    const safePrice = Number.isFinite(parsedPrice) ? Math.max(0, Math.min(5000, parsedPrice)) : 0;
    const cleanSize = typeof v.size === 'string' && v.size.trim() ? v.size.trim().slice(0, 40) : '';
    const cleanColor = typeof v.color === 'string' && v.color.trim() ? v.color.trim().slice(0, 40) : '';
    out.push({
      id: String(v.id || stripePriceId || `var-${i + 1}`).slice(0, 120),
      label: label || [cleanSize, cleanColor].filter(Boolean).join(' / ') || `$${safePrice.toFixed(2)}`,
      price: safePrice,
      stripePriceId: stripePriceId || `var_${i + 1}`,
      ...(cleanSize ? { size: cleanSize } : {}),
      ...(cleanColor ? { color: cleanColor } : {}),
    });
  }
  return out;
}

export async function createGearItemInDb(item: GearItem): Promise<void> {
  const id = toSafeDocId(item.id);
  const colors = sanitizeStringArray(item.colors, 25);
  const sizes = sanitizeStringArray(item.sizes, 25);
  const variantOptions = sanitizeGearVariantOptions(item.variantOptions);
  const cleanImageUrl = sanitizeSafeImageUrl(item.imageUrl || '');
  const payload: Record<string, any> = {
    id,
    name: item.name.trim().slice(0, 160),
    category: item.category,
    price: Math.max(0, Math.min(5000, Number(item.price) || 0)),
    stock: Math.max(0, Math.min(100000, Math.round(Number(item.stock) || 0))),
    stripePriceId: (item.stripePriceId || `price_wtx_${Date.now().toString().slice(-4)}`).trim().slice(0, 120),
    isActive: item.isActive === undefined ? true : Boolean(item.isActive),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (item.description !== undefined) {
    payload.description = String(item.description || '').trim().slice(0, 500);
  }
  if (cleanImageUrl) {
    payload.imageUrl = cleanImageUrl;
  }
  if (colors.length > 0) payload.colors = colors;
  if (sizes.length > 0) payload.sizes = sizes;
  if (variantOptions.length > 0) payload.variantOptions = variantOptions;
  if (item.stripeProductId?.trim()) {
    payload.stripeProductId = item.stripeProductId.trim().slice(0, 120);
  }

  try {
    await setDoc(doc(db, 'gearItems', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `gearItems/${id}`);
  }
}

export async function updateGearItemInDb(
  id: string,
  patch: Partial<Omit<GearItem, 'id'>>
): Promise<void> {
  const safeId = toSafeDocId(id);
  const payload: Record<string, any> = { updatedAt: serverTimestamp() };
  if (patch.name !== undefined) payload.name = patch.name.trim().slice(0, 160);
  if (patch.category !== undefined) payload.category = patch.category;
  if (patch.description !== undefined) payload.description = String(patch.description || '').trim().slice(0, 500);
  if (patch.imageUrl !== undefined) payload.imageUrl = sanitizeSafeImageUrl(patch.imageUrl);
  if (patch.price !== undefined) payload.price = Math.max(0, Math.min(5000, Number(patch.price) || 0));
  if (patch.stock !== undefined) payload.stock = Math.max(0, Math.min(100000, Math.round(Number(patch.stock) || 0)));
  if (patch.colors !== undefined) payload.colors = sanitizeStringArray(patch.colors, 25);
  if (patch.sizes !== undefined) payload.sizes = sanitizeStringArray(patch.sizes, 25);
  if (patch.variantOptions !== undefined) {
    payload.variantOptions = sanitizeGearVariantOptions(patch.variantOptions);
  }
  if (patch.stripeProductId !== undefined && patch.stripeProductId.trim()) {
    payload.stripeProductId = patch.stripeProductId.trim().slice(0, 120);
  }
  if (patch.stripePriceId !== undefined && patch.stripePriceId.trim()) {
    payload.stripePriceId = patch.stripePriceId.trim().slice(0, 120);
  }
  if (patch.isActive !== undefined) payload.isActive = Boolean(patch.isActive);

  try {
    await updateDoc(doc(db, 'gearItems', safeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gearItems/${safeId}`);
  }
}

export async function deleteGearItemInDb(id: string): Promise<void> {
  const safeId = toSafeDocId(id);
  try {
    await deleteDoc(doc(db, 'gearItems', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `gearItems/${safeId}`);
  }
}

export async function createTrainingLogInDb(uid: string, log: TrainingLog): Promise<void> {
  const id = toSafeDocId(log.id);
  const currentAuthUid = auth.currentUser?.uid || '';
  try {
    await setDoc(doc(db, 'trainingLogs', id), {
      id,
      userId: uid,
      ...(currentAuthUid ? { authUid: currentAuthUid } : {}),
      date: log.date.trim().slice(0, 40),
      partner: log.partner.trim().slice(0, 120),
      roundCount: Math.max(0, Math.min(100, Math.round(Number(log.roundCount) || 0))),
      submissionsGot: Math.max(0, Math.min(100, Math.round(Number(log.submissionsGot) || 0))),
      submissionsGiven: Math.max(0, Math.min(100, Math.round(Number(log.submissionsGiven) || 0))),
      notes: (log.notes || '').slice(0, 2000),
      focusArea: log.focusArea.trim().slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trainingLogs/${id}`);
  }
}

export async function createTransactionInDb(uid: string, txn: StripeTransaction): Promise<void> {
  const id = toSafeDocId(txn.id);
  const currentAuthUid = auth.currentUser?.uid || '';
  const payload: Record<string, any> = {
    id,
    userId: uid,
    ...(currentAuthUid ? { authUid: currentAuthUid } : {}),
    type: txn.type,
    amount: Math.max(0, Math.min(50000, Number(txn.amount) || 0)),
    customerName: txn.customerName.trim().slice(0, 120),
    date: txn.date.trim().slice(0, 40),
    status: txn.status,
    createdAt: serverTimestamp(),
  };

  if (txn.itemDetails?.trim()) payload.itemDetails = txn.itemDetails.trim().slice(0, 300);
  if (txn.selectedColor?.trim()) payload.selectedColor = txn.selectedColor.trim().slice(0, 40);
  if (txn.selectedSize?.trim()) payload.selectedSize = txn.selectedSize.trim().slice(0, 40);
  if (txn.frequencyLabel?.trim()) payload.frequencyLabel = txn.frequencyLabel.trim().slice(0, 80);
  if (txn.stripeSessionId?.trim()) payload.stripeSessionId = txn.stripeSessionId.trim().slice(0, 160);
  if (txn.isCustomSale) payload.isCustomSale = true;
  if (txn.isFamilyPurchase) payload.isFamilyPurchase = true;
  if (Array.isArray(txn.familyAssignments) && txn.familyAssignments.length > 0) {
    payload.familyAssignments = txn.familyAssignments.slice(0, 25).map((fa) => ({
      userId: String(fa.userId || '').trim().slice(0, 128),
      name: String(fa.name || '').trim().slice(0, 120),
      spotNumber: Number(fa.spotNumber) || 1,
      spotLabel: String(fa.spotLabel || '1st').slice(0, 16),
      ageGroup: fa.ageGroup === 'youth' ? 'youth' : 'adult',
      amount: Math.max(0, Number(fa.amount) || 0),
      ...(fa.stripePriceId ? { stripePriceId: String(fa.stripePriceId).slice(0, 120) } : {}),
    }));
  }
  if (Array.isArray(txn.coveredUserIds) && txn.coveredUserIds.length > 0) {
    payload.coveredUserIds = txn.coveredUserIds.map((v) => String(v).trim()).filter(Boolean).slice(0, 50);
  }
  if (Array.isArray(txn.coveredMemberNames) && txn.coveredMemberNames.length > 0) {
    payload.coveredMemberNames = txn.coveredMemberNames.map((v) => String(v).trim()).filter(Boolean).slice(0, 50);
  }
  if (txn.customSaleDuration?.trim()) payload.customSaleDuration = txn.customSaleDuration.trim().slice(0, 80);
  if (txn.customSaleExpiryDate?.trim()) payload.customSaleExpiryDate = txn.customSaleExpiryDate.trim().slice(0, 40);

  try {
    await setDoc(doc(db, 'transactions', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `transactions/${id}`);
  }
}

export async function deleteTransactionInDb(id: string): Promise<void> {
  const safeId = toSafeDocId(id);
  try {
    await deleteDoc(doc(db, 'transactions', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `transactions/${safeId}`);
  }
}

export async function purchaseMembershipInDb(
  userId: string,
  membershipType: MembershipType,
  amount: number,
  customerName: string,
  frequencyLabel?: string,
  options?: {
    tierConfig?: MembershipTierConfig;
    stripeSessionId?: string;
    stripePriceId?: string;
  }
): Promise<{ alreadyRecorded?: boolean }> {
  const userRef = doc(db, 'users', userId);
  try {
    // Determine canonical membership type
    let finalType: MembershipType = membershipType;
    if (membershipType === 'Day Pass') {
      finalType = 'Day Pass Visitor';
    } else if (membershipType === 'Adult - Punch Card') {
      finalType = 'Adult Punch Card';
    } else if (membershipType === 'Youth - Punch card') {
      finalType = 'Youth Punch Card';
    }

    const cleanSessionId = options?.stripeSessionId?.trim() || '';
    const txnId = cleanSessionId ? toSafeDocId(`txn-${cleanSessionId}`) : `txn-${Date.now()}`;
    if (cleanSessionId) {
      const existingTxn = await getDoc(doc(db, 'transactions', txnId));
      if (existingTxn.exists()) {
        return { alreadyRecorded: true };
      }
    }

    const tierCfg = options?.tierConfig;
    const isLimitedPass =
      finalType.toLowerCase().includes('day pass') || finalType.toLowerCase().includes('punch');
    const basePerms: MemberPermissions = tierCfg?.defaultPermissions || {
      videoLibrary: !isLimitedPass,
      aiCoach: !isLimitedPass,
      scheduleBooking: true,
      trainingJournal: !isLimitedPass,
      digitalWaivers: true,
    };
    const nextAllowedMenus = getEffectiveAllowedMenus(
      tierCfg || { type: finalType, defaultPermissions: basePerms }
    );
    const nextPermissions = syncPermissionsFromAllowedMenus(basePerms, nextAllowedMenus);

    const userSnap = await getDoc(userRef);
    const userData = userSnap.data() || {};
    const currentStatus = userData.status;
    const sanitizedAmount = Math.max(0, Math.min(50000, Number(amount) || 0));
    const cleanFreqLabel = (frequencyLabel || '').trim().slice(0, 80);
    const cleanPriceId = (options?.stripePriceId || '').trim().slice(0, 120);

    // 1. Update user profile membershipType, synced purchased rate, billing label, and permissions
    // Always override and clear any prior admin billing overrides when a Stripe purchase completes
    await updateDoc(userRef, {
      membershipType: finalType,
      purchasedMembershipRate: sanitizedAmount,
      membershipBillingLabel: cleanFreqLabel || deleteField(),
      membershipStripePriceId: cleanPriceId || deleteField(),
      ...(cleanSessionId ? { lastStripeSessionId: cleanSessionId.slice(0, 160) } : {}),
      customMembershipRate: deleteField(),
      customAutoPay: deleteField(),
      membershipBillingStartDate: deleteField(),
      permissions: nextPermissions,
      allowedMenus: nextAllowedMenus,
      ...(currentStatus !== 'suspended' ? { status: 'active' } : {}),
      updatedAt: new Date().toISOString(),
    });

    // 2. Record verified Stripe transaction
    const txnType: StripeTransaction['type'] =
      finalType === 'Day Pass' || finalType === 'Day Pass Visitor' ? 'Day Pass' : 'Membership';

    await createTransactionInDb(userId, {
      id: txnId,
      type: txnType,
      amount: sanitizedAmount,
      customerName: customerName || 'WTX Athlete',
      date: new Date().toISOString().slice(0, 10),
      status: 'Succeeded',
      itemDetails: String(finalType).slice(0, 200),
      ...(cleanFreqLabel ? { frequencyLabel: cleanFreqLabel } : {}),
      ...(cleanSessionId ? { stripeSessionId: cleanSessionId.slice(0, 160) } : {}),
    });
    return {};
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
    return {};
  }
}

export async function updateMemberProfileAdminInDb(
  targetUid: string,
  patch: {
    displayName?: string;
    name?: string;
    role?: UserRole;
    membershipType?: MembershipType;
    belt?: UserProfile['belt'];
    stripes?: number;
    status?: UserProfile['status'];
    permissions?: MemberPermissions;
    allowedMenus?: PortalMenuId[];
    hasSignedWaiver?: boolean;
    joinedDate?: string;
    stripeCustomerId?: string;
    trialStartDate?: string;
    trialEndDate?: string;
    dateOfBirth?: string;
    beltPromotionDate?: string;
    coachNotes?: Array<{ id: string; date: string; author: string; text: string }>;
    techniqueProgress?: Record<string, number>;
    photoURL?: string;
    avatarUrl?: string;
    firstName?: string;
    lastName?: string;
    streetNumber?: string;
    streetName?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    emergencyContact?: { name: string; phone: string; relation?: string };
    onboarded?: boolean;
    accountType?: 'trial' | 'guardian';
    guardianIds?: string[];
    managedAthleteIds?: string[];
    dependents?: UserProfile['dependents'];
    email?: string;
    phone?: string;
    customMembershipRate?: number | null;
    purchasedMembershipRate?: number | null;
    membershipBillingLabel?: string | null;
    membershipBillingStartDate?: string | null;
    customAutoPay?: boolean | null;
    membershipStripePriceId?: string | null;
    kioskCodeHash?: string;
    familySpot?: string | null;
    familyAgeGroup?: 'adult' | 'youth' | null;
    familyPriceNotice?: string | null;
    familyPreviousRate?: number | null;
    familyNextRate?: number | null;
    familyNoticeUpdatedAt?: string | null;
    accessExpiresAt?: string | null;
    customSaleAccess?: UserProfile['customSaleAccess'] | null;
  }
): Promise<void> {
  const payload: Record<string, any> = { updatedAt: new Date().toISOString() };
  const resolvedDisplayName = patch.displayName ?? patch.name;
  const resolvedPhotoUrl = patch.photoURL ?? patch.avatarUrl;
  if (resolvedDisplayName !== undefined && resolvedDisplayName.trim()) {
    payload.displayName = resolvedDisplayName.trim().slice(0, 120);
  }
  if (patch.firstName !== undefined) payload.firstName = patch.firstName.trim().slice(0, 60);
  if (patch.lastName !== undefined) payload.lastName = patch.lastName.trim().slice(0, 60);
  if (patch.role !== undefined) payload.role = patch.role;
  if (patch.membershipType !== undefined) payload.membershipType = patch.membershipType.slice(0, 80);
  if (patch.belt !== undefined) {
    payload.belt = patch.belt;
    payload.beltRank = `${patch.belt} Belt`;
  }
  if (patch.stripes !== undefined) payload.stripes = Math.max(0, Math.min(4, Number(patch.stripes) || 0));
  if (patch.status !== undefined) payload.status = patch.status;
  if (patch.permissions !== undefined) payload.permissions = patch.permissions;
  if (patch.allowedMenus !== undefined) {
    payload.allowedMenus = sanitizeAllowedMenus(patch.allowedMenus) ?? [];
  }
  if (patch.hasSignedWaiver !== undefined) payload.hasSignedWaiver = Boolean(patch.hasSignedWaiver);
  if (patch.joinedDate !== undefined && patch.joinedDate.trim()) {
    payload.joinedDate = patch.joinedDate.trim().slice(0, 40);
  }
  if (patch.stripeCustomerId !== undefined) {
    payload.stripeCustomerId = patch.stripeCustomerId.trim().slice(0, 80);
  }
  if (patch.email !== undefined && patch.email.trim().length >= 3) {
    payload.email = patch.email.trim().toLowerCase().slice(0, 254);
  }
  if (patch.phone !== undefined) {
    payload.phone = patch.phone.trim().slice(0, 40);
  }
  if (patch.trialStartDate !== undefined) payload.trialStartDate = patch.trialStartDate.slice(0, 50);
  if (patch.trialEndDate !== undefined) payload.trialEndDate = patch.trialEndDate.slice(0, 50);
  if (patch.dateOfBirth !== undefined) payload.dateOfBirth = patch.dateOfBirth.slice(0, 50);
  if (patch.beltPromotionDate !== undefined) payload.beltPromotionDate = patch.beltPromotionDate.slice(0, 50);
  if (patch.coachNotes !== undefined) payload.coachNotes = patch.coachNotes.slice(0, 50);
  if (patch.techniqueProgress !== undefined) payload.techniqueProgress = patch.techniqueProgress;
  if (resolvedPhotoUrl !== undefined) {
    const cleanImg = sanitizeSafeImageUrl(resolvedPhotoUrl);
    if (cleanImg) payload.photoURL = cleanImg;
  }
  if (patch.streetNumber !== undefined) payload.streetNumber = patch.streetNumber.slice(0, 30);
  if (patch.streetName !== undefined) payload.streetName = patch.streetName.slice(0, 100);
  if (patch.city !== undefined) payload.city = patch.city.slice(0, 60);
  if (patch.state !== undefined) payload.state = patch.state.slice(0, 60);
  if (patch.zipCode !== undefined) payload.zipCode = patch.zipCode.slice(0, 20);
  if (patch.emergencyContact !== undefined) payload.emergencyContact = patch.emergencyContact;
  if (patch.onboarded !== undefined) {
    payload.onboarded = Boolean(patch.onboarded);
  } else if (
    resolvedDisplayName !== undefined ||
    patch.firstName !== undefined ||
    patch.lastName !== undefined ||
    patch.membershipType !== undefined ||
    patch.status !== undefined ||
    patch.role !== undefined ||
    patch.streetName !== undefined ||
    patch.dateOfBirth !== undefined
  ) {
    payload.onboarded = true;
  }
  if (patch.accountType !== undefined) payload.accountType = patch.accountType;
  if (patch.guardianIds !== undefined) {
    payload.guardianIds = patch.guardianIds.map((id) => String(id).trim()).filter(Boolean).slice(0, 25);
  }
  if (patch.managedAthleteIds !== undefined) {
    payload.managedAthleteIds = patch.managedAthleteIds.map((id) => String(id).trim()).filter(Boolean).slice(0, 25);
  }
  if (patch.dependents !== undefined) payload.dependents = patch.dependents.slice(0, 15);
  if (patch.customMembershipRate === null) {
    payload.customMembershipRate = deleteField();
  } else if (patch.customMembershipRate !== undefined) {
    payload.customMembershipRate = Math.max(0, Number(patch.customMembershipRate) || 0);
  }
  if (patch.purchasedMembershipRate === null) {
    payload.purchasedMembershipRate = deleteField();
  } else if (patch.purchasedMembershipRate !== undefined) {
    payload.purchasedMembershipRate = Math.max(0, Number(patch.purchasedMembershipRate) || 0);
  }
  if (patch.membershipBillingLabel === null) {
    payload.membershipBillingLabel = deleteField();
  } else if (patch.membershipBillingLabel !== undefined) {
    payload.membershipBillingLabel = String(patch.membershipBillingLabel).trim().slice(0, 80);
  }
  if (patch.membershipBillingStartDate === null) {
    payload.membershipBillingStartDate = deleteField();
  } else if (patch.membershipBillingStartDate !== undefined) {
    const cleanDate = String(patch.membershipBillingStartDate).trim().slice(0, 40);
    payload.membershipBillingStartDate = cleanDate || deleteField();
  }
  if (patch.customAutoPay === null) {
    payload.customAutoPay = deleteField();
  } else if (patch.customAutoPay !== undefined) {
    payload.customAutoPay = Boolean(patch.customAutoPay);
  }
  if (patch.membershipStripePriceId === null) {
    payload.membershipStripePriceId = deleteField();
  } else if (patch.membershipStripePriceId !== undefined) {
    payload.membershipStripePriceId = String(patch.membershipStripePriceId).trim().slice(0, 120);
  }
  if (patch.kioskCodeHash !== undefined && /^[a-f0-9]{64}$/.test(patch.kioskCodeHash)) {
    payload.kioskCodeHash = patch.kioskCodeHash;
  }
  if (patch.familySpot === null) {
    payload.familySpot = deleteField();
  } else if (patch.familySpot !== undefined) {
    payload.familySpot = String(patch.familySpot).trim().slice(0, 60);
  }
  if (patch.familyAgeGroup === null) {
    payload.familyAgeGroup = deleteField();
  } else if (patch.familyAgeGroup !== undefined) {
    payload.familyAgeGroup = patch.familyAgeGroup;
  }
  if (patch.familyPriceNotice === null) {
    payload.familyPriceNotice = deleteField();
  } else if (patch.familyPriceNotice !== undefined) {
    payload.familyPriceNotice = String(patch.familyPriceNotice).trim().slice(0, 300);
  }
  if (patch.familyPreviousRate === null) {
    payload.familyPreviousRate = deleteField();
  } else if (patch.familyPreviousRate !== undefined) {
    payload.familyPreviousRate = Math.max(0, Number(patch.familyPreviousRate) || 0);
  }
  if (patch.familyNextRate === null) {
    payload.familyNextRate = deleteField();
  } else if (patch.familyNextRate !== undefined) {
    payload.familyNextRate = Math.max(0, Number(patch.familyNextRate) || 0);
  }
  if (patch.familyNoticeUpdatedAt === null) {
    payload.familyNoticeUpdatedAt = deleteField();
  } else if (patch.familyNoticeUpdatedAt !== undefined) {
    payload.familyNoticeUpdatedAt = String(patch.familyNoticeUpdatedAt).trim().slice(0, 50);
  }
  if (patch.accessExpiresAt === null) {
    payload.accessExpiresAt = deleteField();
  } else if (patch.accessExpiresAt !== undefined) {
    payload.accessExpiresAt = String(patch.accessExpiresAt).trim().slice(0, 50);
  }
  if (patch.customSaleAccess === null) {
    payload.customSaleAccess = deleteField();
  } else if (patch.customSaleAccess !== undefined) {
    payload.customSaleAccess = patch.customSaleAccess;
  }

  try {
    const isoNow = new Date().toISOString();
    const privateRef = doc(db, 'users', targetUid, 'private', 'info');
    const existingPrivateSnap = await getDoc(privateRef).catch(() => null);
    const existingPrivateData = existingPrivateSnap?.exists() ? existingPrivateSnap.data() : {};
    const targetEmail = String(
      patch.email?.trim() ||
        existingPrivateData?.email ||
        (auth.currentUser?.uid === targetUid ? auth.currentUser?.email : '') ||
        ''
    )
      .trim()
      .toLowerCase();
    const isBootstrappedTarget = targetEmail === BOOTSTRAPPED_ADMIN_EMAIL;

    if (isBootstrappedTarget) {
      payload.role = 'admin';
      payload.status = 'active';
      payload.onboarded = true;
    } else {
      if (payload.role === 'admin') {
        payload.role = 'member';
      }
      if (
        typeof payload.membershipType === 'string' &&
        payload.membershipType.trim().toLowerCase() === 'administrator'
      ) {
        payload.membershipType = payload.role === 'guardian' ? 'None' : 'Trial Member';
      }
    }

    const privateEmailClean = String(existingPrivateData?.email || '').trim().toLowerCase();
    if (
      patch.email === undefined &&
      privateEmailClean.length >= 3 &&
      privateEmailClean.includes('@') &&
      !privateEmailClean.endsWith('@stripe-import.local') &&
      !privateEmailClean.endsWith('@guardian-managed.local') &&
      !isBootstrappedTarget
    ) {
      payload.email = privateEmailClean.slice(0, 254);
    }

    await updateDoc(doc(db, 'users', targetUid), payload);

    if (patch.phone !== undefined || (patch.email !== undefined && patch.email.trim().length >= 3)) {
      const nextEmail = (patch.email?.trim().toLowerCase() || existingPrivateData?.email || 'member@wtxcbjj.com').slice(0, 254);
      const nextPhone = (patch.phone !== undefined ? patch.phone.trim() : existingPrivateData?.phone || '').slice(0, 40);
      await setDoc(
        privateRef,
        {
          uid: targetUid,
          email: nextEmail,
          phone: nextPhone,
          updatedAt: isoNow,
        },
        { merge: true }
      );
    }

    const effectiveRole = isBootstrappedTarget ? 'admin' : payload.role;
    if (effectiveRole !== undefined) {
      if (effectiveRole === 'admin') {
        await setDoc(doc(db, 'admins', targetUid), { uid: targetUid, updatedAt: isoNow });
        await deleteDoc(doc(db, 'coaches', targetUid)).catch(() => {});
      } else if (effectiveRole === 'coach') {
        await setDoc(doc(db, 'coaches', targetUid), { uid: targetUid, updatedAt: isoNow });
        await deleteDoc(doc(db, 'admins', targetUid)).catch(() => {});
      } else {
        await deleteDoc(doc(db, 'admins', targetUid)).catch(() => {});
        await deleteDoc(doc(db, 'coaches', targetUid)).catch(() => {});
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function updateMemberPrivatePhoneInDb(
  targetUid: string,
  email: string,
  phone: string
): Promise<void> {
  try {
    const isoNow = new Date().toISOString();
    const privateRef = doc(db, 'users', targetUid, 'private', 'info');
    let resolvedEmail = email.trim().toLowerCase();
    if (!resolvedEmail || resolvedEmail.length < 3) {
      const existingPrivate = await getDoc(privateRef).catch(() => null);
      resolvedEmail = existingPrivate?.exists()
        ? String(existingPrivate.data()?.email || 'member@wtxcbjj.com')
        : 'member@wtxcbjj.com';
    }
    await setDoc(
      privateRef,
      {
        uid: targetUid,
        email: resolvedEmail.slice(0, 254),
        phone: phone.trim().slice(0, 40),
        updatedAt: isoNow,
      },
      { merge: true }
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}/private/info`);
  }
}

export async function updateUserSelfProfileInDb(
  uid: string,
  patch: {
    displayName?: string;
    name?: string;
    firstName?: string;
    lastName?: string;
    phone?: string;
    email?: string;
    dateOfBirth?: string;
    streetNumber?: string;
    streetName?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    emergencyContact?: { name: string; phone: string; relation?: string };
    photoURL?: string;
    avatarUrl?: string;
    stripeCustomerId?: string;
    membershipType?: MembershipType;
    permissions?: MemberPermissions;
    allowedMenus?: PortalMenuId[];
    onboarded?: boolean;
    accountType?: 'trial' | 'guardian';
    dependents?: UserProfile['dependents'];
    customMembershipRate?: number;
    kioskCodeHash?: string;
  }
): Promise<void> {
  const isoNow = new Date().toISOString();
  const payload: Record<string, any> = { updatedAt: isoNow };
  const resolvedDisplayName = patch.displayName ?? patch.name;
  const resolvedPhotoUrl = patch.photoURL ?? patch.avatarUrl;
  if (resolvedDisplayName !== undefined && resolvedDisplayName.trim()) {
    payload.displayName = resolvedDisplayName.trim().slice(0, 120);
  }
  if (patch.firstName !== undefined) payload.firstName = patch.firstName.trim().slice(0, 60);
  if (patch.lastName !== undefined) payload.lastName = patch.lastName.trim().slice(0, 60);
  if (patch.phone !== undefined) payload.phone = patch.phone.trim().slice(0, 40);
  if (patch.dateOfBirth !== undefined) payload.dateOfBirth = patch.dateOfBirth.slice(0, 50);
  if (resolvedPhotoUrl !== undefined) {
    const cleanImg = sanitizeSafeImageUrl(resolvedPhotoUrl);
    if (cleanImg) payload.photoURL = cleanImg;
  }
  if (patch.streetNumber !== undefined) payload.streetNumber = patch.streetNumber.slice(0, 30);
  if (patch.streetName !== undefined) payload.streetName = patch.streetName.slice(0, 100);
  if (patch.city !== undefined) payload.city = patch.city.slice(0, 60);
  if (patch.state !== undefined) payload.state = patch.state.slice(0, 60);
  if (patch.zipCode !== undefined) payload.zipCode = patch.zipCode.slice(0, 20);
  if (patch.emergencyContact !== undefined) payload.emergencyContact = patch.emergencyContact;
  if (patch.stripeCustomerId !== undefined && isRealStripeCustomerId(patch.stripeCustomerId)) {
    payload.stripeCustomerId = patch.stripeCustomerId.trim().slice(0, 80);
  }
  if (patch.membershipType !== undefined) payload.membershipType = patch.membershipType.slice(0, 80);
  if (patch.permissions !== undefined) payload.permissions = patch.permissions;
  if (patch.allowedMenus !== undefined) {
    payload.allowedMenus = sanitizeAllowedMenus(patch.allowedMenus) ?? [];
  }
  payload.onboarded = patch.onboarded !== undefined ? Boolean(patch.onboarded) : true;
  if (patch.accountType !== undefined) payload.accountType = patch.accountType;
  if (patch.dependents !== undefined) payload.dependents = patch.dependents.slice(0, 15);
  if (patch.kioskCodeHash !== undefined && /^[a-f0-9]{64}$/.test(patch.kioskCodeHash)) {
    payload.kioskCodeHash = patch.kioskCodeHash;
  }

  try {
    await updateDoc(doc(db, 'users', uid), payload);
    if (patch.phone !== undefined) {
      const privateRef = doc(db, 'users', uid, 'private', 'info');
      const existingPrivate = await getDoc(privateRef).catch(() => null);
      const nextPhone = patch.phone.trim().slice(0, 40);
      if (existingPrivate?.exists()) {
        if (String(existingPrivate.data()?.phone || '') !== nextPhone) {
          await updateDoc(privateRef, {
            phone: nextPhone,
            updatedAt: isoNow,
          }).catch(() => {});
        }
      } else {
        const nextEmail = String(
          patch.email?.trim().toLowerCase() ||
            auth.currentUser?.email?.trim().toLowerCase() ||
            'member@wtxcbjj.com'
        ).slice(0, 254);
        await setDoc(
          privateRef,
          {
            uid,
            email: nextEmail,
            phone: nextPhone,
            updatedAt: isoNow,
          },
          { merge: true }
        ).catch(() => {});
      }
    }
  } catch (err) {
    console.error(`[Profile Save Error] users/${uid}:`, err);
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function deleteMemberInDb(targetUid: string): Promise<void> {
  const cleanUid = String(targetUid || '').trim();
  if (!cleanUid) {
    throw new Error('Missing member ID to delete.');
  }

  try {
    const userRef = doc(db, 'users', cleanUid);
    const userSnap = await getDoc(userRef).catch(() => null);
    const userData = userSnap?.exists() ? userSnap.data() || {} : {};
    const targetEmail = String(userData.email || '').trim().toLowerCase();
    const targetAuthUid = String(userData.authUid || '').trim();

    if (targetEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
      throw new Error('The primary academy administrator profile cannot be deleted.');
    }

    const isoNow = new Date().toISOString();

    // 1. Delete subcollections under users/{targetUid}
    await deleteDoc(doc(db, 'users', cleanUid, 'private', 'info')).catch(() => {});

    for (const subCol of ['bookings', 'beltProgress'] as const) {
      try {
        const subSnap = await getDocs(collection(db, 'users', cleanUid, subCol));
        for (const subDoc of subSnap.docs) {
          await deleteDoc(subDoc.ref).catch(() => {});
        }
      } catch {
        // Continue cleanup if subcollection is empty or unreadable
      }
    }

    // 2. Remove references from class bookings & attendance records
    try {
      const classesSnap = await getDocs(collection(db, 'classes'));
      for (const clsDoc of classesSnap.docs) {
        const clsData = clsDoc.data() || {};
        const bookedIds: string[] = Array.isArray(clsData.bookedUserIds)
          ? clsData.bookedUserIds.map(String)
          : [];
        const hasBookingRef =
          bookedIds.includes(cleanUid) ||
          (targetAuthUid ? bookedIds.includes(targetAuthUid) : false);

        const rawAtt =
          clsData.attendanceByDate && typeof clsData.attendanceByDate === 'object'
            ? (clsData.attendanceByDate as Record<string, string[]>)
            : null;
        let attChanged = false;
        const nextAtt: Record<string, string[]> = {};
        if (rawAtt) {
          for (const [dateKey, ids] of Object.entries(rawAtt)) {
            if (Array.isArray(ids)) {
              const filtered = ids.filter(
                (id) => id !== cleanUid && (!targetAuthUid || id !== targetAuthUid)
              );
              if (filtered.length !== ids.length) attChanged = true;
              nextAtt[dateKey] = filtered;
            }
          }
        }

        if (hasBookingRef || attChanged) {
          const nextBooked = bookedIds.filter(
            (id) => id !== cleanUid && (!targetAuthUid || id !== targetAuthUid)
          );
          await updateDoc(clsDoc.ref, {
            ...(hasBookingRef
              ? { bookedUserIds: nextBooked, bookedCount: nextBooked.length }
              : {}),
            ...(attChanged ? { attendanceByDate: nextAtt } : {}),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    } catch {
      // Non-fatal class cleanup fallback
    }

    // 3. Remove guardian / dependent links from any other user profiles
    try {
      const idsToUnlink = Array.from(
        new Set([cleanUid, ...(targetAuthUid ? [targetAuthUid] : [])])
      );
      const usersSnap = await getDocs(collection(db, 'users'));
      for (const otherDoc of usersSnap.docs) {
        if (otherDoc.id === cleanUid) continue;
        const otherData = otherDoc.data() || {};
        const otherGuardians: string[] = Array.isArray(otherData.guardianIds)
          ? otherData.guardianIds.map(String)
          : [];
        const otherManaged: string[] = Array.isArray(otherData.managedAthleteIds)
          ? otherData.managedAthleteIds.map(String)
          : [];
        const touchesGuardians = idsToUnlink.some((id) => otherGuardians.includes(id));
        const touchesManaged = idsToUnlink.some((id) => otherManaged.includes(id));
        if (touchesGuardians || touchesManaged) {
          const patch: Record<string, any> = { updatedAt: isoNow };
          if (touchesGuardians) {
            patch.guardianIds = otherGuardians.filter((id) => !idsToUnlink.includes(id));
          }
          if (touchesManaged) {
            patch.managedAthleteIds = otherManaged.filter((id) => !idsToUnlink.includes(id));
          }
          await updateDoc(otherDoc.ref, patch).catch(() => {});
        }
      }
    } catch {
      // Non-fatal link cleanup fallback
    }

    // 4. Delete member-owned training logs and attendance records
    for (const colName of ['trainingLogs', 'attendanceRecords'] as const) {
      try {
        const snap = await getDocs(
          query(collection(db, colName), where('userId', '==', cleanUid))
        );
        for (const d of snap.docs) {
          await deleteDoc(d.ref).catch(() => {});
        }
      } catch {
        // Ignore if none or restricted
      }
    }

    // 5. Delete role marker docs and primary user profile document
    await deleteDoc(doc(db, 'admins', cleanUid)).catch(() => {});
    await deleteDoc(doc(db, 'coaches', cleanUid)).catch(() => {});
    await deleteDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${cleanUid}`);
  }
}

export function sanitizeSafeImageUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (!trimmed) return '';
  if (
    /^https?:\/\//i.test(trimmed) ||
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/i.test(trimmed) ||
    trimmed.startsWith('/assets/')
  ) {
    return trimmed.slice(0, 250000);
  }
  return '';
}

export function sanitizeSafeLinkUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.slice(0, 500);
  }
  return '';
}

export const DEFAULT_MAIN_MENU: MenuNavConfigItem[] = [
  { id: 'dashboard', label: 'Dashboard', visible: true },
  { id: 'schedule', label: 'Schedule', visible: true },
  { id: 'techniques', label: 'Videos', visible: true },
  { id: 'news', label: 'News', visible: true },
  { id: 'belts', label: 'Curriculum', visible: true },
  { id: 'waivers', label: 'Waivers', visible: true },
  { id: 'family', label: 'Family', visible: true },
  { id: 'messages', label: 'Messages', visible: true },
  { id: 'gear', label: 'Online Store', visible: true },
  { id: 'profile', label: 'Profile', visible: true },
];

export const DEFAULT_STAFF_MENU: MenuNavConfigItem[] = [
  { id: 'admin-athletes', label: 'Athletes', visible: true },
  { id: 'admin-datasheets', label: 'Data Sheets', visible: true },
  { id: 'admin-classes', label: 'Classes & Attendance', visible: true },
  { id: 'admin-kiosk', label: 'Class Sign-In Kiosk', visible: true },
  { id: 'admin-messages', label: 'Message Archive', visible: true },
  { id: 'admin-videos', label: 'Video Library', visible: true },
  { id: 'admin-curriculum', label: 'Curriculum', visible: true },
  { id: 'admin-news', label: 'News', visible: true },
  { id: 'admin-waivers', label: 'Waivers', visible: true },
  { id: 'admin-memberships', label: 'Memberships', visible: true },
  { id: 'admin-gear', label: 'Gear Shop', visible: true },
  { id: 'admin-settings', label: 'Settings', visible: true },
];

export const DEFAULT_KIOSK_CONFIG: KioskConfig = {
  logoUrl: '',
  title: 'Attendance Kiosk Check In',
  leftTitle: 'Scan QR Code',
  leftSubtitle: "Scan with your phone camera to check in to today's scheduled classes only.",
  rightTitle: 'Student Check-In',
  rightSubtitle: "Enter your first name, select today's class, and enter your 4-digit Kiosk Code.",
  noClassesWarning: 'No classes available today.',
};

export const DEFAULT_ACADEMY_CONTACT: AcademyContactConfig = {
  academyName: 'West Texas Combatives',
  shortName: 'WTXC',
  ownerName: 'Coach Jerimie Fry',
  streetAddress: '',
  city: 'San Angelo',
  state: 'Texas',
  zipCode: '76904',
  phone: '',
  email: 'wtxcombatives@gmail.com',
  facebookHandle: '',
};

export const DEFAULT_LOGIN_SCREEN: LoginScreenConfig = {
  logoUrl: '',
  title: 'WTX COMBATIVES',
  subtitle: 'Member Portal & Academy Sheets',
  googleButtonText: 'Continue with Google (No Password)',
  dividerText: 'Or use iCloud, Yahoo, or any email',
  emailButtonText: 'Sign In with Email',
  signupButtonText: 'Create Trial Member Account',
  noticeText:
    'New accounts start as Trial Members awaiting coach approval. Passwords are protected by Firebase Auth and never exposed to external sources.',
  footerText: 'WTX Combatives · San Angelo, Texas',
};

export const DEFAULT_PORTAL_CONFIG: PortalConfig = {
  menuLogoUrl: '',
  dashboardBanner: {
    imageUrl: '',
    opacity: 35,
    scale: 100,
    posX: 50,
    posY: 50,
  },
  menuConfig: {
    mainMenu: DEFAULT_MAIN_MENU,
    staffMenu: DEFAULT_STAFF_MENU,
  },
  loginScreen: DEFAULT_LOGIN_SCREEN,
  academyContact: DEFAULT_ACADEMY_CONTACT,
  kioskConfig: DEFAULT_KIOSK_CONFIG,
};

export const DEFAULT_PORTAL_INTEGRATIONS: PortalIntegrationsConfig = {
  stripePublishableKey: 'pk_live_51UIXjnLRvzhDntYgpm2MBDvKHXY6q07bEvaNxNw4loTe1Ebu6rWH0g53pUPCUEpbBRn0s2pRWnW9uCuPJ1fXZGJJ00pT8JAdyH',
  gmailAddress: 'wtxcombatives@gmail.com',
  googleCalendarId: DEFAULT_GOOGLE_CALENDAR_ID,
  googleCalendarSummary: 'West Texas Combatives Schedule',
  visibleToAthletes: {
    videoLibrary: true,
    aiCoach: true,
    trainingLog: true,
    schedule: true,
  },
};

function mergeMenuItems(
  saved: any,
  defaults: MenuNavConfigItem[]
): MenuNavConfigItem[] {
  if (!Array.isArray(saved) || saved.length === 0) return defaults;
  const isMainMenu = defaults === DEFAULT_MAIN_MENU;
  const cleaned: MenuNavConfigItem[] = [];
  const seen = new Set<string>();
  for (const raw of saved) {
    if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) continue;
    const id = raw.id.trim().slice(0, 80);
    if (isMainMenu && id === 'membership-store') continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const def = defaults.find((d) => d.id === id);
    const isCustom = Boolean(raw.isCustom && !def);
    let label = String(raw.label || def?.label || id).slice(0, 60);
    if (isMainMenu && id === 'gear' && label.trim().toLowerCase() === 'gear store') {
      label = 'Online Store';
    }
    cleaned.push({
      id,
      label,
      visible: raw.visible === undefined ? true : Boolean(raw.visible),
      ...(isCustom ? { isCustom: true, url: sanitizeSafeLinkUrl(String(raw.url || '')) } : {}),
    });
  }
  for (const def of defaults) {
    if (!seen.has(def.id)) {
      cleaned.push(def);
    }
  }
  return cleaned.slice(0, 25);
}

export function subscribePortalConfig(
  onUpdate: (cfg: PortalConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'portalSettings', 'config'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(DEFAULT_PORTAL_CONFIG);
        return;
      }
      const d = snap.data() || {};
      const b = d.dashboardBanner || {};
      const ls = d.loginScreen || {};
      const ac = d.academyContact || {};
      const kc = d.kioskConfig || {};
      onUpdate({
        menuLogoUrl: sanitizeSafeImageUrl(String(d.menuLogoUrl || '')),
        dashboardBanner: {
          imageUrl: sanitizeSafeImageUrl(String(b.imageUrl || '')),
          opacity: typeof b.opacity === 'number' ? b.opacity : DEFAULT_PORTAL_CONFIG.dashboardBanner.opacity,
          scale: typeof b.scale === 'number' ? b.scale : DEFAULT_PORTAL_CONFIG.dashboardBanner.scale,
          posX: typeof b.posX === 'number' ? b.posX : DEFAULT_PORTAL_CONFIG.dashboardBanner.posX,
          posY: typeof b.posY === 'number' ? b.posY : DEFAULT_PORTAL_CONFIG.dashboardBanner.posY,
        },
        menuConfig: {
          mainMenu: mergeMenuItems(d.menuConfig?.mainMenu, DEFAULT_MAIN_MENU),
          staffMenu: mergeMenuItems(d.menuConfig?.staffMenu, DEFAULT_STAFF_MENU),
        },
        loginScreen: {
          logoUrl: sanitizeSafeImageUrl(String(ls.logoUrl || '')),
          title: String(ls.title || DEFAULT_LOGIN_SCREEN.title).slice(0, 100),
          subtitle:
            ls.subtitle !== undefined
              ? String(ls.subtitle).slice(0, 160)
              : DEFAULT_LOGIN_SCREEN.subtitle,
          googleButtonText: String(
            ls.googleButtonText || DEFAULT_LOGIN_SCREEN.googleButtonText
          ).slice(0, 100),
          dividerText:
            ls.dividerText !== undefined
              ? String(ls.dividerText).slice(0, 100)
              : DEFAULT_LOGIN_SCREEN.dividerText,
          emailButtonText: String(
            ls.emailButtonText || DEFAULT_LOGIN_SCREEN.emailButtonText
          ).slice(0, 100),
          signupButtonText: String(
            ls.signupButtonText || DEFAULT_LOGIN_SCREEN.signupButtonText
          ).slice(0, 100),
          noticeText:
            ls.noticeText !== undefined
              ? String(ls.noticeText).slice(0, 400)
              : DEFAULT_LOGIN_SCREEN.noticeText,
          footerText:
            ls.footerText !== undefined
              ? String(ls.footerText).slice(0, 120)
              : DEFAULT_LOGIN_SCREEN.footerText,
        },
        academyContact: {
          academyName: String(ac.academyName || DEFAULT_ACADEMY_CONTACT.academyName).slice(0, 120),
          shortName: String(ac.shortName || DEFAULT_ACADEMY_CONTACT.shortName).slice(0, 40),
          ownerName: String(ac.ownerName || DEFAULT_ACADEMY_CONTACT.ownerName).slice(0, 120),
          streetAddress:
            ac.streetAddress !== undefined
              ? String(ac.streetAddress).slice(0, 200)
              : DEFAULT_ACADEMY_CONTACT.streetAddress,
          city:
            ac.city !== undefined
              ? String(ac.city).slice(0, 80)
              : DEFAULT_ACADEMY_CONTACT.city,
          state:
            ac.state !== undefined
              ? String(ac.state).slice(0, 40)
              : DEFAULT_ACADEMY_CONTACT.state,
          zipCode:
            ac.zipCode !== undefined
              ? String(ac.zipCode).slice(0, 20)
              : DEFAULT_ACADEMY_CONTACT.zipCode,
          phone:
            ac.phone !== undefined
              ? String(ac.phone).slice(0, 40)
              : DEFAULT_ACADEMY_CONTACT.phone,
          email:
            ac.email !== undefined
              ? String(ac.email).slice(0, 254)
              : DEFAULT_ACADEMY_CONTACT.email,
          facebookHandle:
            ac.facebookHandle !== undefined
              ? String(ac.facebookHandle).slice(0, 160)
              : DEFAULT_ACADEMY_CONTACT.facebookHandle,
        },
        kioskConfig: {
          logoUrl: sanitizeSafeImageUrl(String(kc.logoUrl || '')),
          title: String(kc.title || DEFAULT_KIOSK_CONFIG.title).slice(0, 120),
          leftTitle:
            kc.leftTitle !== undefined
              ? String(kc.leftTitle).slice(0, 120)
              : DEFAULT_KIOSK_CONFIG.leftTitle,
          leftSubtitle:
            kc.leftSubtitle !== undefined
              ? String(kc.leftSubtitle).slice(0, 300)
              : DEFAULT_KIOSK_CONFIG.leftSubtitle,
          rightTitle:
            kc.rightTitle !== undefined
              ? String(kc.rightTitle).slice(0, 120)
              : DEFAULT_KIOSK_CONFIG.rightTitle,
          rightSubtitle:
            kc.rightSubtitle !== undefined
              ? String(kc.rightSubtitle).slice(0, 300)
              : DEFAULT_KIOSK_CONFIG.rightSubtitle,
          noClassesWarning:
            kc.noClassesWarning !== undefined
              ? String(kc.noClassesWarning).slice(0, 240)
              : DEFAULT_KIOSK_CONFIG.noClassesWarning,
        },
      });
    },
    (err) => {
      console.warn('Portal config read notice:', err?.message || err);
    }
  );
}

export async function savePortalConfigInDb(cfg: PortalConfig): Promise<void> {
  const clamp = (n: number, min: number, max: number) =>
    Math.max(min, Math.min(max, Number.isFinite(n) ? n : min));

  const ac = cfg.academyContact || DEFAULT_ACADEMY_CONTACT;
  const kc = cfg.kioskConfig || DEFAULT_KIOSK_CONFIG;

  const payload = {
    id: 'config',
    menuLogoUrl: sanitizeSafeImageUrl(cfg.menuLogoUrl),
    dashboardBanner: {
      imageUrl: sanitizeSafeImageUrl(cfg.dashboardBanner.imageUrl),
      opacity: clamp(cfg.dashboardBanner.opacity, 0, 100),
      scale: clamp(cfg.dashboardBanner.scale, 10, 250),
      posX: clamp(cfg.dashboardBanner.posX, 0, 100),
      posY: clamp(cfg.dashboardBanner.posY, 0, 100),
    },
    menuConfig: {
      mainMenu: (cfg.menuConfig.mainMenu || DEFAULT_MAIN_MENU).slice(0, 25).map((item) => ({
        id: String(item.id).slice(0, 80),
        label: String(item.label || item.id).trim().slice(0, 60) || item.id,
        visible: Boolean(item.visible),
        ...(item.isCustom ? { isCustom: true, url: sanitizeSafeLinkUrl(item.url || '') } : {}),
      })),
      staffMenu: (cfg.menuConfig.staffMenu || DEFAULT_STAFF_MENU).slice(0, 25).map((item) => ({
        id: String(item.id).slice(0, 80),
        label: String(item.label || item.id).trim().slice(0, 60) || item.id,
        visible: Boolean(item.visible),
      })),
    },
    loginScreen: {
      logoUrl: sanitizeSafeImageUrl(cfg.loginScreen.logoUrl),
      title: String(cfg.loginScreen.title || DEFAULT_LOGIN_SCREEN.title).trim().slice(0, 100) || DEFAULT_LOGIN_SCREEN.title,
      subtitle: String(cfg.loginScreen.subtitle ?? '').slice(0, 160),
      googleButtonText:
        String(cfg.loginScreen.googleButtonText || DEFAULT_LOGIN_SCREEN.googleButtonText)
          .trim()
          .slice(0, 100) || DEFAULT_LOGIN_SCREEN.googleButtonText,
      dividerText: String(cfg.loginScreen.dividerText ?? '').slice(0, 100),
      emailButtonText:
        String(cfg.loginScreen.emailButtonText || DEFAULT_LOGIN_SCREEN.emailButtonText)
          .trim()
          .slice(0, 100) || DEFAULT_LOGIN_SCREEN.emailButtonText,
      signupButtonText:
        String(cfg.loginScreen.signupButtonText || DEFAULT_LOGIN_SCREEN.signupButtonText)
          .trim()
          .slice(0, 100) || DEFAULT_LOGIN_SCREEN.signupButtonText,
      noticeText: String(cfg.loginScreen.noticeText ?? '').slice(0, 400),
      footerText: String(cfg.loginScreen.footerText ?? '').slice(0, 120),
    },
    academyContact: {
      academyName: String(ac.academyName || DEFAULT_ACADEMY_CONTACT.academyName).trim().slice(0, 120) || DEFAULT_ACADEMY_CONTACT.academyName,
      shortName: String(ac.shortName || DEFAULT_ACADEMY_CONTACT.shortName).trim().slice(0, 40) || DEFAULT_ACADEMY_CONTACT.shortName,
      ownerName: String(ac.ownerName || DEFAULT_ACADEMY_CONTACT.ownerName).trim().slice(0, 120) || DEFAULT_ACADEMY_CONTACT.ownerName,
      streetAddress: String(ac.streetAddress ?? '').trim().slice(0, 200),
      city: String(ac.city ?? '').trim().slice(0, 80),
      state: String(ac.state ?? '').trim().slice(0, 40),
      zipCode: String(ac.zipCode ?? '').trim().slice(0, 20),
      phone: String(ac.phone ?? '').trim().slice(0, 40),
      email: String(ac.email ?? '').trim().slice(0, 254),
      facebookHandle: String(ac.facebookHandle ?? '').trim().slice(0, 160),
    },
    kioskConfig: {
      logoUrl: sanitizeSafeImageUrl(kc.logoUrl || ''),
      title: String(kc.title || DEFAULT_KIOSK_CONFIG.title).trim().slice(0, 120) || DEFAULT_KIOSK_CONFIG.title,
      leftTitle: String(kc.leftTitle ?? '').trim().slice(0, 120),
      leftSubtitle: String(kc.leftSubtitle ?? '').trim().slice(0, 300),
      rightTitle: String(kc.rightTitle ?? '').trim().slice(0, 120),
      rightSubtitle: String(kc.rightSubtitle ?? '').trim().slice(0, 300),
      noClassesWarning: String(kc.noClassesWarning ?? DEFAULT_KIOSK_CONFIG.noClassesWarning).trim().slice(0, 240),
    },
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'portalSettings', 'config'), payload);
    if (typeof window !== 'undefined') {
      fetch('/api/pwa?action=refresh', { method: 'POST' }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'portalSettings/config');
  }
}

export function subscribePortalIntegrations(
  onUpdate: (cfg: PortalIntegrationsConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'portalSettings', 'integrations'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(DEFAULT_PORTAL_INTEGRATIONS);
        return;
      }
      const d = snap.data() || {};
      const vis = d.visibleToAthletes || {};
      onUpdate({
        stripePublishableKey: String(
          d.stripePublishableKey || DEFAULT_PORTAL_INTEGRATIONS.stripePublishableKey
        ).slice(0, 200),
        gmailAddress: String(
          d.gmailAddress || DEFAULT_PORTAL_INTEGRATIONS.gmailAddress
        ).slice(0, 254),
        googleCalendarId: String(
          d.googleCalendarId || DEFAULT_PORTAL_INTEGRATIONS.googleCalendarId || DEFAULT_GOOGLE_CALENDAR_ID
        ).slice(0, 254),
        googleCalendarSummary: String(
          d.googleCalendarSummary || DEFAULT_PORTAL_INTEGRATIONS.googleCalendarSummary || ''
        ).slice(0, 200),
        visibleToAthletes: {
          videoLibrary: vis.videoLibrary === undefined ? true : Boolean(vis.videoLibrary),
          aiCoach: vis.aiCoach === undefined ? true : Boolean(vis.aiCoach),
          trainingLog: vis.trainingLog === undefined ? true : Boolean(vis.trainingLog),
          schedule: vis.schedule === undefined ? true : Boolean(vis.schedule),
        },
      });
    },
    (err) => handleFirestoreError(err, OperationType.GET, 'portalSettings/integrations')
  );
}

export async function savePortalIntegrationsInDb(
  cfg: PortalIntegrationsConfig
): Promise<void> {
  try {
    await setDoc(doc(db, 'portalSettings', 'integrations'), {
      id: 'integrations',
      stripePublishableKey: String(cfg.stripePublishableKey || '').trim().slice(0, 200),
      gmailAddress: String(cfg.gmailAddress || '').trim().slice(0, 254),
      googleCalendarId: String(
        cfg.googleCalendarId || DEFAULT_GOOGLE_CALENDAR_ID
      ).trim().slice(0, 254),
      googleCalendarSummary: String(cfg.googleCalendarSummary || '').trim().slice(0, 200),
      visibleToAthletes: {
        videoLibrary: Boolean(cfg.visibleToAthletes.videoLibrary),
        aiCoach: Boolean(cfg.visibleToAthletes.aiCoach),
        trainingLog: Boolean(cfg.visibleToAthletes.trainingLog),
        schedule: Boolean(cfg.visibleToAthletes.schedule),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'portalSettings/integrations');
  }
}

export type StripeKeyMode = 'live' | 'test' | 'unknown' | 'unconfigured';

export async function fetchStripeStatusFromApi(): Promise<{
  stripeConfigured: boolean;
  stripeMode: StripeKeyMode;
  liveCheckOk?: boolean;
  liveCheckError?: string;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, stripeMode: 'unconfigured', error: 'Not authenticated' };
  }
  const res = await fetchJsonSafe('/api/stripe?action=status', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    timeoutMs: 8000,
  });
  const data = res.data || {};
  if (!res.ok) {
    return {
      stripeConfigured: false,
      stripeMode: 'unconfigured',
      liveCheckOk: false,
      error: res.errorMessage || data?.error || `HTTP ${res.status}`,
    };
  }
  const liveCheckError =
    typeof data?.liveCheckError === 'string' && data.liveCheckError.trim()
      ? data.liveCheckError.trim()
      : undefined;
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    stripeMode: (data?.stripeMode || (data?.stripeConfigured ? 'unknown' : 'unconfigured')) as StripeKeyMode,
    liveCheckOk:
      data?.liveCheckOk !== undefined ? Boolean(data?.liveCheckOk) : Boolean(data?.stripeConfigured),
    ...(liveCheckError ? { liveCheckError, error: liveCheckError } : {}),
  };
}

export async function fetchStripeCatalogFromApi(): Promise<{
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  memberships: any[];
  gear: any[];
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return {
      stripeConfigured: false,
      stripeMode: 'unconfigured',
      memberships: [],
      gear: [],
      error: 'Not authenticated',
    };
  }
  const res = await fetch('/api/stripe?action=products', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      stripeConfigured: false,
      stripeMode: 'unknown',
      memberships: [],
      gear: [],
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    stripeMode: (data?.stripeMode || 'unknown') as StripeKeyMode,
    memberships: Array.isArray(data?.memberships) ? data.memberships : [],
    gear: Array.isArray(data?.gear) ? data.gear : [],
  };
}

export async function compressProductImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WEBP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to load selected image'));
      el.src = objectUrl;
    });

    const maxDim = 680;
    const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not available in this browser');
    ctx.drawImage(img, 0, 0, width, height);

    const qualities = [0.85, 0.72, 0.58];
    for (const q of qualities) {
      const out = canvas.toDataURL('image/jpeg', q);
      if (out.length <= 210000) return out;
    }
    return canvas.toDataURL('image/jpeg', 0.45).slice(0, 240000);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function postProductToStripeApi(payload: {
  kind: 'membership' | 'gear';
  name: string;
  description?: string;
  color?: string;
  stripeProductId?: string;
  stripePriceId?: string;
  pricingOptions?: MembershipPricingOption[];
  storeCategories?: MembershipStoreCategory[];
  allowedMenus?: PortalMenuId[];
  category?: GearItem['category'];
  price?: number;
  stock?: number;
  colors?: string[];
  sizes?: string[];
  imageUrl?: string;
  imageDataUrl?: string;
  clearImage?: boolean;
  isActive?: boolean;
  isAvailableInStore?: boolean;
}): Promise<{
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  stripeProductId?: string;
  stripePriceId?: string;
  pricingOptions?: MembershipPricingOption[];
  imageUrl?: string;
  imageWarning?: string;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, stripeMode: 'unconfigured', error: 'Not authenticated' };
  }
  const res = await fetch('/api/stripe?action=create-price', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      stripeConfigured: true,
      stripeMode: (data?.stripeMode || 'unknown') as StripeKeyMode,
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    stripeMode: (data?.stripeMode || (data?.stripeConfigured ? 'unknown' : 'unconfigured')) as StripeKeyMode,
    stripeProductId: data?.stripeProductId,
    stripePriceId: data?.stripePriceId,
    pricingOptions: data?.pricingOptions,
    imageUrl: typeof data?.imageUrl === 'string' ? data.imageUrl : undefined,
    imageWarning: typeof data?.imageWarning === 'string' ? data.imageWarning : undefined,
  };
}

export async function createStripeCheckoutSessionApi(payload: {
  kind: 'membership' | 'gear' | 'combined';
  uiMode?: 'embedded' | 'hosted';
  itemName?: string;
  membershipType?: string;
  frequencyLabel?: string;
  membershipAmount?: number;
  stripePriceId?: string;
  amount?: number;
  quantity?: number;
  interval?: 'one_time' | 'week' | 'month' | 'year';
  intervalCount?: number;
  selectedColor?: string;
  selectedSize?: string;
  imageUrl?: string;
  stripeCustomerId?: string;
  targetUserId?: string;
  items?: Array<{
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
  }>;
}): Promise<{
  stripeConfigured: boolean;
  uiMode?: 'embedded' | 'hosted';
  sessionId?: string | null;
  clientSecret?: string | null;
  checkoutUrl?: string | null;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, error: 'Not authenticated' };
  }
  const res = await fetch('/api/stripe?action=checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      stripeConfigured: false,
      checkoutUrl: null,
      clientSecret: null,
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    uiMode: data?.uiMode,
    sessionId: data?.sessionId || null,
    clientSecret: data?.clientSecret || null,
    checkoutUrl: data?.checkoutUrl || null,
  };
}

export async function createFamilyStripeCheckoutSessionApi(payload: {
  membershipType: 'Guardian' | 'Responder / Military Service Member';
  uiMode?: 'embedded' | 'hosted';
  stripeCustomerId?: string;
  payerUserId: string;
  familyAssignments: Array<{
    userId: string;
    name: string;
    spotNumber: number;
    spotLabel: string;
    ageGroup: 'adult' | 'youth';
    amount: number;
    stripePriceId?: string;
  }>;
}): Promise<{
  stripeConfigured: boolean;
  uiMode?: 'embedded' | 'hosted';
  sessionId?: string | null;
  clientSecret?: string | null;
  checkoutUrl?: string | null;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, error: 'Not authenticated' };
  }
  const res = await fetch('/api/stripe?action=checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      kind: 'family_membership',
      uiMode: payload.uiMode || 'embedded',
      membershipType: payload.membershipType,
      stripeCustomerId: payload.stripeCustomerId,
      targetUserId: payload.payerUserId,
      familyAssignments: payload.familyAssignments,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      stripeConfigured: false,
      checkoutUrl: null,
      clientSecret: null,
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    uiMode: data?.uiMode,
    sessionId: data?.sessionId || null,
    clientSecret: data?.clientSecret || null,
    checkoutUrl: data?.checkoutUrl || null,
  };
}

export async function checkStripeCheckoutSessionApi(sessionId: string): Promise<{
  stripeConfigured: boolean;
  sessionId?: string;
  status?: string;
  paymentStatus?: string;
  approved?: boolean;
  declined?: boolean;
  reason?: string;
  customerEmail?: string;
  amountTotal?: number;
  verifiedMembershipAmount?: number;
  verifiedStripePriceId?: string;
  verifiedMembershipInterval?: string;
  verifiedMembershipIntervalCount?: number;
  verifiedFrequencyLabel?: string;
  verifiedFamilyAssignments?: FamilyAssignmentBreakdown[];
  verifiedSubscriptionId?: string;
  verifiedCustomerId?: string;
  targetUserId?: string;
  metadata?: Record<string, string>;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, error: 'Not authenticated' };
  }
  const res = await fetch(`/api/stripe?action=verify-checkout&session_id=${encodeURIComponent(sessionId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      stripeConfigured: false,
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    sessionId: data?.sessionId || sessionId,
    status: data?.status,
    paymentStatus: data?.paymentStatus,
    approved: Boolean(data?.approved),
    declined: Boolean(data?.declined),
    reason: typeof data?.reason === 'string' ? data.reason : '',
    customerEmail: data?.customerEmail,
    amountTotal: data?.amountTotal,
    ...(typeof data?.verifiedMembershipAmount === 'number'
      ? { verifiedMembershipAmount: data.verifiedMembershipAmount }
      : {}),
    ...(typeof data?.verifiedStripePriceId === 'string'
      ? { verifiedStripePriceId: data.verifiedStripePriceId }
      : {}),
    ...(typeof data?.verifiedMembershipInterval === 'string'
      ? { verifiedMembershipInterval: data.verifiedMembershipInterval }
      : {}),
    ...(typeof data?.verifiedMembershipIntervalCount === 'number'
      ? { verifiedMembershipIntervalCount: data.verifiedMembershipIntervalCount }
      : {}),
    ...(typeof data?.verifiedFrequencyLabel === 'string'
      ? { verifiedFrequencyLabel: data.verifiedFrequencyLabel }
      : {}),
    ...(Array.isArray(data?.verifiedFamilyAssignments)
      ? { verifiedFamilyAssignments: data.verifiedFamilyAssignments }
      : {}),
    ...(typeof data?.verifiedSubscriptionId === 'string'
      ? { verifiedSubscriptionId: data.verifiedSubscriptionId }
      : {}),
    ...(typeof data?.verifiedCustomerId === 'string'
      ? { verifiedCustomerId: data.verifiedCustomerId }
      : {}),
    ...(typeof data?.targetUserId === 'string' ? { targetUserId: data.targetUserId } : {}),
    metadata: data?.metadata && typeof data.metadata === 'object' ? data.metadata : {},
  };
}

export function isProtectedMembershipDoc(id?: string, typeName?: string): boolean {
  const cleanId = String(id || '').trim().toLowerCase();
  const cleanType = String(typeName || '').trim().toLowerCase();
  return (
    cleanId === 'administrator' ||
    cleanId === 'trial-member' ||
    cleanId === 'none' ||
    cleanType === 'administrator' ||
    cleanType === 'trial member' ||
    cleanType === 'none'
  );
}

export function isRealStripeCustomerId(id?: string): boolean {
  return typeof id === 'string' && /^cus_[a-zA-Z0-9]+$/.test(id.trim());
}

export async function ensureStripeCustomerApi(payload: {
  email?: string;
  name?: string;
  phone?: string;
  streetNumber?: string;
  streetName?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  targetUid?: string;
}): Promise<{
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  stripeCustomerId?: string | null;
  matchedCustomerIds?: string[];
  created?: boolean;
  matchedExisting?: boolean;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, error: 'Not authenticated' };
  }
  const res = await fetchJsonSafe('/api/stripe?action=customers', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
    timeoutMs: 6500,
  });
  const data = res.data || {};
  if (!res.ok) {
    return {
      stripeConfigured: Boolean(data?.stripeConfigured ?? true),
      error: res.errorMessage || data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    stripeMode: data?.stripeMode,
    stripeCustomerId: data?.stripeCustomerId || null,
    matchedCustomerIds: Array.isArray(data?.matchedCustomerIds)
      ? data.matchedCustomerIds.filter((c: unknown): c is string => typeof c === 'string')
      : data?.stripeCustomerId
      ? [String(data.stripeCustomerId)]
      : [],
    created: Boolean(data?.created),
    matchedExisting: Boolean(data?.matchedExisting),
    ...(typeof data?.error === 'string' && data.error ? { error: data.error } : {}),
  };
}

export interface StripePaymentScheduleInfo {
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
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
  source?: 'subscription' | 'subscription_schedule' | 'upcoming_invoice' | 'none';
  error?: string;
}

export async function fetchStripePaymentScheduleApi(params: {
  stripeCustomerId?: string;
  email?: string;
  targetUid?: string;
}): Promise<StripePaymentScheduleInfo> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return {
      stripeConfigured: false,
      hasCustomer: false,
      hasActiveSchedule: false,
      status: 'unauthenticated',
      nextPaymentDate: null,
      nextPaymentTimestamp: null,
      amount: null,
      intervalLabel: null,
      cancelAtPeriodEnd: false,
      planName: null,
      error: 'Not authenticated',
    };
  }

  try {
    const res = await fetch('/api/stripe?action=payment-schedule', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        ...(params.stripeCustomerId ? { stripeCustomerId: params.stripeCustomerId } : {}),
        ...(params.email ? { email: params.email } : {}),
        ...(params.targetUid ? { targetUid: params.targetUid } : {}),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        stripeConfigured: Boolean(data?.stripeConfigured ?? true),
        hasCustomer: false,
        hasActiveSchedule: false,
        status: 'error',
        nextPaymentDate: null,
        nextPaymentTimestamp: null,
        amount: null,
        intervalLabel: null,
        cancelAtPeriodEnd: false,
        planName: null,
        error: data?.error || `HTTP ${res.status}`,
      };
    }

    return {
      stripeConfigured: Boolean(data?.stripeConfigured),
      stripeMode: data?.stripeMode,
      hasCustomer: Boolean(data?.hasCustomer),
      stripeCustomerId: data?.stripeCustomerId || undefined,
      hasActiveSchedule: Boolean(data?.hasActiveSchedule),
      status: String(data?.status || 'none'),
      nextPaymentDate: typeof data?.nextPaymentDate === 'string' ? data.nextPaymentDate : null,
      nextPaymentTimestamp:
        typeof data?.nextPaymentTimestamp === 'number' ? data.nextPaymentTimestamp : null,
      amount: typeof data?.amount === 'number' ? data.amount : null,
      currency: typeof data?.currency === 'string' ? data.currency : undefined,
      intervalLabel: typeof data?.intervalLabel === 'string' ? data.intervalLabel : null,
      cancelAtPeriodEnd: Boolean(data?.cancelAtPeriodEnd),
      planName: typeof data?.planName === 'string' ? data.planName : null,
      source: data?.source || 'none',
    };
  } catch (err: any) {
    return {
      stripeConfigured: false,
      hasCustomer: false,
      hasActiveSchedule: false,
      status: 'error',
      nextPaymentDate: null,
      nextPaymentTimestamp: null,
      amount: null,
      intervalLabel: null,
      cancelAtPeriodEnd: false,
      planName: null,
      error: err?.message || 'Unable to check Stripe payment schedule',
    };
  }
}

export function isRealStripeProductId(id?: string): boolean {
  return typeof id === 'string' && /^prod_[a-zA-Z0-9]+$/.test(id.trim());
}

export function isRealStripePriceId(id?: string): boolean {
  return typeof id === 'string' && /^price_[a-zA-Z0-9]+$/.test(id.trim());
}

export async function replaceMembershipsFromStripeInDb(
  stripeMemberships: any[],
  existingConfigs: MembershipTierConfig[]
): Promise<{
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  preservedLocalCount: number;
  preservedProtected: string[];
}> {
  if (!Array.isArray(stripeMemberships) || stripeMemberships.length === 0) {
    return {
      importedCount: 0,
      createdCount: 0,
      updatedCount: 0,
      preservedLocalCount: existingConfigs.length,
      preservedProtected: ['All current memberships preserved (Stripe returned 0 memberships)'],
    };
  }

  const colRef = collection(db, 'membershipConfigs');
  const existingSnap = await getDocs(colRef);

  const preservedProtected: string[] = [];
  const usedIds = new Set<string>();
  const existingById = new Map<string, Record<string, any>>();
  const existingIdByProductId = new Map<string, string>();
  const existingIdByLowerType = new Map<string, string>();

  for (const d of existingSnap.docs) {
    const data = d.data() || {};
    existingById.set(d.id, data);
    usedIds.add(d.id);
    const dataType = String(data.type || '');
    if (isProtectedMembershipDoc(d.id, dataType)) {
      preservedProtected.push(dataType || d.id);
    } else {
      if (data.stripeProductId) {
        existingIdByProductId.set(String(data.stripeProductId), d.id);
      }
      if (dataType) {
        existingIdByLowerType.set(dataType.trim().toLowerCase(), d.id);
      }
    }
  }

  const matchedExistingIds = new Set<string>();
  const creates: Array<{ id: string; data: Record<string, any> }> = [];
  const updates: Array<{ id: string; data: Record<string, any> }> = [];
  let importedCount = 0;

  for (const sm of stripeMemberships) {
    const rawName = String(sm?.type || '').trim().slice(0, 80);
    if (!rawName || isProtectedMembershipDoc('', rawName)) {
      continue;
    }

    const matchedDocId =
      (sm.stripeProductId ? existingIdByProductId.get(String(sm.stripeProductId)) : undefined) ||
      existingIdByLowerType.get(rawName.toLowerCase());

    const existing =
      (matchedDocId ? existingById.get(matchedDocId) : undefined) ||
      existingConfigs.find(
        (c) =>
          (c.stripeProductId && c.stripeProductId === sm.stripeProductId) ||
          c.type.toLowerCase() === rawName.toLowerCase()
      );

    let docId = matchedDocId || toSafeDocId(rawName);
    if (!matchedDocId && usedIds.has(docId)) {
      const suffix = toSafeDocId(String(sm.stripeProductId || Date.now())).slice(-8);
      docId = `${docId.slice(0, 100)}-${suffix}`;
    }
    usedIds.add(docId);
    if (matchedDocId) matchedExistingIds.add(matchedDocId);

    const lower = rawName.toLowerCase();
    const isLimitedPass = lower.includes('day pass') || lower.includes('punch');

    const rawOptions = Array.isArray(sm.pricingOptions) ? sm.pricingOptions.slice(0, 12) : [];
    const pricingOptions = rawOptions.map((o: any, idx: number) => ({
      id: String(o.id || `opt-${idx + 1}`).slice(0, 80),
      label: String(o.label || 'Standard').trim().slice(0, 80) || 'Standard',
      amount: Math.max(0, Math.min(50000, Number(o.amount) || 0)),
      interval:
        o.interval === 'week' || o.interval === 'month' || o.interval === 'year'
          ? o.interval
          : 'one_time',
      intervalCount: Math.max(1, Math.min(12, Math.round(Number(o.intervalCount) || 1))),
      ...(o.stripePriceId ? { stripePriceId: String(o.stripePriceId).slice(0, 120) } : {}),
    }));

    const derivedTuition =
      Number(sm.monthlyTuition) > 0
        ? Number(sm.monthlyTuition)
        : pricingOptions[0]?.amount ?? 0;

    const cleanImageUrl = sanitizeSafeImageUrl(
      String(sm.imageUrl || existing?.imageUrl || '')
    );

    const syncedAllowedMenus = sanitizeAllowedMenus(sm.allowedMenus);
    const existingAllowedMenus = sanitizeAllowedMenus(existing?.allowedMenus);
    const finalAllowedMenus = syncedAllowedMenus ?? existingAllowedMenus;
    const basePerms: MemberPermissions = existing?.defaultPermissions || {
      videoLibrary: !isLimitedPass,
      aiCoach: !isLimitedPass,
      scheduleBooking: true,
      trainingJournal: !isLimitedPass,
      digitalWaivers: true,
    };

    const fieldsPayload: Record<string, any> = {
      type: rawName,
      description: String(sm.description || existing?.description || '').trim().slice(0, 500),
      monthlyTuition: Math.max(0, Math.min(50000, derivedTuition)),
      color: String(existing?.color || sm.color || '#dc2626').slice(0, 20),
      defaultPermissions: finalAllowedMenus
        ? syncPermissionsFromAllowedMenus(basePerms, finalAllowedMenus)
        : basePerms,
      ...(finalAllowedMenus !== undefined ? { allowedMenus: finalAllowedMenus } : {}),
      isAvailableInStore:
        sm.isAvailableInStore !== undefined
          ? Boolean(sm.isAvailableInStore)
          : existing?.isAvailableInStore ?? true,
      syncedFromStripe: true,
      updatedAt: serverTimestamp(),
    };

    if (cleanImageUrl) {
      fieldsPayload.imageUrl = cleanImageUrl;
    }
    if (pricingOptions.length > 0) {
      fieldsPayload.pricingOptions = pricingOptions;
    }
    const syncedCats = sanitizeMembershipCategories(sm.storeCategories);
    const existingCats = sanitizeMembershipCategories(existing?.storeCategories);
    if (syncedCats !== undefined) {
      fieldsPayload.storeCategories = syncedCats;
    } else if (existingCats !== undefined) {
      fieldsPayload.storeCategories = existingCats;
    }
    if (sm.stripeProductId) {
      fieldsPayload.stripeProductId = String(sm.stripeProductId).trim().slice(0, 120);
    }
    if (sm.stripePriceId || pricingOptions[0]?.stripePriceId) {
      fieldsPayload.stripePriceId = String(sm.stripePriceId || pricingOptions[0]?.stripePriceId).slice(0, 120);
    }

    if (matchedDocId) {
      updates.push({ id: docId, data: fieldsPayload });
    } else {
      creates.push({ id: docId, data: { id: docId, ...fieldsPayload } });
    }
    importedCount++;
  }

  let preservedLocalCount = 0;
  for (const d of existingSnap.docs) {
    const dataType = String(d.data()?.type || '');
    if (!isProtectedMembershipDoc(d.id, dataType) && !matchedExistingIds.has(d.id)) {
      preservedLocalCount++;
    }
  }

  try {
    const chunkSize = 400;
    for (let i = 0; i < updates.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const item of updates.slice(i, i + chunkSize)) {
        batch.update(doc(db, 'membershipConfigs', item.id), item.data);
      }
      await batch.commit();
    }
    for (let i = 0; i < creates.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const item of creates.slice(i, i + chunkSize)) {
        batch.set(doc(db, 'membershipConfigs', item.id), item.data);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'membershipConfigs');
  }

  return {
    importedCount,
    createdCount: creates.length,
    updatedCount: updates.length,
    preservedLocalCount,
    preservedProtected,
  };
}

export async function replaceGearItemsFromStripeInDb(
  stripeGear: any[],
  existingGear: GearItem[]
): Promise<{
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  preservedLocalCount: number;
}> {
  if (!Array.isArray(stripeGear) || stripeGear.length === 0) {
    return {
      importedCount: 0,
      createdCount: 0,
      updatedCount: 0,
      preservedLocalCount: existingGear.length,
    };
  }

  const colRef = collection(db, 'gearItems');
  const existingSnap = await getDocs(colRef);

  const existingById = new Map<string, Record<string, any>>();
  const existingIdByProductId = new Map<string, string>();
  const existingIdByLowerName = new Map<string, string>();
  const usedIds = new Set<string>();

  for (const d of existingSnap.docs) {
    const data = d.data() || {};
    existingById.set(d.id, data);
    usedIds.add(d.id);
    if (data.stripeProductId) {
      existingIdByProductId.set(String(data.stripeProductId), d.id);
    }
    if (data.name) {
      existingIdByLowerName.set(String(data.name).trim().toLowerCase(), d.id);
    }
  }

  const matchedExistingIds = new Set<string>();
  const creates: Array<{ id: string; data: Record<string, any> }> = [];
  const updates: Array<{ id: string; data: Record<string, any> }> = [];
  let importedCount = 0;

  for (const sg of stripeGear) {
    const rawName = String(sg?.name || '').trim().slice(0, 160);
    if (!rawName) continue;

    const matchedDocId =
      (sg.stripeProductId ? existingIdByProductId.get(String(sg.stripeProductId)) : undefined) ||
      existingIdByLowerName.get(rawName.toLowerCase());

    const existing =
      (matchedDocId ? existingById.get(matchedDocId) : undefined) ||
      existingGear.find(
        (g) =>
          (g.stripeProductId && g.stripeProductId === sg.stripeProductId) ||
          g.name.toLowerCase() === rawName.toLowerCase()
      );

    let docId = matchedDocId || toSafeDocId(`gear-${sg.stripeProductId || rawName}`);
    if (!matchedDocId && usedIds.has(docId)) {
      docId = `${docId.slice(0, 100)}-${importedCount + 1}`;
    }
    usedIds.add(docId);
    if (matchedDocId) matchedExistingIds.add(matchedDocId);

    const colors = sanitizeStringArray(
      Array.isArray(sg.colors) ? sg.colors : existing?.colors,
      25
    );
    const sizes = sanitizeStringArray(
      Array.isArray(sg.sizes) ? sg.sizes : existing?.sizes,
      25
    );
    const variantOptions = sanitizeGearVariantOptions(
      Array.isArray(sg.variantOptions) ? sg.variantOptions : existing?.variantOptions
    );

    const validCategories = ['Gi / Kimono', 'Rashguard', 'Shorts', 'Spats', 'Accessories'];
    const category = validCategories.includes(sg.category) ? sg.category : 'Accessories';

    const parsedPrice = Number(sg.price);
    const safePrice = Number.isFinite(parsedPrice)
      ? Math.max(0, Math.min(5000, parsedPrice))
      : 0;
    const parsedStock = Number(sg.stock);
    const safeStock = Number.isFinite(parsedStock)
      ? Math.max(0, Math.min(100000, Math.trunc(parsedStock)))
      : 15;
    const safeStripePriceId =
      String(sg.stripePriceId || '').trim().slice(0, 120) ||
      `prod_${String(sg.stripeProductId || docId)}`.slice(0, 120);
    const cleanImageUrl = sanitizeSafeImageUrl(
      String(sg.imageUrl || existing?.imageUrl || '')
    );

    const commonFields: Record<string, any> = {
      name: rawName,
      category,
      description: String(sg.description || existing?.description || '').trim().slice(0, 500),
      price: safePrice,
      stock: safeStock,
      colors,
      sizes,
      variantOptions,
      stripePriceId: safeStripePriceId,
      isActive:
        sg.isActive !== undefined
          ? Boolean(sg.isActive)
          : existing?.isActive === undefined
          ? true
          : Boolean(existing.isActive),
      updatedAt: serverTimestamp(),
    };

    if (cleanImageUrl) {
      commonFields.imageUrl = cleanImageUrl;
    }
    if (sg.stripeProductId && String(sg.stripeProductId).trim()) {
      commonFields.stripeProductId = String(sg.stripeProductId).trim().slice(0, 120);
    }

    if (matchedDocId) {
      updates.push({ id: docId, data: commonFields });
    } else {
      creates.push({
        id: docId,
        data: {
          id: docId,
          ...commonFields,
          createdAt: serverTimestamp(),
        },
      });
    }
    importedCount++;
  }

  const preservedLocalCount = existingSnap.docs.filter(
    (d) => !matchedExistingIds.has(d.id)
  ).length;

  try {
    const chunkSize = 400;
    for (let i = 0; i < updates.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const item of updates.slice(i, i + chunkSize)) {
        batch.update(doc(db, 'gearItems', item.id), item.data);
      }
      await batch.commit();
    }
    for (let i = 0; i < creates.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const item of creates.slice(i, i + chunkSize)) {
        batch.set(doc(db, 'gearItems', item.id), item.data);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'gearItems');
  }

  return {
    importedCount,
    createdCount: creates.length,
    updatedCount: updates.length,
    preservedLocalCount,
  };
}

export async function replaceEntireStoreFromStripeInDb(
  existingConfigs: MembershipTierConfig[],
  existingGear: GearItem[]
): Promise<{
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  membershipCount: number;
  gearCount: number;
  preservedLocalCount: number;
  preservedProtected: string[];
  error?: string;
}> {
  const resp = await fetchStripeCatalogFromApi();
  if (resp.error) {
    return {
      stripeConfigured: false,
      stripeMode: resp.stripeMode,
      membershipCount: 0,
      gearCount: 0,
      preservedLocalCount: existingConfigs.length + existingGear.length,
      preservedProtected: [],
      error: resp.error,
    };
  }
  if (!resp.stripeConfigured) {
    return {
      stripeConfigured: false,
      stripeMode: resp.stripeMode,
      membershipCount: 0,
      gearCount: 0,
      preservedLocalCount: existingConfigs.length + existingGear.length,
      preservedProtected: [],
    };
  }

  if (resp.memberships.length === 0 && resp.gear.length === 0) {
    return {
      stripeConfigured: true,
      stripeMode: resp.stripeMode,
      membershipCount: 0,
      gearCount: 0,
      preservedLocalCount: existingConfigs.length + existingGear.length,
      preservedProtected: ['All existing items kept safe'],
      error:
        'Stripe returned 0 active products. Your existing items were kept safe. Ensure your Stripe products are marked Active, or use Push Local to Stripe to upload items created in the app.',
    };
  }

  const [mRes, gRes] = await Promise.all([
    replaceMembershipsFromStripeInDb(resp.memberships, existingConfigs),
    replaceGearItemsFromStripeInDb(resp.gear, existingGear),
  ]);

  return {
    stripeConfigured: true,
    stripeMode: resp.stripeMode,
    membershipCount: mRes.importedCount,
    gearCount: gRes.importedCount,
    preservedLocalCount: mRes.preservedLocalCount + gRes.preservedLocalCount,
    preservedProtected: mRes.preservedProtected,
  };
}

export async function pushLocalGearToStripeInDb(
  gearItems: GearItem[],
  pushAll = false
): Promise<{
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  pushedCount: number;
  failedCount: number;
  errors: string[];
}> {
  const targets = pushAll
    ? gearItems
    : gearItems.filter(
        (g) => !isRealStripeProductId(g.stripeProductId) || !isRealStripePriceId(g.stripePriceId)
      );

  if (targets.length === 0) {
    const status = await fetchStripeStatusFromApi();
    return {
      stripeConfigured: status.stripeConfigured,
      stripeMode: status.stripeMode,
      pushedCount: 0,
      failedCount: 0,
      errors: status.error ? [status.error] : [],
    };
  }

  let pushedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];
  let lastMode: StripeKeyMode | undefined;

  for (const item of targets) {
    const isDataUrl = Boolean(item.imageUrl && item.imageUrl.startsWith('data:image/'));
    const isHttpsUrl = Boolean(item.imageUrl && item.imageUrl.startsWith('https://'));

    const res = await postProductToStripeApi({
      kind: 'gear',
      name: item.name,
      description: item.description || '',
      category: item.category,
      price: item.price,
      stock: item.stock,
      colors: item.colors || [],
      sizes: item.sizes || [],
      stripeProductId: isRealStripeProductId(item.stripeProductId)
        ? item.stripeProductId
        : undefined,
      stripePriceId: isRealStripePriceId(item.stripePriceId) ? item.stripePriceId : undefined,
      imageDataUrl: isDataUrl ? item.imageUrl : undefined,
      imageUrl: isHttpsUrl ? item.imageUrl : undefined,
      isActive: item.isActive !== false,
    });

    lastMode = res.stripeMode;

    if (!res.stripeConfigured) {
      return {
        stripeConfigured: false,
        stripeMode: res.stripeMode || 'unconfigured',
        pushedCount,
        failedCount: targets.length - pushedCount,
        errors: ['STRIPE_SECRET_KEY is not configured in server secrets.'],
      };
    }

    if (res.error) {
      failedCount++;
      errors.push(`${item.name}: ${res.error}`);
      continue;
    }

    await updateGearItemInDb(item.id, {
      ...(res.stripeProductId ? { stripeProductId: res.stripeProductId } : {}),
      ...(res.stripePriceId ? { stripePriceId: res.stripePriceId } : {}),
      ...(res.imageUrl && res.imageUrl.startsWith('https://') ? { imageUrl: res.imageUrl } : {}),
    });
    pushedCount++;
  }

  return {
    stripeConfigured: true,
    stripeMode: lastMode,
    pushedCount,
    failedCount,
    errors,
  };
}

export async function pushLocalMembershipsToStripeInDb(
  configs: MembershipTierConfig[],
  pushAll = false
): Promise<{
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  pushedCount: number;
  failedCount: number;
  errors: string[];
}> {
  const targets = configs.filter((c) => {
    if (isProtectedMembershipDoc(c.id, c.type)) return false;
    if (pushAll) return true;
    return !isRealStripeProductId(c.stripeProductId) || !isRealStripePriceId(c.stripePriceId);
  });

  if (targets.length === 0) {
    const status = await fetchStripeStatusFromApi();
    return {
      stripeConfigured: status.stripeConfigured,
      stripeMode: status.stripeMode,
      pushedCount: 0,
      failedCount: 0,
      errors: status.error ? [status.error] : [],
    };
  }

  let pushedCount = 0;
  let failedCount = 0;
  const errors: string[] = [];
  let lastMode: StripeKeyMode | undefined;

  for (const cfg of targets) {
    const isDataUrl = Boolean(cfg.imageUrl && cfg.imageUrl.startsWith('data:image/'));
    const isHttpsUrl = Boolean(cfg.imageUrl && cfg.imageUrl.startsWith('https://'));
    const opts: MembershipPricingOption[] =
      cfg.pricingOptions && cfg.pricingOptions.length > 0
        ? cfg.pricingOptions
        : [
            {
              id: 'default',
              label:
                cfg.type.toLowerCase().includes('day pass') ||
                cfg.type.toLowerCase().includes('punch')
                  ? 'Single Purchase'
                  : 'Monthly Tuition',
              amount: Number(cfg.monthlyTuition) || 0,
              interval:
                cfg.type.toLowerCase().includes('day pass') ||
                cfg.type.toLowerCase().includes('punch')
                  ? 'one_time'
                  : 'month',
              intervalCount: 1,
              ...(isRealStripePriceId(cfg.stripePriceId)
                ? { stripePriceId: cfg.stripePriceId }
                : {}),
            },
          ];

    const res = await postProductToStripeApi({
      kind: 'membership',
      name: cfg.type,
      description: cfg.description || '',
      color: cfg.color,
      stripeProductId: isRealStripeProductId(cfg.stripeProductId)
        ? cfg.stripeProductId
        : undefined,
      pricingOptions: opts,
      storeCategories: cfg.storeCategories,
      allowedMenus: cfg.allowedMenus,
      imageDataUrl: isDataUrl ? cfg.imageUrl : undefined,
      imageUrl: isHttpsUrl ? cfg.imageUrl : undefined,
      isAvailableInStore: cfg.isAvailableInStore !== false,
    });

    lastMode = res.stripeMode;

    if (!res.stripeConfigured) {
      return {
        stripeConfigured: false,
        stripeMode: res.stripeMode || 'unconfigured',
        pushedCount,
        failedCount: targets.length - pushedCount,
        errors: ['STRIPE_SECRET_KEY is not configured in server secrets.'],
      };
    }

    if (res.error) {
      failedCount++;
      errors.push(`${cfg.type}: ${res.error}`);
      continue;
    }

    await updateMembershipConfigInDb({
      ...cfg,
      ...(res.stripeProductId ? { stripeProductId: res.stripeProductId } : {}),
      ...(res.stripePriceId ? { stripePriceId: res.stripePriceId } : {}),
      ...(Array.isArray(res.pricingOptions) && res.pricingOptions.length > 0
        ? { pricingOptions: res.pricingOptions }
        : {}),
      ...(res.imageUrl && res.imageUrl.startsWith('https://') ? { imageUrl: res.imageUrl } : {}),
      syncedFromStripe: true,
    });
    pushedCount++;
  }

  return {
    stripeConfigured: true,
    stripeMode: lastMode,
    pushedCount,
    failedCount,
    errors,
  };
}

export interface PullStripeCustomersResult {
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  totalCustomers: number;
  createdCount: number;
  updatedCount: number;
  skippedStaffCount: number;
  ectorFound: boolean;
  error?: string;
}

export async function pullAndSyncStripeCustomersInDb(
  existingUsers: UserProfile[]
): Promise<PullStripeCustomersResult> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return {
      stripeConfigured: false,
      stripeMode: 'unconfigured',
      totalCustomers: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedStaffCount: 0,
      ectorFound: false,
      error: 'Not authenticated',
    };
  }

  const res = await fetchJsonSafe('/api/stripe?action=import-customers', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    timeoutMs: 25000,
  });
  const data = res.data || {};

  if (!res.ok || !data?.success) {
    return {
      stripeConfigured: Boolean(data?.stripeConfigured),
      stripeMode: (data?.stripeMode || 'unknown') as StripeKeyMode,
      totalCustomers: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedStaffCount: 0,
      ectorFound: false,
      error: res.errorMessage || data?.error || `HTTP ${res.status}`,
    };
  }

  const incomingMembers: any[] = Array.isArray(data?.members) ? data.members : [];
  if (incomingMembers.length === 0) {
    return {
      stripeConfigured: true,
      stripeMode: data?.stripeMode,
      totalCustomers: 0,
      createdCount: 0,
      updatedCount: 0,
      skippedStaffCount: 0,
      ectorFound: false,
    };
  }

  // Build fresh lookup maps combining existingUsers (with private emails) + live Firestore users collection
  const usersSnap = await getDocs(collection(db, 'users'));
  const liveDocsById = new Map<string, Record<string, any>>();
  for (const d of usersSnap.docs) {
    liveDocsById.set(d.id, d.data() || {});
  }

  const profileById = new Map<string, UserProfile>();
  const profileByStripeId = new Map<string, UserProfile>();
  const profileByEmail = new Map<string, UserProfile>();
  const profileByNormName = new Map<string, UserProfile>();

  for (const u of existingUsers) {
    profileById.set(u.id, u);
    if (u.stripeCustomerId && isRealStripeCustomerId(u.stripeCustomerId)) {
      profileByStripeId.set(u.stripeCustomerId.trim(), u);
    }
    const em = String(u.email || '').trim().toLowerCase();
    if (em && !em.endsWith('@stripe-import.local')) {
      profileByEmail.set(em, u);
    }
    const normName = String(u.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (normName && !profileByNormName.has(normName)) {
      profileByNormName.set(normName, u);
    }
  }

  for (const [id, raw] of liveDocsById.entries()) {
    if (!profileById.has(id)) {
      const mapped = mapDocToUserProfile(id, raw, null);
      profileById.set(id, mapped);
      if (mapped.stripeCustomerId && isRealStripeCustomerId(mapped.stripeCustomerId)) {
        profileByStripeId.set(mapped.stripeCustomerId.trim(), mapped);
      }
      const normName = String(mapped.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (normName && !profileByNormName.has(normName)) {
        profileByNormName.set(normName, mapped);
      }
    }
  }

  let createdCount = 0;
  let updatedCount = 0;
  let skippedStaffCount = 0;

  for (const m of incomingMembers) {
    const safeDocId = toSafeDocId(String(m.docId || `stripe-${m.stripeCustomerId}`));
    const stripeCid = String(m.stripeCustomerId || '').trim().slice(0, 80);
    const normName = String(m.displayName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const realEmail = m.hasRealEmail ? String(m.email || '').trim().toLowerCase() : '';

    const matchedProfile =
      (stripeCid ? profileByStripeId.get(stripeCid) : undefined) ||
      profileById.get(safeDocId) ||
      (realEmail ? profileByEmail.get(realEmail) : undefined) ||
      (m.isEctorMartinez ? profileByNormName.get('ector martinez') : undefined) ||
      (normName ? profileByNormName.get(normName) : undefined);

    if (realEmail === BOOTSTRAPPED_ADMIN_EMAIL) {
      if (matchedProfile && !isRealStripeCustomerId(matchedProfile.stripeCustomerId) && stripeCid) {
        await updateDoc(doc(db, 'users', matchedProfile.id), {
          stripeCustomerId: stripeCid,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      skippedStaffCount++;
      continue;
    }

    if (matchedProfile) {
      // Never downgrade an existing admin or coach
      if (
        matchedProfile.role === 'admin' ||
        matchedProfile.role === 'coach' ||
        String(matchedProfile.email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
      ) {
        if (!isRealStripeCustomerId(matchedProfile.stripeCustomerId) && stripeCid) {
          await updateDoc(doc(db, 'users', matchedProfile.id), {
            stripeCustomerId: stripeCid,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        skippedStaffCount++;
        continue;
      }

      const targetId = matchedProfile.id;
      const userRef = doc(db, 'users', targetId);
      const privateRef = doc(db, 'users', targetId, 'private', 'info');

      // Backfill private email/phone if missing or if Stripe has real contact info
      const existingPrivateSnap = await getDoc(privateRef).catch(() => null);
      const existingPrivate = existingPrivateSnap?.exists() ? existingPrivateSnap.data() : null;
      const isoNow = new Date().toISOString();
      const nextEmail = String(
        (existingPrivate?.email && !String(existingPrivate.email).endsWith('@stripe-import.local')
          ? existingPrivate.email
          : realEmail || existingPrivate?.email || m.email) || `${targetId}@stripe-import.local`
      )
        .trim()
        .toLowerCase()
        .slice(0, 254);
      const nextPhone = String(existingPrivate?.phone || m.phone || '').trim().slice(0, 40);

      if (existingPrivateSnap?.exists()) {
        await updateDoc(privateRef, {
          email: nextEmail.length >= 3 ? nextEmail : `${targetId}@stripe-import.local`,
          phone: nextPhone,
          updatedAt: isoNow,
        });
      } else {
        await setDoc(privateRef, {
          uid: targetId,
          email: nextEmail.length >= 3 ? nextEmail : `${targetId}@stripe-import.local`,
          phone: nextPhone,
          updatedAt: isoNow,
        });
      }

      const topEmailCandidate =
        realEmail ||
        (nextEmail &&
        nextEmail.includes('@') &&
        !nextEmail.endsWith('@stripe-import.local') &&
        !nextEmail.endsWith('@guardian-managed.local')
          ? nextEmail
          : '');
      const patch: Record<string, any> = {
        stripeCustomerId: stripeCid,
        ...(topEmailCandidate ? { email: topEmailCandidate } : {}),
        updatedAt: isoNow,
      };

      if (m.isEctorMartinez) {
        patch.displayName = String(m.displayName || matchedProfile.name || 'Ector Martinez').slice(0, 120);
        if (m.firstName) patch.firstName = String(m.firstName).slice(0, 60);
        if (m.lastName) patch.lastName = String(m.lastName).slice(0, 60);
        patch.role = 'member';
        patch.membershipType = 'OG College Student';
        patch.membershipBillingLabel = String(
          m.membershipBillingLabel || 'OG College Student'
        ).slice(0, 80);
        patch.purchasedMembershipRate =
          typeof m.purchasedMembershipRate === 'number' && Number.isFinite(m.purchasedMembershipRate)
            ? m.purchasedMembershipRate
            : 120;
        if (typeof m.membershipStripePriceId === 'string' && m.membershipStripePriceId.trim()) {
          patch.membershipStripePriceId = m.membershipStripePriceId.trim().slice(0, 120);
        }
        patch.status = 'active';
        patch.permissions = {
          videoLibrary: true,
          aiCoach: true,
          scheduleBooking: true,
          trainingJournal: true,
          digitalWaivers: true,
        };
        patch.allowedMenus = sanitizeAllowedMenus(m.allowedMenus) ?? [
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
        ];
      } else {
        // Label imported/pending/trial members as Trial Member while preserving existing upgraded memberships
        const curType = String(matchedProfile.membershipType || '').trim();
        if (!curType || curType === 'Trial Member' || matchedProfile.status === 'pending_approval') {
          patch.membershipType = 'Trial Member';
          patch.accountType = 'trial';
          patch.status = 'active';
          if (!matchedProfile.trialStartDate && m.trialStartDate) {
            patch.trialStartDate = String(m.trialStartDate).slice(0, 50);
          }
          if (!matchedProfile.trialEndDate && m.trialEndDate) {
            patch.trialEndDate = String(m.trialEndDate).slice(0, 50);
          }
          if (!matchedProfile.allowedMenus || matchedProfile.allowedMenus.length === 0) {
            patch.allowedMenus = sanitizeAllowedMenus(m.allowedMenus) ?? [
              'dashboard',
              'schedule',
              'news',
              'waivers',
              'membership-store',
              'gear',
              'profile',
            ];
          }
        }
      }

      if (!matchedProfile.streetNumber && m.streetNumber) {
        patch.streetNumber = String(m.streetNumber).slice(0, 30);
      }
      if (!matchedProfile.streetName && m.streetName) {
        patch.streetName = String(m.streetName).slice(0, 100);
      }
      if (!matchedProfile.city && m.city) {
        patch.city = String(m.city).slice(0, 60);
      }
      if (!matchedProfile.state && m.state) {
        patch.state = String(m.state).slice(0, 60);
      }
      if (!matchedProfile.zipCode && m.zipCode) {
        patch.zipCode = String(m.zipCode).slice(0, 20);
      }

      await updateDoc(userRef, patch);
      updatedCount++;
      continue;
    }

    // New customer -> write private/info FIRST so subscribeAllUsersForAdmin sees email & phone immediately
    const isoCreateNow = new Date().toISOString();
    const safeEmail = String(realEmail || m.email || `${safeDocId}@stripe-import.local`).trim().toLowerCase().slice(0, 254);
    const safePhone = String(m.phone || '').trim().slice(0, 40);

    await setDoc(doc(db, 'users', safeDocId, 'private', 'info'), {
      uid: safeDocId,
      email: safeEmail.length >= 3 ? safeEmail : `${safeDocId}@stripe-import.local`,
      phone: safePhone,
      updatedAt: isoCreateNow,
    });

    const newAllowedMenus = sanitizeAllowedMenus(m.allowedMenus) ?? [];
    const newDocPayload: Record<string, any> = {
      uid: safeDocId,
      ...(realEmail ? { email: realEmail } : {}),
      displayName: String(m.displayName || 'WTX Athlete').trim().slice(0, 120) || 'WTX Athlete',
      photoURL: DEFAULT_AVATAR,
      stripeCustomerId: stripeCid,
      role: 'member',
      membershipType: String(m.membershipType || 'Trial Member').slice(0, 80),
      belt: 'White',
      stripes: 0,
      academy: 'WTX Combatives HQ',
      attendanceCount: 0,
      joinedDate: String(m.joinedDate || 'Dec 2026').slice(0, 40),
      hasSignedWaiver: false,
      status: 'active',
      permissions: {
        videoLibrary: Boolean(m.permissions?.videoLibrary),
        aiCoach: Boolean(m.permissions?.aiCoach),
        scheduleBooking:
          m.permissions?.scheduleBooking === undefined ? true : Boolean(m.permissions.scheduleBooking),
        trainingJournal: Boolean(m.permissions?.trainingJournal),
        digitalWaivers:
          m.permissions?.digitalWaivers === undefined ? true : Boolean(m.permissions.digitalWaivers),
      },
      allowedMenus: newAllowedMenus,
      onboarded: true,
      createdAt: isoCreateNow,
      updatedAt: isoCreateNow,
    };

    if (m.firstName) newDocPayload.firstName = String(m.firstName).slice(0, 60);
    if (m.lastName) newDocPayload.lastName = String(m.lastName).slice(0, 60);
    if (m.streetNumber) newDocPayload.streetNumber = String(m.streetNumber).slice(0, 30);
    if (m.streetName) newDocPayload.streetName = String(m.streetName).slice(0, 100);
    if (m.city) newDocPayload.city = String(m.city).slice(0, 60);
    if (m.state) newDocPayload.state = String(m.state).slice(0, 60);
    if (m.zipCode) newDocPayload.zipCode = String(m.zipCode).slice(0, 20);

    if (m.isEctorMartinez) {
      newDocPayload.membershipBillingLabel = String(
        m.membershipBillingLabel || 'OG College Student'
      ).slice(0, 80);
      newDocPayload.purchasedMembershipRate =
        typeof m.purchasedMembershipRate === 'number' && Number.isFinite(m.purchasedMembershipRate)
          ? m.purchasedMembershipRate
          : 120;
      if (typeof m.membershipStripePriceId === 'string' && m.membershipStripePriceId.trim()) {
        newDocPayload.membershipStripePriceId = m.membershipStripePriceId.trim().slice(0, 120);
      }
    } else {
      newDocPayload.accountType = 'trial';
      if (m.trialStartDate) newDocPayload.trialStartDate = String(m.trialStartDate).slice(0, 50);
      if (m.trialEndDate) newDocPayload.trialEndDate = String(m.trialEndDate).slice(0, 50);
    }

    await setDoc(doc(db, 'users', safeDocId), newDocPayload);
    const createdProfile = mapDocToUserProfile(safeDocId, newDocPayload, {
      email: safeEmail,
      phone: safePhone,
    });
    profileById.set(safeDocId, createdProfile);
    if (stripeCid) profileByStripeId.set(stripeCid, createdProfile);
    if (realEmail) profileByEmail.set(realEmail, createdProfile);
    if (normName && !profileByNormName.has(normName)) {
      profileByNormName.set(normName, createdProfile);
    }
    createdCount++;
  }

  return {
    stripeConfigured: true,
    stripeMode: (data?.stripeMode || 'unknown') as StripeKeyMode,
    totalCustomers: Number(data?.totalCustomers ?? incomingMembers.length),
    createdCount,
    updatedCount,
    skippedStaffCount,
    ectorFound: Boolean(data?.ectorFound),
  };
}

export function subscribeGuardianAthletes(
  guardianUid: string,
  onUpdate: (athletes: UserProfile[]) => void
): Unsubscribe {
  const cleanGuardianId = String(guardianUid || '').trim();
  if (!cleanGuardianId) {
    onUpdate([]);
    return () => {};
  }
  const q = query(
    collection(db, 'users'),
    where('guardianIds', 'array-contains', cleanGuardianId)
  );
  return onSnapshot(
    q,
    async (snap) => {
      const profiles = await Promise.all(
        snap.docs.map(async (d) => {
          let privateData: any = null;
          try {
            const pSnap = await getDoc(doc(db, 'users', d.id, 'private', 'info'));
            privateData = pSnap.exists() ? pSnap.data() : null;
          } catch {
            // Skip unreadable private doc if any
          }
          return mapDocToUserProfile(d.id, d.data(), privateData);
        })
      );
      onUpdate(profiles);
    },
    (err) => {
      console.warn('Guardian athletes read notice:', err?.message || err);
      onUpdate([]);
    }
  );
}

export async function assignGuardianToAthleteInDb(
  guardianUid: string,
  athleteUid: string
): Promise<void> {
  const cleanGuardian = String(guardianUid || '').trim();
  const cleanAthlete = String(athleteUid || '').trim();
  if (!cleanGuardian || !cleanAthlete || cleanGuardian === cleanAthlete) {
    throw new Error('Choose a distinct athlete profile to assign guardianship.');
  }

  try {
    const athleteRef = doc(db, 'users', cleanAthlete);
    const guardianRef = doc(db, 'users', cleanGuardian);
    const [athleteSnap, guardianSnap] = await Promise.all([
      getDoc(athleteRef),
      getDoc(guardianRef),
    ]);
    if (!athleteSnap.exists()) throw new Error('Athlete profile was not found.');
    if (!guardianSnap.exists()) throw new Error('Guardian profile was not found.');

    const athleteGuardians: string[] = Array.isArray(athleteSnap.data()?.guardianIds)
      ? athleteSnap.data()!.guardianIds.map((id: unknown) => String(id).trim()).filter(Boolean)
      : [];
    if (!athleteGuardians.includes(cleanGuardian) && athleteGuardians.length >= 25) {
      throw new Error('Maximum of 25 guardians reached for this athlete.');
    }

    const guardianManaged: string[] = Array.isArray(guardianSnap.data()?.managedAthleteIds)
      ? guardianSnap.data()!.managedAthleteIds.map((id: unknown) => String(id).trim()).filter(Boolean)
      : [];
    if (!guardianManaged.includes(cleanAthlete) && guardianManaged.length >= 25) {
      throw new Error('Maximum of 25 linked athletes reached for this guardian.');
    }

    const guardianPatch: Record<string, any> = {
      managedAthleteIds: arrayUnion(cleanAthlete),
      updatedAt: serverTimestamp(),
    };
    if (cleanGuardian !== BOOTSTRAPPED_ADMIN_EMAIL) {
      const gData = guardianSnap.data() || {};
      if (gData.membershipType === 'Administrator') {
        guardianPatch.membershipType = 'None';
      }
      if (gData.role === 'admin') {
        guardianPatch.role = 'guardian';
      }
    }

    await Promise.all([
      updateDoc(athleteRef, {
        guardianIds: arrayUnion(cleanGuardian),
        updatedAt: serverTimestamp(),
      }),
      updateDoc(guardianRef, guardianPatch).catch(async () => {
        await setDoc(guardianRef, guardianPatch, { merge: true });
      }),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${cleanAthlete}`);
    throw err;
  }
}

export async function removeGuardianFromAthleteInDb(
  guardianUid: string,
  athleteUid: string
): Promise<void> {
  const cleanGuardian = String(guardianUid || '').trim();
  const cleanAthlete = String(athleteUid || '').trim();
  if (!cleanGuardian || !cleanAthlete) return;

  try {
    await Promise.all([
      updateDoc(doc(db, 'users', cleanAthlete), {
        guardianIds: arrayRemove(cleanGuardian),
        updatedAt: serverTimestamp(),
      }),
      updateDoc(doc(db, 'users', cleanGuardian), {
        managedAthleteIds: arrayRemove(cleanAthlete),
        updatedAt: serverTimestamp(),
      }),
    ]);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${cleanAthlete}`);
    throw err;
  }
}

export async function createAthleteUnderGuardianInDb(params: {
  guardian: UserProfile;
  firstName: string;
  lastName: string;
  dateOfBirth?: string;
  phone?: string;
  email?: string;
  belt?: UserProfile['belt'];
  membershipType?: MembershipType;
  membershipConfigs?: MembershipTierConfig[];
  kioskCode?: string;
}): Promise<UserProfile> {
  const firstName = params.firstName.trim().slice(0, 60);
  const lastName = params.lastName.trim().slice(0, 60);
  const fullName = `${firstName} ${lastName}`.trim().slice(0, 120);
  if (!fullName) {
    throw new Error('Athlete first and last name are required.');
  }

  const athleteId = toSafeDocId(
    `athlete-${firstName}-${lastName}-${Date.now().toString(36)}`
  );
  const guardianEmail = String(params.guardian.email || '').trim().toLowerCase().slice(0, 254);
  const guardianPhone = String(params.guardian.phone || '').trim().slice(0, 40);
  const rawEmail = String(params.email || guardianEmail || '').trim().toLowerCase().slice(0, 254);
  const safeEmail =
    rawEmail.length >= 3 && !rawEmail.endsWith('@stripe-import.local')
      ? rawEmail
      : guardianEmail.length >= 3 && !guardianEmail.endsWith('@stripe-import.local')
      ? guardianEmail
      : `${athleteId}@guardian-managed.local`;
  const safePhone = String(params.phone || guardianPhone || '').trim().slice(0, 40);

  const chosenTier = (params.membershipType || 'Trial Member').trim() || 'Trial Member';
  const tierCfg = params.membershipConfigs?.find(
    (c) => c.type.trim().toLowerCase() === chosenTier.toLowerCase()
  );
  const isLimited =
    chosenTier.toLowerCase().includes('trial') ||
    chosenTier.toLowerCase().includes('punch') ||
    chosenTier.toLowerCase().includes('day pass');
  const basePerms: MemberPermissions = tierCfg?.defaultPermissions || {
    videoLibrary: !isLimited,
    aiCoach: !isLimited,
    scheduleBooking: true,
    trainingJournal: !isLimited,
    digitalWaivers: true,
  };
  const allowedMenus = getEffectiveAllowedMenus(
    tierCfg || { type: chosenTier, defaultPermissions: basePerms }
  ).filter((m) => m !== 'dashboard');
  const permissions = syncPermissionsFromAllowedMenus(basePerms, allowedMenus);
  const joinedDate = new Date().toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
  });

  let kioskCodeHash: string | undefined = undefined;
  if (params.kioskCode && /^\d{4}$/.test(params.kioskCode.trim())) {
    try {
      kioskCodeHash = await hashKioskCode(params.kioskCode.trim(), athleteId);
    } catch {
      // ignore
    }
  }

  try {
    const userPayload: Record<string, any> = {
      uid: athleteId,
      displayName: fullName,
      firstName,
      lastName,
      photoURL: DEFAULT_AVATAR,
      stripeCustomerId: '',
      role: 'member',
      membershipType: chosenTier,
      belt: params.belt || 'White',
      stripes: 0,
      academy: params.guardian.academy || 'WTX Combatives HQ',
      attendanceCount: 0,
      joinedDate,
      hasSignedWaiver: false,
      status: 'active',
      permissions,
      allowedMenus,
      onboarded: true,
      guardianIds: Array.from(
        new Set([params.guardian.id, auth.currentUser?.uid || ''].filter(Boolean))
      ),
      ...(params.dateOfBirth?.trim()
        ? { dateOfBirth: params.dateOfBirth.trim().slice(0, 50) }
        : {}),
      ...(params.guardian.streetNumber
        ? { streetNumber: params.guardian.streetNumber.slice(0, 30) }
        : {}),
      ...(params.guardian.streetName
        ? { streetName: params.guardian.streetName.slice(0, 100) }
        : {}),
      ...(params.guardian.city ? { city: params.guardian.city.slice(0, 60) } : {}),
      ...(params.guardian.state ? { state: params.guardian.state.slice(0, 60) } : {}),
      ...(params.guardian.zipCode ? { zipCode: params.guardian.zipCode.slice(0, 20) } : {}),
      ...(kioskCodeHash ? { kioskCodeHash } : {}),
      emergencyContact: params.guardian.emergencyContact || {
        name: params.guardian.name.slice(0, 120),
        phone: safePhone,
        relation: 'Parent / Guardian',
      },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    // 1. Create athlete profile in users collection FIRST
    await setDoc(doc(db, 'users', athleteId), userPayload);

    // 2. Create private contact doc SECOND
    await setDoc(doc(db, 'users', athleteId, 'private', 'info'), {
      uid: athleteId,
      email: safeEmail,
      phone: safePhone,
      updatedAt: serverTimestamp(),
    });

    // 3. Update guardian's managedAthleteIds
    const guardianPatch: Record<string, any> = {
      managedAthleteIds: arrayUnion(athleteId),
      updatedAt: serverTimestamp(),
    };
    if (params.guardian.id !== BOOTSTRAPPED_ADMIN_EMAIL) {
      if (params.guardian.membershipType === 'Administrator') {
        guardianPatch.membershipType = 'None';
      }
      if (params.guardian.role === 'admin') {
        guardianPatch.role = 'guardian';
      }
    }
    await updateDoc(doc(db, 'users', params.guardian.id), guardianPatch).catch(async () => {
      await setDoc(doc(db, 'users', params.guardian.id), guardianPatch, { merge: true });
    });

    return mapDocToUserProfile(athleteId, userPayload, {
      email: safeEmail,
      phone: safePhone,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${athleteId}`);
    throw err;
  }
}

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

export async function verifyStripeMembershipsApi(): Promise<{
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  byCustomerId: Record<string, VerifiedStripeMembershipMatch>;
  byEmail: Record<string, VerifiedStripeMembershipMatch>;
  byName: Record<string, VerifiedStripeMembershipMatch>;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return {
      stripeConfigured: false,
      byCustomerId: {},
      byEmail: {},
      byName: {},
      error: 'Not authenticated',
    };
  }
  const res = await fetchJsonSafe('/api/stripe?action=verify-stripe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    timeoutMs: 25000,
  });
  const data = res.data || {};
  if (!res.ok) {
    return {
      stripeConfigured: Boolean(data?.stripeConfigured),
      stripeMode: data?.stripeMode,
      byCustomerId: {},
      byEmail: {},
      byName: {},
      error: res.errorMessage || data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    stripeMode: data?.stripeMode,
    byCustomerId:
      data?.byCustomerId && typeof data.byCustomerId === 'object' ? data.byCustomerId : {},
    byEmail: data?.byEmail && typeof data.byEmail === 'object' ? data.byEmail : {},
    byName: data?.byName && typeof data.byName === 'object' ? data.byName : {},
  };
}

export async function repairUsersAndVerifyStripeMembershipsInDb(
  users: UserProfile[],
  membershipConfigs: MembershipTierConfig[]
): Promise<{
  stripeConfigured: boolean;
  stripeMode?: StripeKeyMode;
  verifiedPaidCount: number;
  resetToTrialCount: number;
  fixedAdminCount: number;
  skippedStaffCount: number;
  updatedCount: number;
  error?: string;
}> {
  const verification = await verifyStripeMembershipsApi();
  if (verification.error) {
    return {
      stripeConfigured: verification.stripeConfigured,
      stripeMode: verification.stripeMode,
      verifiedPaidCount: 0,
      resetToTrialCount: 0,
      fixedAdminCount: 0,
      skippedStaffCount: 0,
      updatedCount: 0,
      error: verification.error,
    };
  }

  let verifiedPaidCount = 0;
  let resetToTrialCount = 0;
  let fixedAdminCount = 0;
  let skippedStaffCount = 0;
  let updatedCount = 0;

  const findTierConfig = (name?: string, productId?: string, priceId?: string) => {
    const cleanName = String(name || '').trim().toLowerCase();
    return membershipConfigs.find(
      (c) =>
        (productId && c.stripeProductId === productId) ||
        (priceId &&
          (c.stripePriceId === priceId ||
            c.pricingOptions?.some((o) => o.stripePriceId === priceId))) ||
        (cleanName && c.type.trim().toLowerCase() === cleanName)
    );
  };

  for (const u of users) {
    const isoNow = new Date().toISOString();
    const cleanEmail = String(u.email || '').trim().toLowerCase();
    const isJerimieAdmin = cleanEmail === BOOTSTRAPPED_ADMIN_EMAIL;
    const normName = String(u.name || '').trim().toLowerCase().replace(/\s+/g, ' ');

    if (isJerimieAdmin) {
      if (u.role !== 'admin' || u.membershipType !== 'Administrator' || u.status !== 'active') {
        await updateDoc(doc(db, 'users', u.id), {
          role: 'admin',
          membershipType: 'Administrator',
          status: 'active',
          onboarded: true,
          ...(cleanEmail ? { email: cleanEmail } : {}),
          updatedAt: isoNow,
        }).catch(() => {});
        await setDoc(doc(db, 'admins', u.id), {
          uid: u.id,
          updatedAt: isoNow,
        }).catch(() => {});
        updatedCount++;
      }
      skippedStaffCount++;
      continue;
    }

    const hadAdminRoleOrTier =
      u.role === 'admin' || String(u.membershipType || '').trim().toLowerCase() === 'administrator';

    if (hadAdminRoleOrTier) {
      await deleteDoc(doc(db, 'admins', u.id)).catch(() => {});
      fixedAdminCount++;
    }

    if (u.role === 'coach') {
      if (hadAdminRoleOrTier) {
        const coachCfg = findTierConfig('Coach');
        const coachMenus = getEffectiveAllowedMenus(
          coachCfg || {
            type: 'Coach',
            defaultPermissions: {
              videoLibrary: true,
              aiCoach: true,
              scheduleBooking: true,
              trainingJournal: true,
              digitalWaivers: true,
            },
          }
        ).filter((m) => m !== 'dashboard');
        await updateDoc(doc(db, 'users', u.id), {
          role: 'coach',
          membershipType: 'Coach',
          allowedMenus: coachMenus,
          ...(cleanEmail ? { email: cleanEmail } : {}),
          updatedAt: isoNow,
        }).catch(() => {});
        updatedCount++;
      }
      skippedStaffCount++;
      continue;
    }

    if (u.role === 'guardian') {
      const needsGuardianNoneUpdate =
        hadAdminRoleOrTier ||
        String(u.membershipType || '').trim().toLowerCase() !== 'none';
      if (needsGuardianNoneUpdate) {
        await updateDoc(doc(db, 'users', u.id), {
          role: 'guardian',
          membershipType: 'None',
          allowedMenus: ['profile', 'schedule', 'news', 'family'],
          permissions: {
            videoLibrary: false,
            aiCoach: false,
            scheduleBooking: true,
            trainingJournal: false,
            digitalWaivers: true,
          },
          purchasedMembershipRate: deleteField(),
          membershipBillingLabel: deleteField(),
          membershipStripePriceId: deleteField(),
          ...(cleanEmail ? { email: cleanEmail } : {}),
          updatedAt: isoNow,
        }).catch(() => {});
        updatedCount++;
      }
      continue;
    }

    // Check Stripe verification match for non-staff members
    const cid = String(u.stripeCustomerId || '').trim();
    const match =
      (cid && isRealStripeCustomerId(cid) ? verification.byCustomerId[cid] : undefined) ||
      (cleanEmail && !cleanEmail.endsWith('@stripe-import.local')
        ? verification.byEmail[cleanEmail]
        : undefined) ||
      (normName ? verification.byName[normName] : undefined);

    if (match && match.membershipType) {
      const cfg = findTierConfig(
        match.membershipType,
        match.stripeProductId,
        match.stripePriceId
      );
      const finalType = cfg?.type || match.membershipType;
      const isLimited =
        finalType.toLowerCase().includes('punch') ||
        finalType.toLowerCase().includes('day pass');
      const basePerms: MemberPermissions = cfg?.defaultPermissions || {
        videoLibrary: !isLimited,
        aiCoach: !isLimited,
        scheduleBooking: true,
        trainingJournal: !isLimited,
        digitalWaivers: true,
      };
      const nextAllowedMenus = getEffectiveAllowedMenus(
        cfg || { type: finalType, defaultPermissions: basePerms }
      ).filter((m) => m !== 'dashboard');
      const nextPermissions = syncPermissionsFromAllowedMenus(basePerms, nextAllowedMenus);
      const matchedEmail = String(match.email || cleanEmail || '').trim().toLowerCase();

      await updateDoc(doc(db, 'users', u.id), {
        role: 'member',
        membershipType: finalType.slice(0, 80),
        purchasedMembershipRate: Math.max(0, Number(match.amount) || cfg?.monthlyTuition || 0),
        ...(match.billingLabel
          ? { membershipBillingLabel: String(match.billingLabel).slice(0, 80) }
          : {}),
        ...(match.stripePriceId
          ? { membershipStripePriceId: String(match.stripePriceId).slice(0, 120) }
          : {}),
        ...(match.stripeCustomerId && isRealStripeCustomerId(match.stripeCustomerId)
          ? { stripeCustomerId: match.stripeCustomerId }
          : {}),
        ...(matchedEmail && !matchedEmail.endsWith('@stripe-import.local')
          ? { email: matchedEmail }
          : {}),
        permissions: nextPermissions,
        allowedMenus: nextAllowedMenus,
        status: u.status === 'suspended' ? 'suspended' : 'active',
        updatedAt: isoNow,
      }).catch(() => {});
      verifiedPaidCount++;
      updatedCount++;
    } else {
      const isNoneMembership =
        String(u.membershipType || '').trim().toLowerCase() === 'none';
      if (isNoneMembership && !hadAdminRoleOrTier) {
        skippedStaffCount++;
        continue;
      }

      const trialCfg = findTierConfig('Trial Member');
      const trialBasePerms: MemberPermissions = trialCfg?.defaultPermissions || {
        videoLibrary: false,
        aiCoach: false,
        scheduleBooking: true,
        trainingJournal: false,
        digitalWaivers: true,
      };
      const trialMenus = getEffectiveAllowedMenus(
        trialCfg || { type: 'Trial Member', defaultPermissions: trialBasePerms }
      ).filter((m) => m !== 'dashboard');
      const trialPerms = syncPermissionsFromAllowedMenus(trialBasePerms, trialMenus);

      const alreadyTrial =
        u.role === 'member' &&
        String(u.membershipType || '').trim().toLowerCase() === 'trial member';
      if (!alreadyTrial || hadAdminRoleOrTier) {
        await updateDoc(doc(db, 'users', u.id), {
          role: 'member',
          membershipType: 'Trial Member',
          purchasedMembershipRate: deleteField(),
          membershipBillingLabel: deleteField(),
          membershipStripePriceId: deleteField(),
          permissions: trialPerms,
          allowedMenus: trialMenus,
          ...(cleanEmail && !cleanEmail.endsWith('@stripe-import.local')
            ? { email: cleanEmail }
            : {}),
          updatedAt: isoNow,
        }).catch(() => {});
        resetToTrialCount++;
        updatedCount++;
      }
    }
  }

  return {
    stripeConfigured: verification.stripeConfigured,
    stripeMode: verification.stripeMode,
    verifiedPaidCount,
    resetToTrialCount,
    fixedAdminCount,
    skippedStaffCount,
    updatedCount,
  };
}

export interface RosterBackfillResult {
  backfilledEmailsCount: number;
  linkedJerimieCoach: boolean;
  linkedJerimieCoachAuthUid: boolean;
  linkedAmyResponder: boolean;
  linkedGaryGuardian: boolean;
  linkedGaryAuthUid: boolean;
  linkedEctorCollege: boolean;
  linkedEctorAuthUid: boolean;
  amyStripeMoved: boolean;
  amyReservationsMoved: number;
  amyDuplicateDeletedCount: number;
  stripeLookupError?: string;
}

export async function backfillRosterEmailsAndDedupeAmyInDb(): Promise<RosterBackfillResult> {
  const isoNow = new Date().toISOString();
  let backfilledEmailsCount = 0;
  let linkedJerimieCoach = false;
  let linkedJerimieCoachAuthUid = false;
  let linkedAmyResponder = false;
  let linkedGaryGuardian = false;
  let linkedGaryAuthUid = false;
  let linkedEctorCollege = false;
  let linkedEctorAuthUid = false;
  let amyStripeMoved = false;
  let amyReservationsMoved = 0;
  const amyDuplicateDeletedCount = 0;
  let stripeLookupError: string | undefined;

  // 1. Fetch Stripe customers via server route to recover real emails where portal docs lack email
  const stripeByCustomerId = new Map<string, { stripeCustomerId: string; email: string; name: string }>();
  const stripeByNormName = new Map<string, { stripeCustomerId: string; email: string; name: string }>();
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (token) {
    const stripeResp = await fetchJsonSafe('/api/stripe?action=import-customers', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      timeoutMs: 20000,
    });
    if (stripeResp.ok && Array.isArray(stripeResp.data?.members)) {
      for (const m of stripeResp.data.members) {
        const cid = String(m?.stripeCustomerId || '').trim();
        const email = m?.hasRealEmail ? String(m?.email || '').trim().toLowerCase() : '';
        const name = String(m?.displayName || '').trim();
        if (cid && email) {
          stripeByCustomerId.set(cid, { stripeCustomerId: cid, email, name });
          const norm = name.toLowerCase().replace(/\s+/g, ' ');
          if (norm && !stripeByNormName.has(norm)) {
            stripeByNormName.set(norm, { stripeCustomerId: cid, email, name });
          }
        }
      }
    } else if (stripeResp.errorMessage) {
      stripeLookupError = stripeResp.errorMessage;
      console.error('[Roster Backfill] Stripe customer lookup warning:', stripeLookupError);
    }
  }

  // 2. Load live users and private/info docs
  const usersSnap = await getDocs(collection(db, 'users'));
  const rosterDocs: Array<{
    id: string;
    data: Record<string, any>;
    privateEmail: string;
    resolvedEmail: string;
    normName: string;
  }> = [];

  for (const d of usersSnap.docs) {
    const data = d.data() || {};
    let privEmail = '';
    try {
      const pSnap = await getDoc(doc(db, 'users', d.id, 'private', 'info'));
      privEmail = pSnap.exists() ? String(pSnap.data()?.email || '').trim().toLowerCase() : '';
    } catch {
      privEmail = '';
    }
    const topEmail = String(data.email || '').trim().toLowerCase();
    const stripeCid = String(data.stripeCustomerId || '').trim();
    const normName = String(data.displayName || '').trim().toLowerCase().replace(/\s+/g, ' ');
    const roleLower = String(data.role || '').trim().toLowerCase();
    const tierLower = String(data.membershipType || data.membershipTier || '').trim().toLowerCase();
    const isAdminProfile =
      topEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
      privEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
      roleLower === 'admin' ||
      tierLower === 'administrator';
    const stripeMatch =
      (stripeCid ? stripeByCustomerId.get(stripeCid) : undefined) ||
      (normName && !isAdminProfile ? stripeByNormName.get(normName) : undefined);

    const candidateEmail =
      (topEmail && !topEmail.endsWith('@stripe-import.local') && !topEmail.endsWith('@guardian-managed.local')
        ? topEmail
        : '') ||
      (privEmail && !privEmail.endsWith('@stripe-import.local') && !privEmail.endsWith('@guardian-managed.local')
        ? privEmail
        : '') ||
      (stripeMatch?.email || '') ||
      (!isAdminProfile && normName === 'jerimie fry' ? 'wtxcbjj@gmail.com' : '') ||
      (normName === 'ector martinez' ? 'ector.m06@gmail.com' : '') ||
      (normName === 'amy oates' ? 'aoates1989@gmail.com' : '') ||
      (normName === 'gary fry' ? 'gary.fry0@gmail.com' : '');

    rosterDocs.push({
      id: d.id,
      data,
      privateEmail: privEmail,
      resolvedEmail: candidateEmail.trim().toLowerCase(),
      normName,
    });
  }

  const isAdministratorEntry = (entry: {
    data: Record<string, any>;
    privateEmail: string;
    resolvedEmail: string;
  }) => {
    const topEmail = String(entry.data.email || '').trim().toLowerCase();
    const roleLower = String(entry.data.role || '').trim().toLowerCase();
    const tierLower = String(entry.data.membershipType || entry.data.membershipTier || '')
      .trim()
      .toLowerCase();
    return (
      topEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
      entry.privateEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
      entry.resolvedEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
      roleLower === 'admin' ||
      tierLower === 'administrator'
    );
  };

  // 3. Backfill lowercased email onto top-level users docs (leaving Administrator wtxcombatives@gmail.com & dependents untouched)
  for (const entry of rosterDocs) {
    if (isAdministratorEntry(entry)) continue;

    // Leave Jaxon Dicky / managed dependents untouched without standalone auth or invented email
    const isDependent =
      (Array.isArray(entry.data.guardianIds) &&
        entry.data.guardianIds.length > 0 &&
        String(entry.data.role || '').toLowerCase() !== 'guardian') ||
      entry.normName.includes('jaxon');
    if (isDependent) continue;

    const cleanEmail = entry.resolvedEmail;
    if (cleanEmail && cleanEmail.includes('@')) {
      const currentTopEmail = String(entry.data.email || '');
      const patch: Record<string, any> = {};
      if (currentTopEmail !== cleanEmail) {
        patch.email = cleanEmail;
      }
      if (!isRealStripeCustomerId(entry.data.stripeCustomerId)) {
        const sm = stripeByNormName.get(entry.normName);
        if (sm?.stripeCustomerId) {
          patch.stripeCustomerId = sm.stripeCustomerId;
        }
      }
      if (Object.keys(patch).length > 0) {
        patch.updatedAt = isoNow;
        await updateDoc(doc(db, 'users', entry.id), patch).catch((err) =>
          console.warn(`[Backfill] Update failed for ${entry.id}:`, err)
        );
        entry.data = { ...entry.data, ...patch };
        backfilledEmailsCount++;
      }

      if (
        !entry.privateEmail ||
        entry.privateEmail.endsWith('@stripe-import.local') ||
        entry.privateEmail !== cleanEmail
      ) {
        await setDoc(
          doc(db, 'users', entry.id, 'private', 'info'),
          {
            uid: entry.id,
            email: cleanEmail,
            phone: String(entry.data.phone || ''),
            updatedAt: isoNow,
          },
          { merge: true }
        ).catch(() => {});
      }
    }
  }

  // 4. Link Gary Fry's primary Guardian doc (gary.fry0@gmail.com) & sync guardianIds without deleting anything
  const garyCandidates = rosterDocs.filter(
    (r) => !isAdministratorEntry(r) && (r.normName === 'gary fry' || r.resolvedEmail === 'gary.fry0@gmail.com')
  );
  const garyPrimary =
    garyCandidates.find(
      (r) =>
        r.data.role === 'guardian' ||
        isRealStripeCustomerId(r.data.stripeCustomerId) ||
        (Array.isArray(r.data.dependents) && r.data.dependents.length > 0) ||
        (Array.isArray(r.data.managedAthleteIds) && r.data.managedAthleteIds.length > 0)
    ) || garyCandidates[0];

  if (garyPrimary) {
    const garyAuthDoc = garyCandidates.find(
      (r) =>
        r.id !== garyPrimary.id &&
        !r.id.startsWith('stripe-') &&
        (typeof r.data.authUid === 'string' && r.data.authUid.trim() ? r.data.authUid.trim() : r.id)
    );
    const resolvedGaryAuthUid = String(
      garyPrimary.data.authUid ||
        garyAuthDoc?.data.authUid ||
        (garyAuthDoc && !garyAuthDoc.id.startsWith('stripe-') ? garyAuthDoc.id : '') ||
        (!garyPrimary.id.startsWith('stripe-') ? garyPrimary.id : '')
    ).trim();
    const resolvedGaryEmail =
      (garyPrimary.resolvedEmail || garyAuthDoc?.resolvedEmail || 'gary.fry0@gmail.com').toLowerCase();
    const garyPatch: Record<string, any> = {};
    if (resolvedGaryAuthUid && garyPrimary.data.authUid !== resolvedGaryAuthUid) {
      garyPatch.authUid = resolvedGaryAuthUid;
      linkedGaryAuthUid = true;
    }
    if (garyPrimary.data.email !== resolvedGaryEmail) {
      garyPatch.email = resolvedGaryEmail;
    }
    if (Object.keys(garyPatch).length > 0) {
      garyPatch.updatedAt = isoNow;
      await updateDoc(doc(db, 'users', garyPrimary.id), garyPatch).catch(() => {});
      garyPrimary.data = { ...garyPrimary.data, ...garyPatch };
    }
    await setDoc(
      doc(db, 'users', garyPrimary.id, 'private', 'info'),
      {
        uid: garyPrimary.id,
        email: resolvedGaryEmail,
        updatedAt: isoNow,
      },
      { merge: true }
    ).catch(() => {});
    if (resolvedGaryAuthUid && Array.isArray(garyPrimary.data.managedAthleteIds)) {
      for (const depId of garyPrimary.data.managedAthleteIds) {
        await updateDoc(doc(db, 'users', String(depId)), {
          guardianIds: arrayUnion(resolvedGaryAuthUid),
          updatedAt: isoNow,
        }).catch(() => {});
      }
    }
    linkedGaryGuardian = true;
  }

  // 4b. Link Ector Martinez's primary OG College doc (ector.m06@gmail.com)
  const ectorCandidates = rosterDocs.filter(
    (r) =>
      !isAdministratorEntry(r) &&
      (r.normName === 'ector martinez' ||
        r.resolvedEmail === 'ector.m06@gmail.com' ||
        String(r.data.membershipType || '').toLowerCase().includes('college'))
  );
  const ectorPrimary =
    ectorCandidates.find(
      (r) =>
        String(r.data.membershipType || '').toLowerCase().includes('college') ||
        isRealStripeCustomerId(r.data.stripeCustomerId) ||
        r.id.startsWith('stripe-')
    ) || ectorCandidates[0];

  if (ectorPrimary) {
    const ectorAuthDoc = ectorCandidates.find(
      (r) =>
        r.id !== ectorPrimary.id &&
        !r.id.startsWith('stripe-') &&
        (typeof r.data.authUid === 'string' && r.data.authUid.trim() ? r.data.authUid.trim() : r.id)
    );
    const resolvedEctorAuthUid = String(
      ectorPrimary.data.authUid ||
        ectorAuthDoc?.data.authUid ||
        (ectorAuthDoc && !ectorAuthDoc.id.startsWith('stripe-') ? ectorAuthDoc.id : '') ||
        (!ectorPrimary.id.startsWith('stripe-') ? ectorPrimary.id : '')
    ).trim();
    const resolvedEctorEmail = 'ector.m06@gmail.com';
    const ectorPatch: Record<string, any> = {};
    if (resolvedEctorAuthUid && ectorPrimary.data.authUid !== resolvedEctorAuthUid) {
      ectorPatch.authUid = resolvedEctorAuthUid;
      linkedEctorAuthUid = true;
    }
    if (ectorPrimary.data.email !== resolvedEctorEmail) {
      ectorPatch.email = resolvedEctorEmail;
    }
    if (!isRealStripeCustomerId(ectorPrimary.data.stripeCustomerId)) {
      const ectorStripeCid = stripeByNormName.get('ector martinez')?.stripeCustomerId;
      if (ectorStripeCid) {
        ectorPatch.stripeCustomerId = ectorStripeCid;
      }
    }
    if (Object.keys(ectorPatch).length > 0) {
      ectorPatch.updatedAt = isoNow;
      await updateDoc(doc(db, 'users', ectorPrimary.id), ectorPatch).catch(() => {});
    }
    await setDoc(
      doc(db, 'users', ectorPrimary.id, 'private', 'info'),
      {
        uid: ectorPrimary.id,
        email: resolvedEctorEmail,
        updatedAt: isoNow,
      },
      { merge: true }
    ).catch(() => {});
    linkedEctorCollege = true;
  }

  // 4c. Link Jerimie Fry Coach profile to wtxcbjj@gmail.com (leaving Administrator wtxcombatives@gmail.com untouched)
  const jerimieCoachCandidates = rosterDocs.filter(
    (r) =>
      !isAdministratorEntry(r) &&
      (r.resolvedEmail === 'wtxcbjj@gmail.com' ||
        (r.normName === 'jerimie fry' &&
          (String(r.data.role || '').toLowerCase() === 'coach' ||
            String(r.data.membershipType || '').toLowerCase() === 'coach' ||
            isRealStripeCustomerId(r.data.stripeCustomerId))))
  );
  const jerimieCoachPrimary =
    jerimieCoachCandidates.find(
      (r) =>
        String(r.data.role || '').toLowerCase() === 'coach' ||
        String(r.data.membershipType || '').toLowerCase() === 'coach'
    ) || jerimieCoachCandidates[0];

  if (jerimieCoachPrimary) {
    const coachAuthDoc = jerimieCoachCandidates.find(
      (r) =>
        r.id !== jerimieCoachPrimary.id &&
        !r.id.startsWith('stripe-') &&
        (typeof r.data.authUid === 'string' && r.data.authUid.trim() ? r.data.authUid.trim() : r.id)
    );
    const resolvedCoachAuthUid = String(
      jerimieCoachPrimary.data.authUid ||
        coachAuthDoc?.data.authUid ||
        (coachAuthDoc && !coachAuthDoc.id.startsWith('stripe-') ? coachAuthDoc.id : '') ||
        (!jerimieCoachPrimary.id.startsWith('stripe-') ? jerimieCoachPrimary.id : '')
    ).trim();
    const resolvedCoachEmail = 'wtxcbjj@gmail.com';
    const coachPatch: Record<string, any> = {};
    if (jerimieCoachPrimary.data.email !== resolvedCoachEmail) {
      coachPatch.email = resolvedCoachEmail;
    }
    if (jerimieCoachPrimary.data.role !== 'coach') {
      coachPatch.role = 'coach';
    }
    if (jerimieCoachPrimary.data.membershipType !== 'Coach') {
      coachPatch.membershipType = 'Coach';
    }
    if (jerimieCoachPrimary.data.status !== 'active') {
      coachPatch.status = 'active';
    }
    if (jerimieCoachPrimary.data.onboarded !== true) {
      coachPatch.onboarded = true;
    }
    if (resolvedCoachAuthUid && jerimieCoachPrimary.data.authUid !== resolvedCoachAuthUid) {
      coachPatch.authUid = resolvedCoachAuthUid;
    }
    if (Object.keys(coachPatch).length > 0) {
      coachPatch.updatedAt = isoNow;
      await updateDoc(doc(db, 'users', jerimieCoachPrimary.id), coachPatch).catch((err) =>
        console.warn('[Backfill] Coach update failed:', err)
      );
    }
    await setDoc(
      doc(db, 'users', jerimieCoachPrimary.id, 'private', 'info'),
      {
        uid: jerimieCoachPrimary.id,
        email: resolvedCoachEmail,
        phone: String(jerimieCoachPrimary.data.phone || ''),
        updatedAt: isoNow,
      },
      { merge: true }
    ).catch(() => {});

    await setDoc(
      doc(db, 'coaches', jerimieCoachPrimary.id),
      { uid: jerimieCoachPrimary.id, updatedAt: isoNow },
      { merge: true }
    ).catch(() => {});
    if (resolvedCoachAuthUid) {
      await setDoc(
        doc(db, 'coaches', resolvedCoachAuthUid),
        { uid: resolvedCoachAuthUid, updatedAt: isoNow },
        { merge: true }
      ).catch(() => {});
      linkedJerimieCoachAuthUid = true;
    }
    linkedJerimieCoach = true;
  }

  // 5. Amy Oates backfill & sync (no member deletions): sync stripeCustomerId, email, authUid, and reservations onto Responder record
  const amyDocs = rosterDocs.filter(
    (r) =>
      !isAdministratorEntry(r) &&
      (r.resolvedEmail === 'aoates1989@gmail.com' || r.normName === 'amy oates')
  );
  const activeAmy =
    amyDocs.find(
      (r) =>
        String(r.data.status || '').toLowerCase() === 'active' &&
        String(r.data.membershipType || '').toLowerCase().includes('responder')
    ) ||
    amyDocs.find((r) => String(r.data.status || '').toLowerCase() === 'active') ||
    amyDocs[0];
  const secondaryAmys = amyDocs.filter((r) => activeAmy && r.id !== activeAmy.id);

  if (activeAmy) {
    const amyBaseStripeCid = isRealStripeCustomerId(activeAmy.data.stripeCustomerId)
      ? String(activeAmy.data.stripeCustomerId).trim()
      : stripeByNormName.get('amy oates')?.stripeCustomerId || '';
    const amyBasePatch: Record<string, any> = {};
    if (activeAmy.data.email !== 'aoates1989@gmail.com') {
      amyBasePatch.email = 'aoates1989@gmail.com';
    }
    if (amyBaseStripeCid && activeAmy.data.stripeCustomerId !== amyBaseStripeCid) {
      amyBasePatch.stripeCustomerId = amyBaseStripeCid;
      amyStripeMoved = true;
    }
    if (!activeAmy.data.authUid && !activeAmy.id.startsWith('stripe-')) {
      amyBasePatch.authUid = activeAmy.id;
    }
    if (Object.keys(amyBasePatch).length > 0) {
      amyBasePatch.updatedAt = isoNow;
      await updateDoc(doc(db, 'users', activeAmy.id), amyBasePatch).catch(() => {});
      activeAmy.data = { ...activeAmy.data, ...amyBasePatch };
    }
    await setDoc(
      doc(db, 'users', activeAmy.id, 'private', 'info'),
      {
        uid: activeAmy.id,
        email: 'aoates1989@gmail.com',
        updatedAt: isoNow,
      },
      { merge: true }
    ).catch(() => {});
    linkedAmyResponder = true;
  }

  if (activeAmy && secondaryAmys.length > 0) {
    const classesSnap = await getDocs(collection(db, 'classes'));
    for (const sec of secondaryAmys) {
      const secStripeCid = String(sec.data.stripeCustomerId || '').trim();
      const secAuthUid = String(sec.data.authUid || (!sec.id.startsWith('stripe-') ? sec.id : '')).trim();
      const activeStripeCid = String(activeAmy.data.stripeCustomerId || '').trim();

      const targetStripeCid =
        (isRealStripeCustomerId(secStripeCid) ? secStripeCid : '') ||
        (isRealStripeCustomerId(activeStripeCid) ? activeStripeCid : '') ||
        (stripeByNormName.get('amy oates')?.stripeCustomerId || '');

      const amyPatch: Record<string, any> = {
        email: 'aoates1989@gmail.com',
        updatedAt: isoNow,
      };
      if (targetStripeCid && activeStripeCid !== targetStripeCid) {
        amyPatch.stripeCustomerId = targetStripeCid;
      }
      if (secAuthUid && !activeAmy.data.authUid) {
        amyPatch.authUid = secAuthUid;
      }
      await updateDoc(doc(db, 'users', activeAmy.id), amyPatch).catch(() => {});
      await setDoc(
        doc(db, 'users', activeAmy.id, 'private', 'info'),
        {
          uid: activeAmy.id,
          email: 'aoates1989@gmail.com',
          updatedAt: isoNow,
        },
        { merge: true }
      ).catch(() => {});
      activeAmy.data = { ...activeAmy.data, ...amyPatch };
      if (targetStripeCid) amyStripeMoved = true;

      // Sync any class reservations referencing secondary Amy record onto activeAmy.id (never deleting any member)
      for (const clsDoc of classesSnap.docs) {
        const clsData = clsDoc.data() || {};
        const bookedIds: string[] = Array.isArray(clsData.bookedUserIds)
          ? clsData.bookedUserIds.map(String)
          : [];
        if (bookedIds.includes(sec.id) && !bookedIds.includes(activeAmy.id)) {
          const nextBookedIds = Array.from(new Set([...bookedIds, activeAmy.id]));
          await updateDoc(clsDoc.ref, {
            bookedUserIds: nextBookedIds,
            bookedCount: nextBookedIds.length,
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'users', activeAmy.id, 'bookings', clsDoc.id), {
            classId: clsDoc.id,
            booked: true,
            updatedAt: serverTimestamp(),
          });
          amyReservationsMoved++;
        }
      }

      // Check secondary bookings subcollection as well
      try {
        const secBookingsSnap = await getDocs(collection(db, 'users', sec.id, 'bookings'));
        for (const bDoc of secBookingsSnap.docs) {
          if (bDoc.data()?.booked === true) {
            await setDoc(doc(db, 'users', activeAmy.id, 'bookings', bDoc.id), {
              classId: bDoc.id,
              booked: true,
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch {
        // Ignore subcollection read errors
      }
    }
  }

  return {
    backfilledEmailsCount,
    linkedJerimieCoach,
    linkedJerimieCoachAuthUid,
    linkedAmyResponder,
    linkedGaryGuardian,
    linkedGaryAuthUid,
    linkedEctorCollege,
    linkedEctorAuthUid,
    amyStripeMoved,
    amyReservationsMoved,
    amyDuplicateDeletedCount,
    ...(stripeLookupError ? { stripeLookupError } : {}),
  };
}

let hasSyncedRosterEmailsThisSession = false;

export async function syncRosterEmailsForAdminSession(): Promise<number> {
  if (hasSyncedRosterEmailsThisSession) return 0;
  hasSyncedRosterEmailsThisSession = true;

  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    const isoNow = new Date().toISOString();
    let syncedCount = 0;

    for (const d of usersSnap.docs) {
      const data = d.data() || {};
      const roleLower = String(data.role || '').trim().toLowerCase();
      const tierLower = String(data.membershipType || data.membershipTier || '').trim().toLowerCase();
      const topEmail = String(data.email || '').trim().toLowerCase();
      const normName = String(data.displayName || '').trim().toLowerCase();

      if (
        topEmail === BOOTSTRAPPED_ADMIN_EMAIL ||
        roleLower === 'admin' ||
        tierLower === 'administrator'
      ) {
        continue;
      }

      const isDependent =
        (Array.isArray(data.guardianIds) &&
          data.guardianIds.length > 0 &&
          roleLower !== 'guardian') ||
        normName.includes('jaxon');
      if (isDependent) continue;

      let privEmail = '';
      try {
        const pSnap = await getDoc(doc(db, 'users', d.id, 'private', 'info'));
        privEmail = pSnap.exists() ? String(pSnap.data()?.email || '').trim().toLowerCase() : '';
      } catch {
        privEmail = '';
      }

      if (privEmail === BOOTSTRAPPED_ADMIN_EMAIL) continue;

      const resolvedEmail =
        (topEmail &&
        !topEmail.endsWith('@stripe-import.local') &&
        !topEmail.endsWith('@guardian-managed.local')
          ? topEmail
          : '') ||
        (privEmail &&
        !privEmail.endsWith('@stripe-import.local') &&
        !privEmail.endsWith('@guardian-managed.local')
          ? privEmail
          : '');

      if (resolvedEmail && resolvedEmail.includes('@') && String(data.email || '') !== resolvedEmail) {
        await updateDoc(doc(db, 'users', d.id), {
          email: resolvedEmail,
          updatedAt: isoNow,
        }).catch(() => {});
        syncedCount++;
      }
    }

    return syncedCount;
  } catch (err) {
    console.warn('[Admin Sync] Top-level email sync notice:', err);
    return 0;
  }
}

export async function recountFamilyStripeSubscriptionsApi(
  updates: Array<{
    userId: string;
    stripeCustomerId?: string;
    stripeSubscriptionId?: string;
    stripePriceId: string;
    previousPriceId?: string;
    amount: number;
    spotLabel: string;
  }>
): Promise<{ stripeConfigured: boolean; updated: any[]; warning?: string; error?: string }> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, updated: [], error: 'Not authenticated' };
  }
  const res = await fetch('/api/stripe?action=family-recount', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ updates }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { stripeConfigured: true, updated: [], error: data?.error || `HTTP ${res.status}` };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    updated: Array.isArray(data?.updated) ? data.updated : [],
    warning: data?.warning,
  };
}

export async function createCustomSaleCheckoutApi(payload: {
  saleName: string;
  exactAmount: number;
  primaryUserId: string;
  customerEmail?: string;
  customerName?: string;
  durationLabel?: string;
  expiryDate?: string;
  coveredUserIds: string[];
  coveredMemberNames: string[];
  uiMode?: 'embedded' | 'hosted';
}): Promise<{
  stripeConfigured: boolean;
  sessionId?: string;
  checkoutUrl?: string;
  clientSecret?: string;
  startDate?: string;
  expiryDate?: string;
  exactAmount?: number;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, error: 'Not authenticated' };
  }
  const res = await fetch('/api/stripe?action=custom-sale-checkout', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { stripeConfigured: true, error: data?.error || `HTTP ${res.status}` };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    sessionId: data?.sessionId,
    checkoutUrl: data?.checkoutUrl,
    clientSecret: data?.clientSecret,
    startDate: data?.startDate,
    expiryDate: data?.expiryDate,
    exactAmount: data?.exactAmount,
  };
}

export async function checkCustomSaleSessionApi(sessionId: string): Promise<{
  stripeConfigured: boolean;
  approved: boolean;
  saleName?: string;
  amountTotal?: number;
  paymentDate?: string;
  expiryDate?: string;
  durationLabel?: string;
  coveredUserIds?: string[];
  coveredMemberNames?: string[];
  primaryUserId?: string;
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return { stripeConfigured: false, approved: false, error: 'Not authenticated' };
  }
  const res = await fetch(`/api/stripe?action=verify-custom-sale&session_id=${encodeURIComponent(sessionId)}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { stripeConfigured: true, approved: false, error: data?.error || `HTTP ${res.status}` };
  }
  return {
    stripeConfigured: Boolean(data?.stripeConfigured),
    approved: Boolean(data?.approved),
    saleName: data?.saleName,
    amountTotal: data?.amountTotal,
    paymentDate: data?.paymentDate,
    expiryDate: data?.expiryDate,
    durationLabel: data?.durationLabel,
    coveredUserIds: data?.coveredUserIds,
    coveredMemberNames: data?.coveredMemberNames,
    primaryUserId: data?.primaryUserId,
  };
}

export async function applyVerifiedCustomSaleInDb(params: {
  sessionId: string;
  saleName: string;
  amount: number;
  paymentDate: string;
  expiryDate: string;
  durationLabel: string;
  coveredUsers: Array<{
    id: string;
    authUid?: string;
    name: string;
    email?: string;
    status?: string;
  }>;
}): Promise<{ alreadyRecorded?: boolean; updatedCount: number }> {
  const cleanSessionId = params.sessionId.trim();
  const txnId = toSafeDocId(`txn-${cleanSessionId || Date.now()}`);

  const existingTxnSnap = await getDoc(doc(db, 'transactions', txnId)).catch(() => null);
  if (existingTxnSnap?.exists()) {
    return { alreadyRecorded: true, updatedCount: 0 };
  }

  const eligibleUsers = params.coveredUsers.filter(
    (u) => (u.email || '').trim().toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL
  );
  if (eligibleUsers.length === 0) {
    return { updatedCount: 0 };
  }

  const coveredMemberIds = Array.from(
    new Set(eligibleUsers.map((u) => u.id.trim()).filter(Boolean))
  ).slice(0, 50);

  // Include both doc id and authUid so Firestore coveredUserIds security rules & UI checks both match
  const coveredRuleIds = Array.from(
    new Set(
      eligibleUsers
        .flatMap((u) => [u.id.trim(), String(u.authUid || '').trim()])
        .filter(Boolean)
    )
  ).slice(0, 50);

  const coveredMemberNames = eligibleUsers
    .map((u) => u.name.trim())
    .filter(Boolean)
    .slice(0, 50);

  const isoNow = new Date().toISOString();
  const cleanAmount = Math.max(0, Math.min(50000, Number(params.amount) || 0));
  const customSaleAccess = {
    saleName: params.saleName.trim().slice(0, 120),
    amount: cleanAmount,
    paymentDate: params.paymentDate.trim().slice(0, 40),
    expiryDate: params.expiryDate.trim().slice(0, 40),
    durationLabel: params.durationLabel.trim().slice(0, 80),
    stripeSessionId: cleanSessionId.slice(0, 160),
    coveredMemberIds,
    coveredMemberNames,
  };

  let updatedCount = 0;
  for (const target of eligibleUsers) {
    try {
      await updateDoc(doc(db, 'users', target.id), {
        ...(target.status !== 'suspended' ? { status: 'active' } : {}),
        onboarded: true,
        accessExpiresAt: params.expiryDate.trim().slice(0, 50),
        customSaleAccess,
        lastStripeSessionId: cleanSessionId.slice(0, 160),
        updatedAt: isoNow,
      });
      updatedCount++;
    } catch (err) {
      console.warn(`[CustomSale] Could not update user ${target.id}:`, err);
    }
  }

  const primaryUser = eligibleUsers[0];
  await createTransactionInDb(primaryUser.id, {
    id: txnId,
    type: 'Membership',
    amount: cleanAmount,
    customerName: coveredMemberNames.join(', ').slice(0, 120) || primaryUser.name || 'WTX Client',
    date: params.paymentDate.trim().slice(0, 40) || isoNow.slice(0, 10),
    status: 'Succeeded',
    itemDetails: `${params.saleName.trim()} (${params.durationLabel.trim()})`.slice(0, 200),
    frequencyLabel: params.durationLabel.trim().slice(0, 80),
    stripeSessionId: cleanSessionId.slice(0, 160),
    isCustomSale: true,
    coveredUserIds: coveredRuleIds,
    coveredMemberNames,
    customSaleDuration: params.durationLabel.trim().slice(0, 80),
    customSaleExpiryDate: params.expiryDate.trim().slice(0, 40),
  });

  return { updatedCount };
}

export async function recountAndPersistFamilyGroupsInDb(
  allUsers: UserProfile[],
  membershipConfigs: MembershipTierConfig[],
  scopeUserIds?: string[]
): Promise<{ updatedUsersCount: number; stripeUpdatedCount: number }> {
  const assignments = computeFamilyPricingForUsers(allUsers, membershipConfigs);
  const isoNow = new Date().toISOString();

  // Determine optional subset of users when scopeUserIds is passed
  let scopedIdSet: Set<string> | null = null;
  if (Array.isArray(scopeUserIds) && scopeUserIds.length > 0) {
    scopedIdSet = new Set(scopeUserIds.map((id) => String(id).trim()).filter(Boolean));
    // Expand to include any family group members sharing an assignment or guardian link with scoped IDs
    assignments.forEach((a) => {
      if (a.familyMemberIds.some((fid) => scopedIdSet!.has(fid))) {
        a.familyMemberIds.forEach((fid) => scopedIdSet!.add(fid));
      }
    });
    allUsers.forEach((u) => {
      const rels = [...(u.guardianIds || []), ...(u.managedAthleteIds || [])];
      if (scopedIdSet!.has(u.id) || rels.some((r) => scopedIdSet!.has(r))) {
        scopedIdSet!.add(u.id);
        rels.forEach((r) => scopedIdSet!.add(r));
      }
    });
  }

  let updatedUsersCount = 0;
  const stripeUpdates: Array<{
    userId: string;
    stripeCustomerId?: string;
    stripeSubscriptionId?: string;
    stripePriceId: string;
    previousPriceId?: string;
    amount: number;
    spotLabel: string;
  }> = [];

  for (const u of allUsers) {
    if ((u.email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL || u.role === 'admin') {
      continue;
    }
    if (scopedIdSet && !scopedIdSet.has(u.id)) {
      continue;
    }

    const assignment = assignments.get(u.id);

    if (assignment) {
      const nextSpotText = `${assignment.spotLabel} Spot (${
        assignment.ageGroup === 'youth' ? 'Youth' : 'Adult'
      })`;
      const prevRate =
        typeof u.purchasedMembershipRate === 'number'
          ? u.purchasedMembershipRate
          : typeof u.customMembershipRate === 'number'
          ? u.customMembershipRate
          : null;

      const rateChanged =
        prevRate === null || Math.abs(prevRate - assignment.amount) > 0.001;
      const spotChanged = u.familySpot !== nextSpotText;
      const ageChanged = u.familyAgeGroup !== assignment.ageGroup;
      const priceIdChanged =
        Boolean(assignment.stripePriceId) &&
        u.membershipStripePriceId !== assignment.stripePriceId;

      if (!rateChanged && !spotChanged && !ageChanged && !priceIdChanged) {
        continue;
      }

      const patch: Record<string, any> = {
        familySpot: nextSpotText,
        familyAgeGroup: assignment.ageGroup,
        purchasedMembershipRate: assignment.amount,
        membershipBillingLabel: 'Monthly Family Ladder',
        updatedAt: isoNow,
      };
      if (assignment.stripePriceId) {
        patch.membershipStripePriceId = assignment.stripePriceId;
      }

      if (prevRate !== null && assignment.amount > prevRate + 0.001) {
        patch.familyPreviousRate = prevRate;
        patch.familyNextRate = assignment.amount;
        patch.familyNoticeUpdatedAt = isoNow;
        patch.familyPriceNotice = `Your family spot updated to ${assignment.spotLabel} Spot (${assignment.ageGroup}). Your rate will adjust from $${prevRate.toFixed(
          2
        )}/mo to $${assignment.amount.toFixed(2)}/mo before your next billing cycle.`;
      } else if (
        prevRate !== null &&
        assignment.amount < prevRate - 0.001 &&
        u.familyPriceNotice
      ) {
        patch.familyPriceNotice = deleteField();
        patch.familyPreviousRate = deleteField();
        patch.familyNextRate = deleteField();
        patch.familyNoticeUpdatedAt = deleteField();
      }

      try {
        await updateDoc(doc(db, 'users', u.id), patch);
        updatedUsersCount++;
      } catch (err) {
        console.warn(`[FamilyRecount] Skipped Firestore write for ${u.id}:`, err);
      }

      const hasValidCustId =
        typeof u.stripeCustomerId === 'string' && /^cus_[a-zA-Z0-9]+$/.test(u.stripeCustomerId);
      const hasValidSubId =
        typeof u.stripeSubscriptionId === 'string' && /^sub_[a-zA-Z0-9]+$/.test(u.stripeSubscriptionId);
      if (
        (hasValidCustId || hasValidSubId) &&
        assignment.stripePriceId &&
        isRealStripePriceId(assignment.stripePriceId) &&
        (rateChanged || priceIdChanged || spotChanged)
      ) {
        stripeUpdates.push({
          userId: u.id,
          ...(hasValidCustId ? { stripeCustomerId: u.stripeCustomerId } : {}),
          ...(hasValidSubId ? { stripeSubscriptionId: u.stripeSubscriptionId } : {}),
          stripePriceId: assignment.stripePriceId,
          ...(u.membershipStripePriceId ? { previousPriceId: u.membershipStripePriceId } : {}),
          amount: assignment.amount,
          spotLabel: nextSpotText,
        });
      }
    } else if (
      u.familySpot ||
      u.familyAgeGroup ||
      u.familyPriceNotice ||
      u.familyPreviousRate !== undefined ||
      u.familyNextRate !== undefined
    ) {
      try {
        await updateDoc(doc(db, 'users', u.id), {
          familySpot: deleteField(),
          familyAgeGroup: deleteField(),
          familyPriceNotice: deleteField(),
          familyPreviousRate: deleteField(),
          familyNextRate: deleteField(),
          familyNoticeUpdatedAt: deleteField(),
          updatedAt: isoNow,
        });
        updatedUsersCount++;
      } catch (err) {
        console.warn(`[FamilyRecount] Could not clear stale family fields for ${u.id}:`, err);
      }
    }
  }

  let stripeUpdatedCount = 0;
  if (stripeUpdates.length > 0) {
    try {
      const res = await recountFamilyStripeSubscriptionsApi(stripeUpdates);
      stripeUpdatedCount = res.updated.filter((r) => r.status === 'updated').length;
    } catch (err) {
      console.warn('[FamilyRecount] Stripe subscription recount warning:', err);
    }
  }

  return { updatedUsersCount, stripeUpdatedCount };
}

export async function applyVerifiedFamilyMembershipInDb(params: {
  payer: {
    id: string;
    authUid?: string;
    name: string;
    email?: string;
    stripeCustomerId?: string;
  };
  membershipType: string;
  familyAssignments: FamilyAssignmentBreakdown[];
  membershipConfigs: MembershipTierConfig[];
  stripeSessionId?: string;
  stripeSubscriptionId?: string;
  stripeCustomerId?: string;
  allUsers?: UserProfile[];
}): Promise<{ alreadyRecorded?: boolean; updatedCount: number; totalMonthlyAmount: number }> {
  const canonicalTier = canonicalizeFamilyTierName(params.membershipType);
  const cleanSessionId = String(params.stripeSessionId || '').trim().slice(0, 160);
  const txnId = cleanSessionId ? toSafeDocId(`txn-${cleanSessionId}`) : `txn-${Date.now()}`;

  if (cleanSessionId) {
    const existingTxn = await getDoc(doc(db, 'transactions', txnId)).catch(() => null);
    if (existingTxn?.exists()) {
      const existingData = existingTxn.data() || {};
      return {
        alreadyRecorded: true,
        updatedCount: Array.isArray(existingData.familyAssignments)
          ? existingData.familyAssignments.length
          : 0,
        totalMonthlyAmount: Number(existingData.amount ?? 0),
      };
    }
  }

  const tierCfg = params.membershipConfigs.find(
    (c) => c.type.trim().toLowerCase() === canonicalTier.toLowerCase()
  );
  const basePerms: MemberPermissions = tierCfg?.defaultPermissions || {
    videoLibrary: true,
    aiCoach: true,
    scheduleBooking: true,
    trainingJournal: true,
    digitalWaivers: true,
  };
  const nextAllowedMenus = getEffectiveAllowedMenus(
    tierCfg || { type: canonicalTier, defaultPermissions: basePerms }
  );
  const nextPermissions = syncPermissionsFromAllowedMenus(basePerms, nextAllowedMenus);

  const isoNow = new Date().toISOString();
  const cleanSubId = String(params.stripeSubscriptionId || '').trim().slice(0, 120);
  const cleanCustId = String(
    params.stripeCustomerId || params.payer.stripeCustomerId || ''
  ).trim();
  const validCustId = /^cus_[a-zA-Z0-9]+$/.test(cleanCustId) ? cleanCustId : '';

  const usersById = new Map<string, UserProfile>();
  (params.allUsers || []).forEach((u) => usersById.set(u.id, u));

  const coveredUserIdsSet = new Set<string>();
  const coveredMemberNames: string[] = [];
  let updatedCount = 0;

  if (params.payer.id) coveredUserIdsSet.add(params.payer.id);
  if (params.payer.authUid) coveredUserIdsSet.add(params.payer.authUid);

  for (const assignment of params.familyAssignments) {
    const targetId = String(assignment.userId || '').trim();
    if (!targetId) continue;

    const existingMember = usersById.get(targetId);
    if (
      existingMember &&
      (existingMember.email || '').trim().toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL
    ) {
      continue;
    }

    coveredUserIdsSet.add(targetId);
    if (existingMember?.authUid) coveredUserIdsSet.add(existingMember.authUid);
    if (assignment.name) coveredMemberNames.push(assignment.name);

    const spotDisplay = `${assignment.spotLabel} Spot (${
      assignment.ageGroup === 'youth' ? 'Youth' : 'Adult'
    })`;
    const isPayerDoc =
      targetId === params.payer.id ||
      (Boolean(params.payer.authUid) && existingMember?.authUid === params.payer.authUid);

    const patch: Record<string, any> = {
      membershipType: canonicalTier,
      membershipTier: canonicalTier,
      familySpot: spotDisplay,
      familyAgeGroup: assignment.ageGroup,
      purchasedMembershipRate: Math.max(0, Number(assignment.amount) || 0),
      membershipBillingLabel: 'Monthly Family Ladder',
      ...(assignment.stripePriceId
        ? { membershipStripePriceId: String(assignment.stripePriceId).slice(0, 120) }
        : { membershipStripePriceId: deleteField() }),
      ...(cleanSubId ? { stripeSubscriptionId: cleanSubId } : {}),
      ...(isPayerDoc && validCustId ? { stripeCustomerId: validCustId } : {}),
      ...(cleanSessionId ? { lastStripeSessionId: cleanSessionId } : {}),
      customMembershipRate: deleteField(),
      customAutoPay: deleteField(),
      membershipBillingStartDate: deleteField(),
      familyPriceNotice: deleteField(),
      familyPreviousRate: deleteField(),
      familyNextRate: deleteField(),
      familyNoticeUpdatedAt: deleteField(),
      permissions: nextPermissions,
      allowedMenus: nextAllowedMenus,
      onboarded: true,
      ...(existingMember?.status !== 'suspended' ? { status: 'active' } : {}),
      updatedAt: isoNow,
    };

    try {
      await updateDoc(doc(db, 'users', targetId), patch);
      updatedCount++;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${targetId}`);
    }
  }

  const totalMonthlyAmount = Number(
    params.familyAssignments.reduce((sum, a) => sum + (Number(a.amount) || 0), 0).toFixed(2)
  );

  const summaryNames = coveredMemberNames.slice(0, 6).join(', ');
  const itemDetails =
    coveredMemberNames.length > 0
      ? `Family ${canonicalTier} (${coveredMemberNames.length}: ${summaryNames})`.slice(0, 300)
      : `Family ${canonicalTier}`;

  await createTransactionInDb(params.payer.id, {
    id: txnId,
    type: 'Membership',
    amount: totalMonthlyAmount,
    customerName: params.payer.name || 'WTX Guardian',
    date: isoNow.slice(0, 10),
    status: 'Succeeded',
    itemDetails,
    frequencyLabel: 'Monthly Family Ladder',
    ...(cleanSessionId ? { stripeSessionId: cleanSessionId } : {}),
    isFamilyPurchase: true,
    familyAssignments: params.familyAssignments,
    coveredUserIds: Array.from(coveredUserIdsSet).slice(0, 50),
    coveredMemberNames: coveredMemberNames.slice(0, 50),
  });

  return { updatedCount, totalMonthlyAmount };
}

export function subscribeBroadcastEmails(
  onUpdate: (items: BroadcastEmailRecord[]) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, 'broadcastEmails'),
    (snap) => {
      const items: BroadcastEmailRecord[] = snap.docs
        .map((d) => {
          const data = d.data() || {};
          const createdAtMs =
            typeof data.createdAt?.toMillis === 'function'
              ? data.createdAt.toMillis()
              : Date.parse(String(data.sentAtIso || '')) || 0;
          return {
            id: d.id,
            subject: String(data.subject || ''),
            body: String(data.body || ''),
            bodyHtml: typeof data.bodyHtml === 'string' ? data.bodyHtml : undefined,
            imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : undefined,
            filterSummary: String(data.filterSummary || 'Selected Members'),
            membershipFilter: String(data.membershipFilter || 'All'),
            statusFilter: String(data.statusFilter || 'All'),
            roleFilter: String(data.roleFilter || 'All'),
            recipientCount: Number(data.recipientCount ?? 0),
            sentCount: Number(data.sentCount ?? 0),
            failedCount: Number(data.failedCount ?? 0),
            recipients: Array.isArray(data.recipients)
              ? data.recipients.map((r: any) => ({
                  userId: String(r?.userId || ''),
                  name: String(r?.name || 'WTX Member'),
                  membershipType: String(r?.membershipType || ''),
                  ...(typeof r?.routedViaGuardian === 'string' && r.routedViaGuardian
                    ? { routedViaGuardian: r.routedViaGuardian }
                    : {}),
                  status: r?.status === 'sent' ? 'sent' : 'failed',
                  ...(typeof r?.error === 'string' && r.error ? { error: r.error } : {}),
                }))
              : [],
            sentByUid: typeof data.sentByUid === 'string' ? data.sentByUid : undefined,
            sentAtIso: String(data.sentAtIso || ''),
            createdAtMs,
          } satisfies BroadcastEmailRecord;
        })
        .sort((a, b) => (b.createdAtMs || 0) - (a.createdAtMs || 0));
      onUpdate(items);
    },
    (err) => {
      console.warn('[BroadcastEmails] Subscription notice:', err);
    }
  );
}

export async function saveBroadcastEmailInDb(
  record: Omit<BroadcastEmailRecord, 'createdAtMs'>
): Promise<void> {
  const id = toSafeDocId(record.id);
  const sanitizedRecipients: BroadcastRecipientOutcome[] = record.recipients
    .slice(0, 500)
    .map((r) => ({
      userId: String(r.userId || '').slice(0, 128),
      name: String(r.name || 'WTX Member').slice(0, 120),
      membershipType: String(r.membershipType || '').slice(0, 80),
      ...(r.routedViaGuardian
        ? { routedViaGuardian: String(r.routedViaGuardian).slice(0, 120) }
        : {}),
      status: r.status === 'sent' ? 'sent' : 'failed',
      ...(r.error ? { error: String(r.error).slice(0, 240) } : {}),
    }));

  const payload: Record<string, any> = {
    id,
    subject: String(record.subject || '').trim().slice(0, 200),
    body: String(record.body || '').trim().slice(0, 12000),
    ...(record.bodyHtml ? { bodyHtml: String(record.bodyHtml).slice(0, 25000) } : {}),
    ...(record.imageUrl ? { imageUrl: String(record.imageUrl).slice(0, 250000) } : {}),
    filterSummary: String(record.filterSummary || 'Selected Members').slice(0, 300),
    membershipFilter: String(record.membershipFilter || 'All').slice(0, 100),
    statusFilter: String(record.statusFilter || 'All').slice(0, 60),
    roleFilter: String(record.roleFilter || 'All').slice(0, 60),
    recipientCount: Math.max(0, Math.min(500, Number(record.recipientCount) || 0)),
    sentCount: Math.max(0, Math.min(500, Number(record.sentCount) || 0)),
    failedCount: Math.max(0, Math.min(500, Number(record.failedCount) || 0)),
    recipients: sanitizedRecipients,
    ...(auth.currentUser?.uid ? { sentByUid: auth.currentUser.uid } : {}),
    sentAtIso: String(record.sentAtIso || new Date().toISOString()).slice(0, 50),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'broadcastEmails', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `broadcastEmails/${id}`);
  }
}

export async function updateBroadcastRetryInDb(
  broadcastId: string,
  updatedRecipients: BroadcastRecipientOutcome[],
  sentCount: number,
  failedCount: number
): Promise<void> {
  const id = toSafeDocId(broadcastId);
  try {
    await updateDoc(doc(db, 'broadcastEmails', id), {
      recipients: updatedRecipients.slice(0, 500).map((r) => ({
        userId: String(r.userId || '').slice(0, 128),
        name: String(r.name || 'WTX Member').slice(0, 120),
        membershipType: String(r.membershipType || '').slice(0, 80),
        ...(r.routedViaGuardian
          ? { routedViaGuardian: String(r.routedViaGuardian).slice(0, 120) }
          : {}),
        status: r.status === 'sent' ? 'sent' : 'failed',
        ...(r.error ? { error: String(r.error).slice(0, 240) } : {}),
      })),
      sentCount: Math.max(0, Math.min(500, sentCount)),
      failedCount: Math.max(0, Math.min(500, failedCount)),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `broadcastEmails/${id}`);
  }
}

export async function sendAdminBroadcastApi(payload: {
  subject: string;
  body: string;
  bodyHtml?: string;
  imageUrl?: string;
  recipients: Array<{
    userId: string;
    name: string;
    membershipType: string;
    guardianIds?: string[];
  }>;
}): Promise<{
  ok: boolean;
  configured: boolean;
  provider?: string;
  sentCount: number;
  failedCount: number;
  outcomes: BroadcastRecipientOutcome[];
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return {
      ok: false,
      configured: false,
      sentCount: 0,
      failedCount: payload.recipients.length,
      outcomes: [],
      error: 'Not authenticated',
    };
  }
  const res = await fetch('/api/messages?action=send-broadcast', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      configured: Boolean(data?.configured),
      sentCount: 0,
      failedCount: payload.recipients.length,
      outcomes: Array.isArray(data?.outcomes) ? data.outcomes : [],
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    ok: Boolean(data?.ok ?? true),
    configured: Boolean(data?.configured),
    provider: data?.provider,
    sentCount: Number(data?.sentCount ?? 0),
    failedCount: Number(data?.failedCount ?? 0),
    outcomes: Array.isArray(data?.outcomes) ? data.outcomes : [],
    ...(typeof data?.error === 'string' && data.error ? { error: data.error } : {}),
  };
}

export async function retryAdminBroadcastApi(payload: {
  subject: string;
  body: string;
  bodyHtml?: string;
  imageUrl?: string;
  failedRecipients: Array<{
    userId: string;
    name: string;
    membershipType: string;
    guardianIds?: string[];
  }>;
}): Promise<{
  ok: boolean;
  configured: boolean;
  provider?: string;
  sentCount: number;
  failedCount: number;
  outcomes: BroadcastRecipientOutcome[];
  error?: string;
}> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) {
    return {
      ok: false,
      configured: false,
      sentCount: 0,
      failedCount: payload.failedRecipients.length,
      outcomes: [],
      error: 'Not authenticated',
    };
  }
  const res = await fetch('/api/messages?action=retry-broadcast', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return {
      ok: false,
      configured: Boolean(data?.configured),
      sentCount: 0,
      failedCount: payload.failedRecipients.length,
      outcomes: Array.isArray(data?.outcomes) ? data.outcomes : [],
      error: data?.error || `HTTP ${res.status}`,
    };
  }
  return {
    ok: Boolean(data?.ok ?? true),
    configured: Boolean(data?.configured),
    provider: data?.provider,
    sentCount: Number(data?.sentCount ?? 0),
    failedCount: Number(data?.failedCount ?? 0),
    outcomes: Array.isArray(data?.outcomes) ? data.outcomes : [],
    ...(typeof data?.error === 'string' && data.error ? { error: data.error } : {}),
  };
}




