import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  UserProfile,
  WaiverDocument,
  WaiverSignatureRecord,
  StripeTransaction,
  ClassSession,
  GearItem,
  MembershipTierConfig,
  BeltRequirementItem,
  Announcement,
} from '../types';
import { INITIAL_REQUIREMENTS } from '../data/mockData';
import { SignedWaiverPdfModal } from './SignedWaiverPdfModal';
import { WaiverSigningModal } from './WaiverSigningModal';
import { GuardianClassReservationModal } from './GuardianClassReservationModal';
import { hasSignedCurrentWaiverVersion } from './WaiverPortal';
import { downloadSignedWaiverPdf } from '../utils/waiverPdf';
import {
  compressProductImageFile,
  fetchStripePaymentScheduleApi,
  isRealStripeCustomerId,
  StripePaymentScheduleInfo,
  subscribeUserBeltProgress,
  toggleMemberBeltProgressInDb,
  updateMemberProfileAdminInDb,
  updateUserSelfProfileInDb,
} from '../services/firestoreSheets';
import { ProductThumbnail } from './ProductThumbnail';
import { isYouthAthlete } from '../utils/familyPricing';
import {
  User,
  Lock,
  Camera,
  CreditCard,
  Trash2,
  FileText,
  Download,
  Eye,
  PenTool,
  Clock,
  AlertTriangle,
  ArrowRight,
  X,
  Receipt,
  Copy,
  Check,
  ShoppingBag,
  Edit3,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  MapPin,
  Award,
  Circle,
  Megaphone,
  Image as ImageIcon,
  KeyRound,
  RefreshCw,
} from 'lucide-react';
import { hashKioskCode, isValidKioskCodeInput } from '../utils/kioskCode';
import { isNoBeltRankUser } from '../utils/menuPermissions';

export interface ProfileViewProps {
  currentUser: UserProfile;
  viewerUser?: UserProfile;
  canAdminWrite?: boolean;
  allUsers?: UserProfile[];
  managedAthletes?: UserProfile[];
  requirements?: BeltRequirementItem[];
  beltProgressMap?: Record<string, boolean>;
  onToggleUserRequirement?: (
    athleteId: string,
    reqId: string,
    completed: boolean,
    fallbackReq?: BeltRequirementItem
  ) => Promise<void>;
  onUpdateMemberRate?: (userId: string, customRate: number | null) => Promise<void>;
  onSelectAthlete?: (user: UserProfile) => void;
  onSelectManagedAthlete?: (athlete: UserProfile) => void;
  waivers?: WaiverDocument[];
  signatures?: WaiverSignatureRecord[];
  transactions?: StripeTransaction[];
  classes?: ClassSession[];
  announcements?: Announcement[];
  gearItems?: GearItem[];
  membershipConfigs?: MembershipTierConfig[];
  fallbackLogoUrl?: string;
  onSignWaiver?: (signature: WaiverSignatureRecord) => Promise<void> | void;
  onDeleteTransaction?: (txnId: string) => Promise<void> | void;
  onNavigateTab?: (tab: string) => void;
  onUpdateCurrentUser?: (updated: UserProfile) => void;
  onToggleBooking?: (classId: string) => Promise<void> | void;
  onSaveAthleteBookings?: (
    cls: ClassSession,
    selectedAthleteIds: string[],
    candidateAthleteIds: string[]
  ) => Promise<void>;
}

// Visual belt badge matching martial arts rank bar with stripe sleeve
const BeltBar: React.FC<{ belt: string; stripes: number }> = ({ belt, stripes }) => {
  const beltTheme: Record<string, { bg: string; sleeve: string; border: string }> = {
    White: { bg: 'bg-zinc-200', sleeve: 'bg-zinc-900', border: 'border-zinc-300' },
    Grey: { bg: 'bg-zinc-500', sleeve: 'bg-zinc-900', border: 'border-zinc-600' },
    Yellow: { bg: 'bg-yellow-400', sleeve: 'bg-zinc-900', border: 'border-yellow-500' },
    Orange: { bg: 'bg-orange-500', sleeve: 'bg-zinc-900', border: 'border-orange-600' },
    Green: { bg: 'bg-emerald-600', sleeve: 'bg-zinc-900', border: 'border-emerald-700' },
    Blue: { bg: 'bg-blue-600', sleeve: 'bg-zinc-900', border: 'border-blue-700' },
    Purple: { bg: 'bg-purple-600', sleeve: 'bg-zinc-900', border: 'border-purple-700' },
    Brown: { bg: 'bg-amber-800', sleeve: 'bg-zinc-900', border: 'border-amber-900' },
    Black: { bg: 'bg-zinc-950', sleeve: 'bg-red-600', border: 'border-zinc-800' },
  };
  const theme = beltTheme[belt] || beltTheme.White;
  const colors: Record<string,string> = { White:"#f5f5f5", Grey:"#8a939e", Yellow:"#eac52c", Orange:"#f08326", Green:"#13814a", Blue:"#174ac8", Purple:"#753da1", Brown:"#79502f", Black:"#181b20" };
  const color = colors[belt] || colors.White;
  return (
    <div
      className={`wtx-belt h-5 w-20 rounded-md border flex overflow-hidden shadow-xs shrink-0 ${theme.bg} ${theme.border}`}
      style={{"--belt-color":color,"--belt-sleeve":belt === "Black" ? "#bd1027" : "#141921"} as React.CSSProperties}
      title={`${belt} Belt with ${stripes} Stripes`}
    >
      <div className="flex-1" />
      <div className={`wtx-belt-sleeve w-7 h-full ${theme.sleeve} flex items-center justify-evenly px-0.5`}>
        {Array.from({ length: Math.min(stripes, 4) }).map((_, i) => (
          <div key={i} className="w-0.5 h-3.5 bg-white rounded-xs shadow-xs" />
        ))}
      </div>
    </div>
  );
};

interface UpcomingTrainingSession {
  cls: ClassSession;
  sessionDate: Date;
  dateShort: string;
  dowShort: string;
  dayNum: string;
  monthShort: string;
  fullDateLabel: string;
  startTimeLabel: string;
}

function parseStartTime(timeStr: string): { hours: number; minutes: number; startLabel: string } {
  const rawStart = (timeStr || '').split('-')[0]?.trim() || '6:00 PM';
  const match = rawStart.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?/i);
  if (!match) {
    return { hours: 18, minutes: 0, startLabel: rawStart };
  }
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2] || '0', 10);
  const meridiem = (match[3] || '').toUpperCase();
  if (meridiem === 'PM' && hours < 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return { hours, minutes, startLabel: rawStart };
}

function computeNextFourTrainingSessions(classes: ClassSession[]): UpcomingTrainingSession[] {
  if (!classes.length) return [];
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekdayNames = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];

  const items: UpcomingTrainingSession[] = [];

  for (const cls of classes) {
    const { hours, minutes, startLabel } = parseStartTime(cls.time);
    let sessionDate: Date | null = null;

    if (cls.classDate && /^\d{4}-\d{2}-\d{2}$/.test(cls.classDate.trim())) {
      const [y, m, d] = cls.classDate.trim().split('-').map(Number);
      if (y && m && d) {
        const candidate = new Date(y, m - 1, d, hours, minutes, 0, 0);
        if (candidate >= startOfToday) {
          sessionDate = candidate;
        }
      }
    } else {
      const targetDow = weekdayNames.indexOf((cls.day || '').trim().toLowerCase());
      if (targetDow >= 0) {
        let diff = (targetDow - now.getDay() + 7) % 7;
        const candidate = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate() + diff,
          hours,
          minutes,
          0,
          0
        );
        // If today's session already ended/started over an hour ago, look at next week's slot
        if (diff === 0 && candidate.getTime() < now.getTime() - 60 * 60 * 1000) {
          candidate.setDate(candidate.getDate() + 7);
        }
        sessionDate = candidate;
      }
    }

    if (sessionDate) {
      items.push({
        cls,
        sessionDate,
        dateShort: sessionDate.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        }),
        dowShort: sessionDate.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
        dayNum: String(sessionDate.getDate()),
        monthShort: sessionDate.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
        fullDateLabel: sessionDate.toLocaleDateString('en-US', {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        startTimeLabel: startLabel,
      });
    }
  }

  items.sort((a, b) => a.sessionDate.getTime() - b.sessionDate.getTime());
  return items.slice(0, 4);
}

function normalizeToIsoDate(dateStr?: string): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const parsed = new Date(trimmed);
  if (isNaN(parsed.getTime())) return null;
  const y = parsed.getFullYear();
  const m = String(parsed.getMonth() + 1).padStart(2, '0');
  const d = String(parsed.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeMembershipLabel(raw?: string): string {
  if (raw === 'Adult - Punch Card') return 'Adult Punch Card';
  if (raw === 'Youth - Punch card') return 'Youth Punch Card';
  if (raw === 'Day Pass') return 'Day Pass Visitor';
  return raw || 'General Member';
}

function hasAdminBillingOverride(
  u: Pick<UserProfile, 'customMembershipRate' | 'customAutoPay' | 'membershipBillingStartDate'>
): boolean {
  return (
    (u.customMembershipRate !== undefined &&
      u.customMembershipRate !== null &&
      Number.isFinite(Number(u.customMembershipRate))) ||
    u.customAutoPay !== undefined ||
    Boolean(u.membershipBillingStartDate && u.membershipBillingStartDate.trim())
  );
}

function getBillingIntervalStep(
  label?: string
): { unit: 'day' | 'month' | 'year'; count: number } | null {
  const lower = String(label || '').trim().toLowerCase();
  if (
    !lower ||
    lower === 'none' ||
    lower.includes('one-time') ||
    lower.includes('one time') ||
    lower.includes('single')
  ) {
    return null;
  }
  if (lower.includes('bi-weekly') || lower.includes('biweekly') || lower.includes('2 week')) {
    return { unit: 'day', count: 14 };
  }
  if (lower.includes('weekly') || lower === 'week') {
    return { unit: 'day', count: 7 };
  }
  if (lower.includes('3 month') || lower.includes('quarterly')) {
    return { unit: 'month', count: 3 };
  }
  if (lower.includes('6 month') || lower.includes('semi-annual')) {
    return { unit: 'month', count: 6 };
  }
  if (lower.includes('year') || lower.includes('annual')) {
    return { unit: 'year', count: 1 };
  }
  if (lower.includes('month')) {
    return { unit: 'month', count: 1 };
  }
  return null;
}

function computeEffectiveNextDueDate(
  startDateStr?: string,
  billingLabel?: string,
  autoPayOn?: boolean
): string | null {
  const cleanStart = (startDateStr || '').trim();
  if (!cleanStart) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanStart)) return cleanStart;

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
  if (cleanStart >= todayStr || !autoPayOn) {
    return cleanStart;
  }

  const step = getBillingIntervalStep(billingLabel);
  if (!step) return cleanStart;

  const [y, m, d] = cleanStart.split('-').map(Number);
  const cursor = new Date(Date.UTC(y, m - 1, d));
  for (let i = 0; i < 120; i++) {
    const iso = cursor.toISOString().slice(0, 10);
    if (iso >= todayStr) return iso;
    if (step.unit === 'day') {
      cursor.setUTCDate(cursor.getUTCDate() + step.count);
    } else if (step.unit === 'month') {
      cursor.setUTCMonth(cursor.getUTCMonth() + step.count);
    } else {
      cursor.setUTCFullYear(cursor.getUTCFullYear() + step.count);
    }
  }
  return cursor.toISOString().slice(0, 10);
}

function resolveUserMembershipSummary(
  user: UserProfile,
  membershipConfigs: MembershipTierConfig[],
  transactions: StripeTransaction[]
): {
  normalizedType: string;
  matchedTier: MembershipTierConfig | null;
  syncedRate: number;
  rate: number;
  hasCustomRate: boolean;
  billingLabel: string;
} {
  const normalizedType = normalizeMembershipLabel(user.membershipType);
  const candidates = [user.membershipType || '', normalizedType]
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const matchedTier =
    membershipConfigs.find((c) => candidates.includes(c.type.trim().toLowerCase())) ||
    membershipConfigs.find((c) =>
      candidates.some(
        (cand) => c.type.toLowerCase().includes(cand) || cand.includes(c.type.toLowerCase())
      )
    ) ||
    null;

  const matchedPriceOpt =
    user.membershipStripePriceId && matchedTier?.pricingOptions?.length
      ? matchedTier.pricingOptions.find(
          (o) => o.stripePriceId && o.stripePriceId === user.membershipStripePriceId
        ) || null
      : null;

  const candidateSet = new Set(candidates);
  const normalizeItem = (raw?: string) => {
    const lower = String(raw || '').trim().toLowerCase();
    if (lower === 'day pass') return 'day pass visitor';
    if (lower === 'adult - punch card') return 'adult punch card';
    if (lower === 'youth - punch card') return 'youth punch card';
    return lower;
  };
  const latestTxn =
    transactions
      .filter((t) => {
        if (t.status !== 'Succeeded') return false;
        if (t.type !== 'Membership' && t.type !== 'Day Pass' && t.type !== 'Uncategorized') {
          return false;
        }
        const custLower = String(t.customerName || '').trim().toLowerCase();
        const userLower = String(user.name || '').trim().toLowerCase();
        const nameMatches =
          custLower === userLower ||
          custLower.includes(userLower) ||
          userLower.includes(custLower);
        if (!nameMatches) return false;
        const item = normalizeItem(t.itemDetails);
        return item ? candidateSet.has(item) : false;
      })
      .slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0] || null;

  let defaultRate = 0;
  if (matchedTier) {
    if (Array.isArray(matchedTier.pricingOptions) && matchedTier.pricingOptions.length > 0) {
      const defaultOpt =
        matchedTier.pricingOptions.find(
          (o) => o.interval === 'month' && (o.intervalCount || 1) === 1
        ) ||
        matchedTier.pricingOptions.find((o) => o.interval === 'month') ||
        matchedTier.pricingOptions[0];
      if (defaultOpt && typeof defaultOpt.amount === 'number' && Number.isFinite(defaultOpt.amount)) {
        defaultRate = Math.max(0, defaultOpt.amount);
      }
    } else if (
      typeof matchedTier.monthlyTuition === 'number' &&
      Number.isFinite(matchedTier.monthlyTuition)
    ) {
      defaultRate = Math.max(0, matchedTier.monthlyTuition);
    }
  } else {
    const fallbackRates: Record<string, number> = {
      administrator: 0,
      coach: 0,
      none: 0,
      'trial member': 0,
      'adult (enforcer) month-to-month': 155,
      'adult (guardian) - 1 yr commitment': 180,
      'adult - guardian': 180,
      'adult punch card': 120,
      'adult - punch card': 120,
      'college student': 115,
      'responder / military service member': 160,
      'day pass visitor': 25,
      'day pass': 25,
      'youth (enforcer) month-to-month': 125,
      'youth (guardian) - 1 yr commitment': 105,
      'youth punch card': 95,
      'youth - punch card': 95,
    };
    for (const cand of candidates) {
      if (cand in fallbackRates) {
        defaultRate = fallbackRates[cand];
        break;
      }
    }
  }

  let syncedRate = defaultRate;
  if (matchedPriceOpt && Number.isFinite(Number(matchedPriceOpt.amount))) {
    syncedRate = Math.max(0, Number(matchedPriceOpt.amount));
  } else if (
    user.purchasedMembershipRate !== undefined &&
    user.purchasedMembershipRate !== null &&
    Number.isFinite(Number(user.purchasedMembershipRate))
  ) {
    syncedRate = Math.max(0, Number(user.purchasedMembershipRate));
  } else if (latestTxn && Number.isFinite(Number(latestTxn.amount))) {
    syncedRate = Math.max(0, Number(latestTxn.amount));
  }

  const hasOverride = hasAdminBillingOverride(user);
  const billingLabel = hasOverride
    ? user.membershipBillingLabel || matchedPriceOpt?.label || ''
    : matchedPriceOpt?.label || user.membershipBillingLabel || latestTxn?.frequencyLabel || '';

  const hasCustomRate =
    user.customMembershipRate !== undefined &&
    user.customMembershipRate !== null &&
    Number.isFinite(Number(user.customMembershipRate));

  const rate = hasCustomRate ? Math.max(0, Number(user.customMembershipRate)) : syncedRate;

  return {
    normalizedType,
    matchedTier,
    syncedRate,
    rate,
    hasCustomRate,
    billingLabel,
  };
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  currentUser,
  viewerUser,
  canAdminWrite = false,
  allUsers = [],
  managedAthletes = [],
  requirements = [],
  beltProgressMap = {},
  onToggleUserRequirement,
  onUpdateMemberRate,
  onSelectManagedAthlete,
  waivers = [],
  signatures = [],
  transactions = [],
  classes = [],
  announcements = [],
  gearItems = [],
  membershipConfigs = [],
  fallbackLogoUrl,
  onSignWaiver,
  onDeleteTransaction,
  onNavigateTab,
  onUpdateCurrentUser,
  onToggleBooking,
  onSaveAthleteBookings,
}) => {
  const effectiveViewer = viewerUser || currentUser;
  const isAdminViewer = effectiveViewer.role === 'admin';
  const isCoachOrAdminViewer = effectiveViewer.role === 'admin' || effectiveViewer.role === 'coach';
  const isGuardianProfile = currentUser.role === 'guardian';
  const isGuardianNoneMember =
    isGuardianProfile &&
    (!currentUser.membershipType || currentUser.membershipType.trim().toLowerCase() === 'none');
  const showBeltRankForCurrent = !isNoBeltRankUser(currentUser);

  // Navigation tabs: Overview, Promotion Requirements, Waivers, Purchases
  const [profileTab, setProfileTab] = useState<'overview' | 'requirements' | 'waivers' | 'purchases'>('overview');

  useEffect(() => {
    if (profileTab === 'requirements' && !showBeltRankForCurrent) {
      setProfileTab('overview');
    }
  }, [profileTab, showBeltRankForCurrent]);

  // Inline membership price edit state (Admin only)
  const [isEditingRate, setIsEditingRate] = useState(false);
  const [rateInput, setRateInput] = useState('');
  const [savingRate, setSavingRate] = useState(false);
  const [rateFeedback, setRateFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Promotion Requirements tab state
  const [selectedReqAthleteId, setSelectedReqAthleteId] = useState<string>(currentUser.id);
  const [inspectedProgressMap, setInspectedProgressMap] = useState<Record<string, boolean>>({});
  const [togglingReqId, setTogglingReqId] = useState<string | null>(null);
  const [reqFeedback, setReqFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Sub-filter inside Purchases tab: All, Membership Payments, Gear Purchases
  const [purchasesFilter, setPurchasesFilter] = useState<'all' | 'memberships' | 'gear'>('all');

  // Modals state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [viewingPdf, setViewingPdf] = useState<{
    waiver: WaiverDocument | undefined;
    signature: WaiverSignatureRecord;
  } | null>(null);
  const [signingWaiver, setSigningWaiver] = useState<WaiverDocument | null>(null);
  const [selectedReceiptTxn, setSelectedReceiptTxn] = useState<StripeTransaction | null>(null);
  const [selectedGearTxn, setSelectedGearTxn] = useState<StripeTransaction | null>(null);
  const [selectedNewsItem, setSelectedNewsItem] = useState<Announcement | null>(null);

  // Admin deletion of transactions
  const [confirmDeleteTxnId, setConfirmDeleteTxnId] = useState<string | null>(null);
  const [deletingTxnId, setDeletingTxnId] = useState<string | null>(null);
  const [txnDeleteError, setTxnDeleteError] = useState<string | null>(null);
  const [txnDeleteSuccess, setTxnDeleteSuccess] = useState<string | null>(null);
  const [copiedTxnId, setCopiedTxnId] = useState<string | null>(null);

  // Session registration feedback
  const [bookingBusyId, setBookingBusyId] = useState<string | null>(null);
  const [bookingFeedback, setBookingFeedback] = useState<string | null>(null);
  const [guardianBookingClassId, setGuardianBookingClassId] = useState<string | null>(null);

  // Form states for Edit Profile Modal Popup (Image 2 fields)
  const initialFirst =
    currentUser.firstName || currentUser.name?.split(' ')[0] || '';
  const initialLast =
    currentUser.lastName || currentUser.name?.split(' ').slice(1).join(' ') || '';

  const [firstName, setFirstName] = useState(initialFirst);
  const [lastName, setLastName] = useState(initialLast);
  const [phone, setPhone] = useState(currentUser.phone || '');
  const [dateOfBirth, setDateOfBirth] = useState(currentUser.dateOfBirth || '');
  const [streetNumber, setStreetNumber] = useState(currentUser.streetNumber || '');
  const [streetName, setStreetName] = useState(currentUser.streetName || '');
  const [city, setCity] = useState(currentUser.city || '');
  const [state, setState] = useState(currentUser.state || '');
  const [zipCode, setZipCode] = useState(currentUser.zipCode || '');
  const [avatarUrl, setAvatarUrl] = useState(currentUser.avatarUrl || '');

  // Emergency contact fields
  const [emergencyName, setEmergencyName] = useState(currentUser.emergencyContact?.name || '');
  const [emergencyPhone, setEmergencyPhone] = useState(currentUser.emergencyContact?.phone || '');
  const [emergencyRelation, setEmergencyRelation] = useState(
    currentUser.emergencyContact?.relation || ''
  );
  const [showEmergencyFields, setShowEmergencyFields] = useState(
    Boolean(currentUser.emergencyContact?.name || currentUser.emergencyContact?.phone)
  );

  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [saveErrMsg, setSaveErrMsg] = useState<string | null>(null);
  const [kioskCodeInput, setKioskCodeInput] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Keep form state synchronized if currentUser updates in Firestore
  useEffect(() => {
    setFirstName(currentUser.firstName || currentUser.name?.split(' ')[0] || '');
    setLastName(currentUser.lastName || currentUser.name?.split(' ').slice(1).join(' ') || '');
    setPhone(currentUser.phone || '');
    setDateOfBirth(currentUser.dateOfBirth || '');
    setStreetNumber(currentUser.streetNumber || '');
    setStreetName(currentUser.streetName || '');
    setCity(currentUser.city || '');
    setState(currentUser.state || '');
    setZipCode(currentUser.zipCode || '');
    setAvatarUrl(currentUser.avatarUrl || '');
    setEmergencyName(currentUser.emergencyContact?.name || '');
    setEmergencyPhone(currentUser.emergencyContact?.phone || '');
    setEmergencyRelation(currentUser.emergencyContact?.relation || '');
    setShowEmergencyFields(
      Boolean(currentUser.emergencyContact?.name || currentUser.emergencyContact?.phone)
    );
  }, [currentUser]);

  useEffect(() => {
    setSelectedReqAthleteId(currentUser.id);
  }, [currentUser.id]);

  // Subscribe to selected athlete's beltProgress when Admin inspects another member
  useEffect(() => {
    if (!selectedReqAthleteId || selectedReqAthleteId === currentUser.id) {
      setInspectedProgressMap({});
      return;
    }
    const unsub = subscribeUserBeltProgress(selectedReqAthleteId, (map) => {
      setInspectedProgressMap(map);
    });
    return () => unsub();
  }, [selectedReqAthleteId, currentUser.id]);

  // Initials computation
  const initials = useMemo(() => {
    const f = (firstName || currentUser.name || 'U').trim()[0] || 'U';
    const l = (lastName || currentUser.name?.split(' ')[1] || '').trim()[0] || '';
    return (f + l).toUpperCase();
  }, [firstName, lastName, currentUser.name]);

  // Next 4 training sessions on calendar
  const nextFourSessions = useMemo(() => computeNextFourTrainingSessions(classes), [classes]);

  // Waivers calculation
  const activeWaivers = waivers
    .filter((w) => !w.isArchived && w.isActive !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));
  const userSignatures = signatures.filter((s) => s.userId === currentUser.id);
  const unsignedProfileWaivers = activeWaivers.filter(
    (w) => !hasSignedCurrentWaiverVersion(signatures, currentUser.id, w)
  );

  // Transactions calculation
  const userTxns = useMemo(() => {
    const uidLower = currentUser.id.toLowerCase();
    const authLower = (currentUser.authUid || '').toLowerCase();
    const nameLower = currentUser.name.toLowerCase();
    return transactions.filter(
      (t) =>
        (Array.isArray(t.coveredUserIds) &&
          (t.coveredUserIds.some((id) => id.toLowerCase() === uidLower) ||
            (authLower && t.coveredUserIds.some((id) => id.toLowerCase() === authLower)))) ||
        t.customerName.toLowerCase() === nameLower ||
        t.customerName.toLowerCase().includes(nameLower) ||
        nameLower.includes(t.customerName.toLowerCase())
    );
  }, [transactions, currentUser.id, currentUser.authUid, currentUser.name]);

  const membershipTxns = useMemo(() => {
    return userTxns.filter(
      (t) => t.type === 'Membership' || t.type === 'Day Pass' || t.type === 'Uncategorized'
    );
  }, [userTxns]);

  const gearTxns = useMemo(() => {
    return userTxns.filter((t) => t.type === 'Gear Sale');
  }, [userTxns]);

  // Limit to last 12 payments
  const last12MembershipTxns = useMemo(() => membershipTxns.slice(0, 12), [membershipTxns]);
  const last12GearTxns = useMemo(() => gearTxns.slice(0, 12), [gearTxns]);

  // Trial status
  const isTrialMember =
    String(currentUser.membershipType || '').trim().toLowerCase() === 'trial member';
  const trialStart = currentUser.trialStartDate
    ? new Date(currentUser.trialStartDate)
    : new Date(currentUser.joinedDate || Date.now());
  const now = new Date();
  const elapsedDays = Math.max(
    0,
    Math.floor((now.getTime() - trialStart.getTime()) / (1000 * 60 * 60 * 24))
  );
  const trialDaysRemaining = Math.max(0, 7 - elapsedDays);
  const isTrialExpired = isTrialMember && elapsedDays >= 7;

  // Normalized membership label
  const normalizedMembershipType = normalizeMembershipLabel(currentUser.membershipType);

  // Header Membership Type label (e.g., Administrator / Coach / Guardian / Member Tier)
  const headerMemberTypeLabel =
    currentUser.role === 'admin'
      ? 'Administrator'
      : currentUser.role === 'coach'
      ? 'Coach'
      : currentUser.role === 'guardian' &&
        String(currentUser.membershipType || '').trim().toLowerCase() === 'none'
      ? 'Guardian'
      : normalizedMembershipType;

  const matchedMembershipTier = useMemo(() => {
    const candidates = [currentUser.membershipType || '', normalizedMembershipType]
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    return (
      membershipConfigs.find((c) => candidates.includes(c.type.trim().toLowerCase())) ||
      membershipConfigs.find((c) =>
        candidates.some(
          (cand) =>
            c.type.toLowerCase().includes(cand) || cand.includes(c.type.toLowerCase())
        )
      ) ||
      null
    );
  }, [currentUser.membershipType, normalizedMembershipType, membershipConfigs]);

  const matchedStripePriceOption = useMemo(() => {
    if (!currentUser.membershipStripePriceId || !matchedMembershipTier?.pricingOptions?.length) {
      return null;
    }
    return (
      matchedMembershipTier.pricingOptions.find(
        (o) => o.stripePriceId && o.stripePriceId === currentUser.membershipStripePriceId
      ) || null
    );
  }, [currentUser.membershipStripePriceId, matchedMembershipTier]);

  const latestMatchingMembershipTxn = useMemo(() => {
    const targetCandidates = new Set(
      [currentUser.membershipType || '', normalizedMembershipType]
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    const normalizeItem = (raw?: string) => {
      const lower = String(raw || '').trim().toLowerCase();
      if (lower === 'day pass') return 'day pass visitor';
      if (lower === 'adult - punch card') return 'adult punch card';
      if (lower === 'youth - punch card') return 'youth punch card';
      return lower;
    };

    const matching = membershipTxns
      .filter((t) => {
        if (t.status !== 'Succeeded') return false;
        const item = normalizeItem(t.itemDetails);
        return item ? targetCandidates.has(item) : false;
      })
      .slice()
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

    return matching[0] || null;
  }, [membershipTxns, currentUser.membershipType, normalizedMembershipType]);

  // Plan default rate based on the member's actual membership tier (preferring Stripe pricingOptions)
  const planDefaultRate = useMemo(() => {
    const candidates = [currentUser.membershipType || '', normalizedMembershipType]
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    if (matchedMembershipTier) {
      if (
        Array.isArray(matchedMembershipTier.pricingOptions) &&
        matchedMembershipTier.pricingOptions.length > 0
      ) {
        const defaultOpt =
          matchedMembershipTier.pricingOptions.find(
            (o) => o.interval === 'month' && (o.intervalCount || 1) === 1
          ) ||
          matchedMembershipTier.pricingOptions.find((o) => o.interval === 'month') ||
          matchedMembershipTier.pricingOptions[0];
        if (defaultOpt && typeof defaultOpt.amount === 'number' && Number.isFinite(defaultOpt.amount)) {
          return Math.max(0, defaultOpt.amount);
        }
      }
      if (
        typeof matchedMembershipTier.monthlyTuition === 'number' &&
        Number.isFinite(matchedMembershipTier.monthlyTuition)
      ) {
        return Math.max(0, matchedMembershipTier.monthlyTuition);
      }
    }

    const fallbackRates: Record<string, number> = {
      administrator: 0,
      coach: 0,
      'trial member': 0,
      'adult (enforcer) month-to-month': 155,
      'adult (guardian) - 1 yr commitment': 180,
      'adult - guardian': 180,
      'adult punch card': 120,
      'adult - punch card': 120,
      'college student': 115,
      'responder / military service member': 160,
      'day pass visitor': 25,
      'day pass': 25,
      'youth (enforcer) month-to-month': 125,
      'youth (guardian) - 1 yr commitment': 105,
      'youth punch card': 95,
      'youth - punch card': 95,
    };

    for (const cand of candidates) {
      if (cand in fallbackRates) return fallbackRates[cand];
    }
    return 0;
  }, [currentUser.membershipType, normalizedMembershipType, matchedMembershipTier]);

  const syncedPurchaseRate = useMemo(() => {
    if (matchedStripePriceOption && Number.isFinite(Number(matchedStripePriceOption.amount))) {
      return Math.max(0, Number(matchedStripePriceOption.amount));
    }
    if (
      currentUser.purchasedMembershipRate !== undefined &&
      currentUser.purchasedMembershipRate !== null &&
      Number.isFinite(Number(currentUser.purchasedMembershipRate))
    ) {
      return Math.max(0, Number(currentUser.purchasedMembershipRate));
    }
    if (
      latestMatchingMembershipTxn &&
      Number.isFinite(Number(latestMatchingMembershipTxn.amount))
    ) {
      return Math.max(0, Number(latestMatchingMembershipTxn.amount));
    }
    return planDefaultRate;
  }, [
    matchedStripePriceOption,
    currentUser.purchasedMembershipRate,
    latestMatchingMembershipTxn,
    planDefaultRate,
  ]);

  const activeBillingLabel = useMemo(() => {
    if (hasAdminBillingOverride(currentUser)) {
      return currentUser.membershipBillingLabel || matchedStripePriceOption?.label || '';
    }
    if (matchedStripePriceOption?.label) return matchedStripePriceOption.label;
    if (currentUser.membershipBillingLabel) return currentUser.membershipBillingLabel;
    if (latestMatchingMembershipTxn?.frequencyLabel) {
      return latestMatchingMembershipTxn.frequencyLabel;
    }
    return '';
  }, [
    currentUser,
    matchedStripePriceOption,
    latestMatchingMembershipTxn,
  ]);

  const hasCustomRate =
    currentUser.customMembershipRate !== undefined &&
    currentUser.customMembershipRate !== null &&
    Number.isFinite(Number(currentUser.customMembershipRate));

  const membershipRate = hasCustomRate
    ? Math.max(0, Number(currentUser.customMembershipRate))
    : syncedPurchaseRate;

  // Target athlete for Promotion Requirements tab
  const targetReqAthlete = useMemo(() => {
    if (isCoachOrAdminViewer && allUsers.length > 0) {
      return allUsers.find((u) => u.id === selectedReqAthleteId) || currentUser;
    }
    return currentUser;
  }, [isCoachOrAdminViewer, allUsers, selectedReqAthleteId, currentUser]);

  const activeProgressMap = useMemo(() => {
    return targetReqAthlete.id === currentUser.id ? beltProgressMap : inspectedProgressMap;
  }, [targetReqAthlete.id, currentUser.id, beltProgressMap, inspectedProgressMap]);

  // Count classes attended by targetReqAthlete since their most recent beltPromotionDate (or joinedDate)
  const attendanceSincePromotion = useMemo(() => {
    const promoRaw = targetReqAthlete.beltPromotionDate || targetReqAthlete.joinedDate;
    const promoIso = normalizeToIsoDate(promoRaw);
    const matchedEntries: Array<{ classId: string; classTitle: string; dateKey: string }> = [];
    const seen = new Set<string>();

    for (const cls of classes) {
      if (!cls.attendanceByDate || typeof cls.attendanceByDate !== 'object') continue;
      for (const [rawDateKey, attendees] of Object.entries(cls.attendanceByDate)) {
        if (!Array.isArray(attendees) || !attendees.includes(targetReqAthlete.id)) continue;
        const normalizedKey = normalizeToIsoDate(rawDateKey) || rawDateKey;
        if (promoIso && /^\d{4}-\d{2}-\d{2}$/.test(normalizedKey) && normalizedKey < promoIso) {
          continue;
        }
        const uniqueKey = `${cls.id}::${normalizedKey}`;
        if (!seen.has(uniqueKey)) {
          seen.add(uniqueKey);
          matchedEntries.push({
            classId: cls.id,
            classTitle: cls.title,
            dateKey: normalizedKey,
          });
        }
      }
    }

    matchedEntries.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    return {
      count: matchedEntries.length,
      promoIso,
      promoRaw,
      entries: matchedEntries,
    };
  }, [classes, targetReqAthlete.id, targetReqAthlete.beltPromotionDate, targetReqAthlete.joinedDate]);

  // Belt requirements filtered to targetReqAthlete's current belt color
  const beltSpecificRequirements = useMemo(() => {
    const source = requirements.length > 0 ? requirements : INITIAL_REQUIREMENTS;
    const matched = source.filter((r) => r.belt === targetReqAthlete.belt);
    if (matched.length > 0) return matched;
    return INITIAL_REQUIREMENTS.filter((r) => r.belt === targetReqAthlete.belt);
  }, [requirements, targetReqAthlete.belt]);

  const groupedRequirements = useMemo(() => {
    const buckets: Array<{ key: string; label: string; items: BeltRequirementItem[] }> = [
      { key: '1', label: 'Stripe 1 Requirements', items: [] },
      { key: '2', label: 'Stripe 2 Requirements', items: [] },
      { key: '3', label: 'Stripe 3 Requirements', items: [] },
      { key: '4', label: 'Stripe 4 Requirements', items: [] },
      { key: 'Belt Promotion', label: 'Belt Promotion Exam', items: [] },
      { key: 'General', label: 'Additional Belt Requirements', items: [] },
    ];
    for (const item of beltSpecificRequirements) {
      const s = item.stripe !== undefined ? String(item.stripe) : 'General';
      const bucket = buckets.find((b) => b.key === s) || buckets[buckets.length - 1];
      bucket.items.push(item);
    }
    return buckets.filter((b) => b.items.length > 0);
  }, [beltSpecificRequirements]);

  // Classes attended this month
  const currentMonthYearName = useMemo(() => {
    return new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, []);

  const monthlyClassesAttended = useMemo(() => {
    const bookedThisMonth = classes.filter((c) => c.isBooked).length;
    return currentUser.attendanceCount > 0 ? currentUser.attendanceCount : bookedThisMonth;
  }, [classes, currentUser.attendanceCount]);

  // Format date helper
  const formatDateDisplay = (dateStr?: string, fallback = 'Not recorded') => {
    if (!dateStr) return fallback;
    try {
      const normalized = /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
        ? `${dateStr.trim()}T12:00:00`
        : dateStr;
      const d = new Date(normalized);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-US', {
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  // Handle compressed photo upload so base64 stays within Firestore 250KB rule
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaveErrMsg(null);
    try {
      const compressed = await compressProductImageFile(file);
      setAvatarUrl(compressed);
    } catch {
      setSaveErrMsg('Unable to process image file. Please try a smaller JPG or PNG image.');
    }
  };

  const openEditModal = () => {
    setSaveErrMsg(null);
    setFirstName(currentUser.firstName || currentUser.name?.split(' ')[0] || '');
    setLastName(currentUser.lastName || currentUser.name?.split(' ').slice(1).join(' ') || '');
    setPhone(currentUser.phone || '');
    setDateOfBirth(currentUser.dateOfBirth || '');
    setStreetNumber(currentUser.streetNumber || '');
    setStreetName(currentUser.streetName || '');
    setCity(currentUser.city || '');
    setState(currentUser.state || '');
    setZipCode(currentUser.zipCode || '');
    setAvatarUrl(currentUser.avatarUrl || '');
    setEmergencyName(currentUser.emergencyContact?.name || '');
    setEmergencyPhone(currentUser.emergencyContact?.phone || '');
    setEmergencyRelation(currentUser.emergencyContact?.relation || '');
    setShowEmergencyFields(
      Boolean(currentUser.emergencyContact?.name || currentUser.emergencyContact?.phone)
    );
    setKioskCodeInput('');
    setIsEditModalOpen(true);
  };

  // Handle Save Changes for Personal Info in Edit Modal
  const handleSaveChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveErrMsg(null);

    if (kioskCodeInput.trim().length > 0 && !isValidKioskCodeInput(kioskCodeInput)) {
      setSaveErrMsg('Kiosk Code must be exactly 4 numeric digits (0–9), or leave it blank.');
      return;
    }

    setIsSavingProfile(true);
    setSaveSuccessMsg(null);

    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim() || currentUser.name;
    const emergencyContactData =
      emergencyName.trim() || emergencyPhone.trim()
        ? {
            name: emergencyName.trim(),
            phone: emergencyPhone.trim(),
            relation: emergencyRelation.trim() || 'Emergency Contact',
          }
        : { name: '', phone: '', relation: '' };

    const nextPhoto = avatarUrl || currentUser.avatarUrl;
    const nextKioskCodeHash = isValidKioskCodeInput(kioskCodeInput)
      ? await hashKioskCode(kioskCodeInput, currentUser.id)
      : undefined;
    setKioskCodeInput('');

    const patch: Partial<UserProfile> = {
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      name: fullName,
      phone: phone.trim(),
      dateOfBirth: dateOfBirth.trim(),
      streetNumber: streetNumber.trim(),
      streetName: streetName.trim(),
      city: city.trim(),
      state: state.trim(),
      zipCode: zipCode.trim(),
      avatarUrl: nextPhoto,
      emergencyContact: emergencyContactData,
      onboarded: true,
      ...(nextKioskCodeHash ? { kioskCodeHash: nextKioskCodeHash, hasKioskCode: true } : {}),
    };

    const isLocalDependentRecord =
      currentUser.id.startsWith('dep-') || currentUser.id.startsWith('fam-');

    try {
      if (!isLocalDependentRecord) {
        if (canAdminWrite || (isAdminViewer && currentUser.id !== effectiveViewer.id)) {
          await updateMemberProfileAdminInDb(currentUser.id, {
            ...patch,
            displayName: fullName,
            photoURL: nextPhoto,
            ...(nextKioskCodeHash ? { kioskCodeHash: nextKioskCodeHash } : {}),
          });
        } else {
          await updateUserSelfProfileInDb(currentUser.id, {
            ...patch,
            displayName: fullName,
            photoURL: nextPhoto,
            ...(nextKioskCodeHash ? { kioskCodeHash: nextKioskCodeHash } : {}),
          });
        }
      }
      const updatedUser: UserProfile = {
        ...currentUser,
        ...patch,
        onboarded: true,
      };
      onUpdateCurrentUser?.(updatedUser);
      setIsEditModalOpen(false);
      setSaveSuccessMsg('Profile details updated.');
      setTimeout(() => setSaveSuccessMsg(null), 5000);
    } catch (err: any) {
      console.error('Failed to save profile changes:', err);
      setSaveErrMsg("Couldn't save your changes — please contact the coach");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleSessionRegistrationClick = async (session: UpcomingTrainingSession) => {
    if (isGuardianNoneMember) {
      setGuardianBookingClassId(session.cls.id);
      return;
    }
    if (!onToggleBooking || bookingBusyId) return;
    setBookingBusyId(session.cls.id);
    setBookingFeedback(null);
    try {
      await onToggleBooking(session.cls.id);
      setBookingFeedback(
        session.cls.isBooked
          ? `Cancelled reservation for ${session.cls.title} (${session.dateShort}).`
          : `Registered for ${session.cls.title} on ${session.dateShort} at ${session.startTimeLabel}.`
      );
      setTimeout(() => setBookingFeedback(null), 4500);
    } finally {
      setBookingBusyId(null);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedTxnId(text);
    setTimeout(() => setCopiedTxnId(null), 2500);
  };

  const validStripeId = isRealStripeCustomerId(currentUser.stripeCustomerId)
    ? currentUser.stripeCustomerId
    : '';

  const [paymentSchedule, setPaymentSchedule] = useState<StripePaymentScheduleInfo | null>(null);
  const [loadingPaymentSchedule, setLoadingPaymentSchedule] = useState(false);
  const [scheduleRefreshNonce, setScheduleRefreshNonce] = useState(0);

  // Guardian Linked Athletes & Payment Schedules
  const guardianAthletes = useMemo(() => {
    const byId = new Map<string, UserProfile>();
    const cleanEmail = String(currentUser.email || '').trim().toLowerCase();
    managedAthletes.forEach((a) => {
      if (a && a.id && a.id !== currentUser.id) byId.set(a.id, a);
    });
    allUsers.forEach((u) => {
      if (
        u &&
        u.id &&
        u.id !== currentUser.id &&
        (u.guardianIds?.includes(currentUser.id) ||
          (cleanEmail &&
            u.guardianIds?.some((g) => String(g).trim().toLowerCase() === cleanEmail)) ||
          currentUser.managedAthleteIds?.includes(u.id))
      ) {
        if (!byId.has(u.id)) byId.set(u.id, u);
      }
    });
    if (Array.isArray(currentUser.dependents)) {
      currentUser.dependents.forEach((dep) => {
        if (!dep || !dep.id || byId.has(dep.id)) return;
        const depName = (dep.name || `${dep.firstName || ''} ${dep.lastName || ''}`).trim();
        const duplicateByName = Array.from(byId.values()).some(
          (existing) =>
            existing.name.trim().toLowerCase() === depName.toLowerCase() &&
            (!dep.dateOfBirth || !existing.dateOfBirth || existing.dateOfBirth === dep.dateOfBirth)
        );
        if (duplicateByName) return;
        byId.set(dep.id, {
          id: dep.id,
          firstName: dep.firstName,
          lastName: dep.lastName,
          name: depName || 'Student Athlete',
          email: dep.email || currentUser.email,
          phone: dep.phone || currentUser.phone,
          role: 'member',
          membershipType: (dep.membershipType || 'Trial Member') as any,
          belt: (dep.belt || 'White') as UserProfile['belt'],
          stripes: 0,
          academy: currentUser.academy,
          attendanceCount: 0,
          joinedDate: 'Recent',
          avatarUrl: dep.photoURL || currentUser.avatarUrl,
          dateOfBirth: dep.dateOfBirth,
          hasSignedWaiver: false,
          status: 'active',
          permissions: {
            videoLibrary: false,
            aiCoach: false,
            scheduleBooking: true,
            trainingJournal: false,
            digitalWaivers: true,
          },
          guardianIds: [currentUser.id],
        });
      });
    }
    return Array.from(byId.values());
  }, [
    managedAthletes,
    allUsers,
    currentUser.id,
    currentUser.email,
    currentUser.managedAthleteIds,
    currentUser.dependents,
    currentUser.academy,
    currentUser.avatarUrl,
    currentUser.phone,
  ]);

  const [selectedManagedAthleteId, setSelectedManagedAthleteId] = useState<string>('');
  const [athleteSchedules, setAthleteSchedules] = useState<
    Record<string, { loading: boolean; info: StripePaymentScheduleInfo | null }>
  >({});

  useEffect(() => {
    if (guardianAthletes.length === 0) {
      if (selectedManagedAthleteId) setSelectedManagedAthleteId('');
      return;
    }
    if (!guardianAthletes.some((a) => a.id === selectedManagedAthleteId)) {
      setSelectedManagedAthleteId(guardianAthletes[0].id);
    }
  }, [guardianAthletes, selectedManagedAthleteId]);

  const selectedManagedAthlete =
    guardianAthletes.find((a) => a.id === selectedManagedAthleteId) || guardianAthletes[0] || null;

  const waiverTargetOptions = useMemo(() => {
    if (guardianAthletes.length === 0) return [currentUser];
    const byId = new Map<string, UserProfile>();
    if (!isGuardianProfile) {
      byId.set(currentUser.id, currentUser);
    }
    guardianAthletes.forEach((ath) => {
      if (ath && ath.id && !byId.has(ath.id)) byId.set(ath.id, ath);
    });
    if (!byId.has(currentUser.id)) {
      byId.set(currentUser.id, currentUser);
    }
    return Array.from(byId.values());
  }, [isGuardianProfile, guardianAthletes, currentUser]);

  const [waiverTargetId, setWaiverTargetId] = useState<string>(currentUser.id);

  useEffect(() => {
    if (waiverTargetOptions.length <= 1) {
      setWaiverTargetId(currentUser.id);
      return;
    }
    setWaiverTargetId((prev) => {
      if (prev && waiverTargetOptions.some((u) => u.id === prev)) return prev;
      const firstUnsigned = guardianAthletes.find((ath) =>
        activeWaivers.some((w) => !hasSignedCurrentWaiverVersion(signatures, ath.id, w))
      );
      if (firstUnsigned) return firstUnsigned.id;
      return isGuardianProfile && guardianAthletes[0]
        ? guardianAthletes[0].id
        : currentUser.id;
    });
  }, [currentUser.id, isGuardianProfile, guardianAthletes, waiverTargetOptions, signatures, activeWaivers]);

  const activeWaiverTarget =
    waiverTargetOptions.find((u) => u.id === waiverTargetId) || currentUser;

  const guardianUnsignedWaiverSummary = useMemo(() => {
    const pendingTargets: Array<{ target: UserProfile; count: number; firstWaiver: WaiverDocument }> = [];
    if (!isGuardianProfile && guardianAthletes.length === 0) {
      if (unsignedProfileWaivers.length > 0 && unsignedProfileWaivers[0]) {
        pendingTargets.push({
          target: currentUser,
          count: unsignedProfileWaivers.length,
          firstWaiver: unsignedProfileWaivers[0],
        });
      }
    } else {
      for (const ath of guardianAthletes) {
        const missing = activeWaivers.filter(
          (w) => !hasSignedCurrentWaiverVersion(signatures, ath.id, w)
        );
        if (missing.length > 0) {
          pendingTargets.push({ target: ath, count: missing.length, firstWaiver: missing[0] });
        }
      }
      if (unsignedProfileWaivers.length > 0 && unsignedProfileWaivers[0]) {
        pendingTargets.push({
          target: currentUser,
          count: unsignedProfileWaivers.length,
          firstWaiver: unsignedProfileWaivers[0],
        });
      }
    }
    const total = pendingTargets.reduce((sum, item) => sum + item.count, 0);
    return { total, pendingTargets };
  }, [
    isGuardianProfile,
    currentUser,
    guardianAthletes,
    activeWaivers,
    signatures,
    unsignedProfileWaivers,
  ]);

  useEffect(() => {
    if (!isGuardianProfile || guardianAthletes.length === 0) return;
    let cancelled = false;

    guardianAthletes.forEach((ath) => {
      const isLocalDependent = ath.id.startsWith('dep-') || ath.id.startsWith('fam-');
      const athStripeId = isRealStripeCustomerId(ath.stripeCustomerId)
        ? ath.stripeCustomerId
        : '';
      const athEmail = String(ath.email || '').trim().toLowerCase();
      const canLookup =
        !isLocalDependent &&
        (Boolean(athStripeId) ||
          (athEmail.includes('@') &&
            !athEmail.endsWith('@stripe-import.local') &&
            !athEmail.endsWith('@guardian-managed.local')));

      if (!canLookup) {
        setAthleteSchedules((prev) => ({
          ...prev,
          [ath.id]: { loading: false, info: null },
        }));
        return;
      }

      setAthleteSchedules((prev) => ({
        ...prev,
        [ath.id]: { loading: true, info: prev[ath.id]?.info || null },
      }));

      fetchStripePaymentScheduleApi({
        targetUid: ath.id,
        stripeCustomerId: athStripeId || undefined,
        email: athEmail || undefined,
      })
        .then((info) => {
          if (!cancelled) {
            setAthleteSchedules((prev) => ({
              ...prev,
              [ath.id]: { loading: false, info },
            }));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setAthleteSchedules((prev) => ({
              ...prev,
              [ath.id]: { loading: false, info: null },
            }));
          }
        });
    });

    return () => {
      cancelled = true;
    };
  }, [isGuardianProfile, guardianAthletes, scheduleRefreshNonce]);

  useEffect(() => {
    let cancelled = false;
    const isDependentContext =
      currentUser.id.startsWith('dep-') || currentUser.id.startsWith('fam-');
    const cleanEmail = String(currentUser.email || '').trim().toLowerCase();
    const hasLookupTarget =
      !isDependentContext &&
      !isGuardianProfile &&
      (Boolean(validStripeId) ||
        (cleanEmail.includes('@') &&
          !cleanEmail.endsWith('@stripe-import.local') &&
          !cleanEmail.endsWith('@guardian-managed.local')));

    if (!hasLookupTarget) {
      setPaymentSchedule(null);
      setLoadingPaymentSchedule(false);
      return;
    }

    setLoadingPaymentSchedule(true);
    fetchStripePaymentScheduleApi({
      targetUid: currentUser.id,
      stripeCustomerId: validStripeId || undefined,
      email: cleanEmail || undefined,
    })
      .then((info) => {
        if (!cancelled) {
          setPaymentSchedule(info);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPaymentSchedule(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingPaymentSchedule(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [currentUser.id, validStripeId, currentUser.email, isGuardianProfile, scheduleRefreshNonce]);

  return (
    <div className="space-y-6 pb-12">
      {/* Unsigned Waiver Warning Banner */}
      {guardianUnsignedWaiverSummary.total > 0 && (
        <div className="bg-zinc-900 border border-red-600/45 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5 text-xs font-bold text-red-300">
            <AlertTriangle className="w-4 h-4 text-red-500 shrink-0" />
            <span>
              {guardianUnsignedWaiverSummary.pendingTargets.some((p) => p.target.id !== currentUser.id)
                ? `Action needed: ${guardianUnsignedWaiverSummary.total} waiver${
                    guardianUnsignedWaiverSummary.total === 1 ? '' : 's'
                  } pending signature (including student athletes)`
                : `Review and sign your waiver (${guardianUnsignedWaiverSummary.total} pending)`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              const firstPending = guardianUnsignedWaiverSummary.pendingTargets[0];
              if (firstPending) {
                setWaiverTargetId(firstPending.target.id);
              }
              if (profileTab === 'waivers' && onSignWaiver && firstPending?.firstWaiver) {
                setSigningWaiver(firstPending.firstWaiver);
              } else {
                setProfileTab('waivers');
              }
            }}
            className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-black uppercase tracking-wider transition-colors inline-flex items-center gap-1.5 shrink-0"
          >
            <span>Open Waivers</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 7-Day Free Trial Notice Banner */}
      {isTrialExpired && (
        <div className="p-5 rounded-2xl bg-zinc-900 border border-red-600/50 shadow-lg shadow-red-600/10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-600/20 border border-red-600/40 flex items-center justify-center text-red-500 shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-black uppercase text-white">Your 7-Day Free Trial Has Ended</div>
              <p className="text-xs text-zinc-300 mt-0.5">
                Your trial mat access has concluded. Please select a membership plan from the store or speak with academy staff to continue training.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {onNavigateTab && (
              <button
                type="button"
                onClick={() => onNavigateTab('membership-store')}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors shadow flex items-center gap-1.5"
              >
                <span>Online Store</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {isTrialMember && !isTrialExpired && (
        <div className="p-4 rounded-xl bg-zinc-900 border border-amber-500/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-mono text-amber-300">
            <Clock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>7-Day Free Trial Active:</strong> Day {elapsedDays + 1} of 7 ({trialDaysRemaining} days remaining)
            </span>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('membership-store')}
              className="text-xs font-bold text-amber-400 hover:text-amber-300 transition-colors"
            >
              Browse Plans →
            </button>
          )}
        </div>
      )}

      {/* Top Profile Header Bar (Image 3 Dark Style) */}
      <div className="wtx-hero wtx-profile-hero bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4 sm:gap-5 overflow-hidden">
        <div className="flex flex-row items-center gap-3.5 sm:gap-4 min-w-0 max-w-full">
          {avatarUrl && (avatarUrl.startsWith('http') || avatarUrl.startsWith('data:')) ? (
            <img
              src={avatarUrl}
              alt={currentUser.name}
              className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-red-600/50 shadow shrink-0"
            />
          ) : (
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-zinc-950 border-2 border-red-600/50 flex items-center justify-center text-white font-black text-lg sm:text-xl shadow shrink-0">
              {initials}
            </div>
          )}
          <div className="space-y-1 min-w-0 max-w-full">
            <p className="text-xs text-zinc-200">Welcome back,</p>
            <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
              <h1 className="text-lg sm:text-xl xl:text-2xl font-black uppercase text-white tracking-wide leading-tight break-words">
                {currentUser.name}
              </h1>
              <span
                className={`px-2 sm:px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider shrink-0 ${
                  currentUser.status === 'active'
                    ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                    : currentUser.status === 'suspended'
                    ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                    : 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                }`}
              >
                {currentUser.status === 'active'
                  ? 'Approved Active'
                  : currentUser.status === 'suspended'
                  ? 'Suspended'
                  : 'Pending Approval'}
              </span>
            </div>
            <div className="text-[11px] sm:text-xs font-mono text-zinc-400 break-all">{currentUser.email}</div>
            <div className="flex flex-wrap items-center gap-2 mt-1">
              <span className="text-[11px] sm:text-xs font-bold text-zinc-400 whitespace-nowrap shrink-0">
                Member Role:
              </span>
              <span className="text-[11px] sm:text-xs font-black uppercase px-2 py-0.5 rounded bg-red-600/15 text-red-400 border border-red-600/30 whitespace-nowrap">
                {headerMemberTypeLabel}
              </span>
              {showBeltRankForCurrent && <span className="inline-flex items-center gap-2 text-xs text-white"><BeltBar belt={currentUser.belt} stripes={currentUser.stripes} />{currentUser.belt} Belt</span>}
            </div>
          </div>
        </div>

        {/* Navigation Tabs + Edit Profile Button */}
        <div className="wtx-profile-actions flex flex-wrap items-center gap-2.5 sm:gap-3 max-w-full min-w-0 justify-start">
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 bg-zinc-950 border border-zinc-800 rounded-xl p-1 sm:p-1.5 max-w-full min-w-0">
            <button
              type="button"
              onClick={() => setProfileTab('overview')}
              className={`px-2.5 sm:px-3 xl:px-3.5 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-[11px] xl:text-xs font-black uppercase tracking-wide flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                profileTab === 'overview'
                  ? 'bg-red-600 text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <User className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Overview</span>
            </button>
            {showBeltRankForCurrent && (
              <button
                type="button"
                onClick={() => setProfileTab('requirements')}
                className={`px-2.5 sm:px-3 xl:px-3.5 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-[11px] xl:text-xs font-black uppercase tracking-wide flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  profileTab === 'requirements'
                    ? 'bg-red-600 text-white shadow'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Award className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>Promotion Requirements</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setProfileTab('waivers')}
              className={`px-2.5 sm:px-3 xl:px-3.5 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-[11px] xl:text-xs font-black uppercase tracking-wide flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                profileTab === 'waivers'
                  ? 'bg-red-600 text-white shadow'
                  : guardianUnsignedWaiverSummary.total > 0
                  ? 'bg-red-600/15 text-red-300 border border-red-500/50 hover:bg-red-600/25 hover:text-white'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              {guardianUnsignedWaiverSummary.total > 0 ? (
                <AlertTriangle
                  className={`w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0 ${
                    profileTab === 'waivers' ? 'text-amber-300' : 'text-red-400'
                  }`}
                />
              ) : (
                <FileText className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              )}
              <span>Waivers</span>
              {guardianUnsignedWaiverSummary.total > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[9px] font-black leading-none ${
                    profileTab === 'waivers'
                      ? 'bg-white text-red-600'
                      : 'bg-red-600 text-white'
                  }`}
                >
                  {guardianUnsignedWaiverSummary.total}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setProfileTab('purchases')}
              className={`px-2.5 sm:px-3 xl:px-3.5 py-1.5 sm:py-2 rounded-lg text-[10px] sm:text-[11px] xl:text-xs font-black uppercase tracking-wide flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                profileTab === 'purchases'
                  ? 'bg-red-600 text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <CreditCard className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Purchases</span>
            </button>
          </div>

          <button
            type="button"
            onClick={openEditModal}
            className="px-3 sm:px-3.5 xl:px-4 py-2 sm:py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-[10px] sm:text-[11px] xl:text-xs font-black uppercase tracking-wide border border-zinc-700 flex items-center gap-1.5 sm:gap-2 transition-colors shadow-sm whitespace-nowrap shrink-0"
          >
            <Edit3 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-red-500 shrink-0" />
            <span>Edit Profile</span>
          </button>
        </div>
      </div>

      {saveSuccessMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{saveSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveSuccessMsg(null)}
            className="text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* OVERVIEW TAB: DARK THEME — LEFT: NEXT 4 TRAINING SESSIONS | RIGHT: MEMBERSHIP & RANK | BOTTOM: NEWS BAR */}
      {profileTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Frame: Next 4 Training Sessions on Calendar (Clickable to Register) */}
          <div className="lg:col-span-7 bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 shrink-0">
                  <Calendar className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-black uppercase tracking-wider text-white">
                    Next 4 Training Sessions
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Click any upcoming day to reserve or cancel your spot on the mat roster.
                  </p>
                </div>
              </div>

              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('schedule')}
                  className="text-xs font-bold text-red-400 hover:text-red-300 inline-flex items-center gap-1 transition-colors"
                >
                  <span>Full Schedule</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {bookingFeedback && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-2">
                <CalendarCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{bookingFeedback}</span>
              </div>
            )}

            {nextFourSessions.length === 0 ? (
              <div className="p-8 rounded-xl bg-zinc-950 border border-zinc-800 text-center space-y-3">
                <p className="text-xs text-zinc-400">
                  No upcoming training sessions are scheduled on the calendar yet.
                </p>
                {onNavigateTab && (
                  <button
                    type="button"
                    onClick={() => onNavigateTab('schedule')}
                    className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider transition-colors"
                  >
                    Open Class Schedule
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                {nextFourSessions.map((session) => {
                  const { cls } = session;
                  const isBusy = bookingBusyId === cls.id;
                  const reservedAthletesForCls = isGuardianNoneMember
                    ? guardianAthletes.filter((a) => (cls.bookedUserIds || []).includes(a.id))
                    : [];
                  const isBooked = isGuardianNoneMember
                    ? reservedAthletesForCls.length > 0
                    : Boolean(cls.isBooked);
                  const techniqueLabel = cls.techniqueTitle?.trim() || cls.title;

                  return (
                    <button
                      key={`${cls.id}-${session.dateShort}`}
                      type="button"
                      disabled={isBusy || (!isGuardianNoneMember && !onToggleBooking)}
                      onClick={() => handleSessionRegistrationClick(session)}
                      className={`w-full text-left p-4 rounded-xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group ${
                        isBooked
                          ? 'bg-emerald-950/20 border-emerald-500/40 hover:border-emerald-400'
                          : 'bg-zinc-950 border-zinc-800 hover:border-red-600/60 hover:bg-zinc-950/90'
                      }`}
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        {/* Compact Date Tile */}
                        <div className="w-14 py-2 rounded-xl bg-zinc-900 border border-zinc-800 group-hover:border-zinc-700 text-center shrink-0">
                          <div className="text-[10px] font-mono font-bold text-zinc-400 uppercase">
                            {session.dowShort}
                          </div>
                          <div className="text-lg font-black text-white leading-tight font-mono">
                            {session.dayNum}
                          </div>
                          <div className="text-[10px] font-mono text-zinc-500 uppercase">
                            {session.monthShort}
                          </div>
                        </div>

                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-mono font-bold text-zinc-300">
                              {session.fullDateLabel}
                            </span>
                            <span className="text-zinc-600">·</span>
                            <span className="text-xs font-mono font-black text-white inline-flex items-center gap-1">
                              <Clock className="w-3 h-3 text-red-500" />
                              {session.startTimeLabel}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded border ${
                                cls.type === 'No-Gi'
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                  : 'bg-red-600/15 text-red-400 border-red-600/35'
                              }`}
                            >
                              {cls.type}
                            </span>
                            <span className="text-sm font-black text-white group-hover:text-red-400 transition-colors">
                              {techniqueLabel}
                            </span>
                          </div>

                          {cls.techniqueTitle && cls.title && cls.techniqueTitle !== cls.title && (
                            <div className="text-[11px] font-mono text-zinc-400 truncate">
                              {cls.title} · {cls.instructor}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 self-end sm:self-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                            isBooked
                              ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                              : 'bg-red-600 group-hover:bg-red-500 text-white shadow'
                          }`}
                        >
                          {isBusy ? (
                            'Saving...'
                          ) : isBooked ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>
                                {isGuardianNoneMember
                                  ? `Reserved (${reservedAthletesForCls.length})`
                                  : 'Registered'}
                              </span>
                            </>
                          ) : (
                            isGuardianNoneMember ? 'Reserve Class' : 'Click to Register'
                          )}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Frame: Guardian Athlete Profiles OR Membership & Rank Details */}
          {isGuardianProfile ? (
            <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5 shadow-sm">
              <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-4">
                <div>
                  <h2 className="text-base font-black uppercase tracking-wider text-white">
                    Athlete Profiles
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Athlete profiles you have permission to access.
                  </p>
                </div>
                <span className="text-[11px] font-mono font-bold uppercase px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shrink-0">
                  {guardianAthletes.length} Athlete{guardianAthletes.length === 1 ? '' : 's'}
                </span>
              </div>

              {guardianAthletes.length === 0 ? (
                <div className="p-5 rounded-xl bg-zinc-950 border border-zinc-800 text-center space-y-3">
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    No athlete profiles are linked to your guardian account yet. Academy staff can assign existing athletes or create athlete profiles under your guardianship.
                  </p>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('family')}
                      className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-black uppercase tracking-wider border border-zinc-700"
                    >
                      Open Family Tab →
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Selectable Athlete Tabs */}
                  <div className="flex flex-wrap gap-2">
                    {guardianAthletes.map((ath) => {
                      const active = selectedManagedAthlete?.id === ath.id;
                      const showAthBelt = !isNoBeltRankUser(ath);
                      return (
                        <button
                          key={ath.id}
                          type="button"
                          onClick={() => setSelectedManagedAthleteId(ath.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-black tracking-wide border transition-colors inline-flex items-center gap-2.5 ${
                            active
                              ? 'bg-red-600 text-white border-red-500 shadow'
                              : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white'
                          }`}
                        >
                          <span>{ath.name}</span>
                          {showAthBelt && (
                            <BeltBar belt={ath.belt || 'White'} stripes={ath.stripes || 0} />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {selectedManagedAthlete &&
                    (() => {
                      const summary = resolveUserMembershipSummary(
                        selectedManagedAthlete,
                        membershipConfigs,
                        transactions
                      );
                      const schedEntry = athleteSchedules[selectedManagedAthlete.id];
                      const sched = schedEntry?.info || null;
                      const isCheckingSched = Boolean(schedEntry?.loading);
                      const athHasAdminOverride = hasAdminBillingOverride(selectedManagedAthlete);
                      const athAutoPayOn = Boolean(selectedManagedAthlete.customAutoPay);
                      const athEffectiveNextDue = athHasAdminOverride
                        ? computeEffectiveNextDueDate(
                            selectedManagedAthlete.membershipBillingStartDate,
                            summary.billingLabel,
                            athAutoPayOn
                          )
                        : null;
                      const autoPaySet = athHasAdminOverride
                        ? athAutoPayOn
                        : Boolean(
                            sched?.hasActiveSchedule &&
                              !sched.cancelAtPeriodEnd &&
                              sched.status !== 'paused'
                          );
                      const showSelectedAthBelt = !isNoBeltRankUser(selectedManagedAthlete);
                      const selectedAthUnsignedCount = activeWaivers.filter(
                        (w) => !hasSignedCurrentWaiverVersion(signatures, selectedManagedAthlete.id, w)
                      ).length;

                      return (
                        <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-4">
                          {/* Name & Belt Rank */}
                          <div className="space-y-2 border-b border-zinc-800/80 pb-3.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-base font-black text-white">
                                {selectedManagedAthlete.name}
                              </span>
                              <span className="text-[11px] font-mono font-bold uppercase text-emerald-400">
                                {selectedManagedAthlete.status === 'active'
                                  ? 'Active'
                                  : selectedManagedAthlete.status === 'suspended'
                                  ? 'Suspended'
                                  : 'Pending'}
                              </span>
                            </div>
                            {showSelectedAthBelt && (
                              <div className="flex flex-wrap items-center gap-3">
                                <BeltBar
                                  belt={selectedManagedAthlete.belt || 'White'}
                                  stripes={selectedManagedAthlete.stripes || 0}
                                />
                                <span className="text-xs font-bold text-zinc-200">
                                  {selectedManagedAthlete.belt || 'White'} Belt,{' '}
                                  {selectedManagedAthlete.stripes || 0}{' '}
                                  {(selectedManagedAthlete.stripes || 0) === 1
                                    ? 'Stripe'
                                    : 'Stripes'}
                                </span>
                              </div>
                            )}
                          </div>

                          {/* Membership Type & Membership Fee */}
                          <div className="space-y-1">
                            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                              Membership &amp; Fee
                            </div>
                            <div className="text-sm font-black text-white flex flex-wrap items-baseline gap-1.5">
                              <span>{summary.normalizedType}</span>
                              <span className="text-zinc-500">-</span>
                              <span className="text-emerald-400 font-mono tabular-nums">
                                ${summary.rate.toFixed(2)}
                              </span>
                              {summary.billingLabel && summary.billingLabel !== 'None' && (
                                <span className="text-[11px] font-mono text-zinc-400 font-normal">
                                  ({summary.billingLabel})
                                </span>
                              )}
                              {selectedManagedAthlete.familySpot && (
                                <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/35 text-[10px] font-bold text-purple-300">
                                  {selectedManagedAthlete.familySpot}
                                </span>
                              )}
                            </div>
                            {selectedManagedAthlete.familyPriceNotice && (
                              <div className="mt-1.5 p-2.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-[11px] text-amber-200 leading-snug">
                                {selectedManagedAthlete.familyPriceNotice}
                              </div>
                            )}
                            {selectedManagedAthlete.customSaleAccess && (
                              <div className="mt-1.5 p-2.5 rounded-lg bg-blue-600/15 border border-blue-500/35 text-[11px] text-blue-200 space-y-0.5">
                                <div className="font-black text-white uppercase tracking-wider text-[10px]">
                                  Custom Pass: {selectedManagedAthlete.customSaleAccess.saleName}
                                </div>
                                <div className="font-mono text-[10px] text-blue-300">
                                  ${Number(selectedManagedAthlete.customSaleAccess.amount || 0).toFixed(2)} ·{' '}
                                  {selectedManagedAthlete.customSaleAccess.durationLabel} · Expires{' '}
                                  {selectedManagedAthlete.customSaleAccess.expiryDate}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Next Payment Due Date & Auto-Pay Status */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                Next Payment Due Date
                              </div>
                              {!athHasAdminOverride && (
                                <button
                                  type="button"
                                  disabled={isCheckingSched}
                                  onClick={() => setScheduleRefreshNonce((n) => n + 1)}
                                  className="text-[10px] font-mono font-bold text-zinc-400 hover:text-white inline-flex items-center gap-1 disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`w-3 h-3 ${isCheckingSched ? 'animate-spin' : ''}`}
                                  />
                                  <span>{isCheckingSched ? 'Checking...' : 'Refresh'}</span>
                                </button>
                              )}
                            </div>

                            {athHasAdminOverride ? (
                              <div className="space-y-1.5">
                                <div className="text-sm font-bold text-white">
                                  {athEffectiveNextDue
                                    ? formatDateDisplay(athEffectiveNextDue)
                                    : 'No payment date scheduled'}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                                      athAutoPayOn
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                        : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                                    }`}
                                  >
                                    {athAutoPayOn ? 'Auto-Pay On' : 'Auto-Pay Off'}
                                  </span>
                                  <span className="text-[11px] font-mono text-zinc-400">
                                    ${summary.rate.toFixed(2)}
                                    {summary.billingLabel && summary.billingLabel !== 'None'
                                      ? ` · ${summary.billingLabel}`
                                      : ''}
                                  </span>
                                </div>
                              </div>
                            ) : isCheckingSched ? (
                              <div className="text-xs font-mono text-zinc-400">
                                Checking Stripe payment schedule...
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <div className="text-sm font-bold text-white">
                                  {sched?.nextPaymentDate
                                    ? formatDateDisplay(sched.nextPaymentDate)
                                    : 'No payment date scheduled'}
                                </div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                                      autoPaySet
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                        : sched?.cancelAtPeriodEnd
                                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                                        : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                                    }`}
                                  >
                                    {autoPaySet
                                      ? 'Auto-Pay Set'
                                      : sched?.cancelAtPeriodEnd
                                      ? 'Auto-Pay Cancelled'
                                      : sched?.status === 'paused'
                                      ? 'Auto-Pay Paused'
                                      : 'Auto-Pay Not Set'}
                                  </span>
                                  {sched?.hasActiveSchedule &&
                                    typeof sched.amount === 'number' && (
                                      <span className="text-[11px] font-mono text-zinc-400">
                                        ${sched.amount.toFixed(2)}
                                        {sched.intervalLabel ? ` / ${sched.intervalLabel}` : ''}
                                      </span>
                                    )}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* Student Waiver Status & Guardian Actions */}
                          <div className="pt-2 border-t border-zinc-800/80 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                                Athlete Waivers
                              </div>
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider border ${
                                  selectedAthUnsignedCount > 0
                                    ? 'bg-red-600/15 text-red-300 border-red-500/40'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                }`}
                              >
                                {selectedAthUnsignedCount > 0
                                  ? `${selectedAthUnsignedCount} Unsigned`
                                  : 'All Signed'}
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setWaiverTargetId(selectedManagedAthlete.id);
                                  setProfileTab('waivers');
                                }}
                                className={`flex-1 py-2.5 px-3.5 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors border ${
                                  selectedAthUnsignedCount > 0
                                    ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40'
                                    : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
                                }`}
                              >
                                <PenTool className="w-3.5 h-3.5" />
                                <span>
                                  {selectedAthUnsignedCount > 0
                                    ? `Sign Waivers (${selectedAthUnsignedCount})`
                                    : 'View Waivers'}
                                </span>
                              </button>

                              {onSelectManagedAthlete && (
                                <button
                                  type="button"
                                  onClick={() => onSelectManagedAthlete(selectedManagedAthlete)}
                                  className="flex-1 py-2.5 px-3.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors shadow"
                                >
                                  <span>Manage {selectedManagedAthlete.name}&apos;s Profile</span>
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                </div>
              )}
            </div>
          ) : (
          <div className="lg:col-span-5 bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-zinc-800 pb-4">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black uppercase tracking-wider text-white">
                  {showBeltRankForCurrent ? 'Membership & Rank' : 'Membership Details'}
                </h2>
                <Lock className="w-3.5 h-3.5 text-zinc-500" />
              </div>
              <span
                className={`text-[11px] font-mono font-bold uppercase ${
                  currentUser.status === 'active'
                    ? 'text-emerald-400'
                    : currentUser.status === 'suspended'
                    ? 'text-red-400'
                    : 'text-amber-400'
                }`}
              >
                {currentUser.status === 'active'
                  ? 'Active'
                  : currentUser.status === 'suspended'
                  ? 'Suspended'
                  : 'Pending Approval'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Memberships:
                  </div>
                  {isAdminViewer && !isEditingRate && (
                    <button
                      type="button"
                      onClick={() => {
                        setRateInput(membershipRate.toFixed(2));
                        setRateFeedback(null);
                        setIsEditingRate(true);
                      }}
                      className="text-[11px] font-bold text-zinc-400 hover:text-white inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 hover:border-zinc-700 transition-colors"
                    >
                      <Edit3 className="w-3 h-3 text-red-400" />
                      <span>Edit Price</span>
                    </button>
                  )}
                </div>

                <div className="text-base font-black text-white flex flex-wrap items-baseline gap-2">
                  <span>{normalizedMembershipType}</span>
                  <span className="text-zinc-500">-</span>
                  <span className="text-emerald-400 font-mono tabular-nums">
                    ${membershipRate.toFixed(2)}
                  </span>
                  {activeBillingLabel && activeBillingLabel !== 'None' && (
                    <span className="text-[11px] font-mono text-zinc-400 font-normal">
                      ({activeBillingLabel})
                    </span>
                  )}
                  {currentUser.familySpot && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/35">
                      {currentUser.familySpot}
                    </span>
                  )}
                  {hasCustomRate && (
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      Custom Rate
                    </span>
                  )}
                </div>

                {currentUser.familyPriceNotice && (
                  <div className="mt-2 p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-200 leading-relaxed flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>{currentUser.familyPriceNotice}</span>
                  </div>
                )}

                {currentUser.customSaleAccess && (
                  <div className="mt-2 p-3 rounded-xl bg-blue-600/15 border border-blue-500/35 text-xs text-blue-200 space-y-1">
                    <div className="font-black uppercase tracking-wider text-white text-[11px]">
                      Active Custom Pass: {currentUser.customSaleAccess.saleName}
                    </div>
                    <div className="text-[11px] font-mono text-blue-300">
                      ${Number(currentUser.customSaleAccess.amount || 0).toFixed(2)} ·{' '}
                      {currentUser.customSaleAccess.durationLabel} · Active until{' '}
                      {currentUser.customSaleAccess.expiryDate}
                    </div>
                  </div>
                )}

                {isAdminViewer && isEditingRate && (
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2.5 mt-2">
                    <div className="text-[10px] font-mono uppercase text-zinc-400">
                      Set Custom Price for This Member ($0.00 or any amount)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[110px]">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400">
                          $
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={rateInput}
                          onChange={(e) => setRateInput(e.target.value)}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-lg pl-6 pr-2.5 py-1.5 text-xs font-mono font-bold text-emerald-400 focus:outline-none focus:border-red-600"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => setRateInput('0.00')}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-mono font-bold text-zinc-300"
                      >
                        $0.00
                      </button>
                      <button
                        type="button"
                        disabled={savingRate}
                        onClick={async () => {
                          const parsed = parseFloat(rateInput);
                          const finalRate = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
                          setSavingRate(true);
                          setRateFeedback(null);
                          try {
                            if (onUpdateMemberRate) {
                              await onUpdateMemberRate(currentUser.id, finalRate);
                            } else {
                              await updateMemberProfileAdminInDb(currentUser.id, {
                                customMembershipRate: finalRate,
                              });
                              onUpdateCurrentUser?.({
                                ...currentUser,
                                customMembershipRate: finalRate,
                              });
                            }
                            setIsEditingRate(false);
                            setRateFeedback({
                              type: 'success',
                              msg: `Membership price updated to $${finalRate.toFixed(2)}.`,
                            });
                            setTimeout(() => setRateFeedback(null), 4000);
                          } catch (err: any) {
                            setRateFeedback({
                              type: 'error',
                              msg: err?.message || 'Unable to update price.',
                            });
                          } finally {
                            setSavingRate(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-black uppercase tracking-wider disabled:opacity-50"
                      >
                        {savingRate ? 'Saving...' : 'Save'}
                      </button>
                      {hasCustomRate && (
                        <button
                          type="button"
                          disabled={savingRate}
                          onClick={async () => {
                            setSavingRate(true);
                            setRateFeedback(null);
                            try {
                              if (onUpdateMemberRate) {
                                await onUpdateMemberRate(currentUser.id, null);
                              } else {
                                await updateMemberProfileAdminInDb(currentUser.id, {
                                  customMembershipRate: null,
                                });
                                onUpdateCurrentUser?.({
                                  ...currentUser,
                                  customMembershipRate: undefined,
                                });
                              }
                              setIsEditingRate(false);
                              setRateFeedback({
                                type: 'success',
                                msg: `Reset to synced plan rate ($${syncedPurchaseRate.toFixed(2)}).`,
                              });
                              setTimeout(() => setRateFeedback(null), 4000);
                            } catch (err: any) {
                              setRateFeedback({
                                type: 'error',
                                msg: err?.message || 'Unable to reset price.',
                              });
                            } finally {
                              setSavingRate(false);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-bold"
                        >
                          Reset Default
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsEditingRate(false)}
                        className="px-2 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-400 text-[11px] font-bold"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {rateFeedback && (
                  <div
                    className={`text-[11px] font-bold mt-1 ${
                      rateFeedback.type === 'success' ? 'text-emerald-400' : 'text-red-400'
                    }`}
                  >
                    {rateFeedback.msg}
                  </div>
                )}
              </div>

              {showBeltRankForCurrent && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Belt Rank
                  </div>
                  <div className="flex items-center gap-3">
                    <BeltBar belt={currentUser.belt} stripes={currentUser.stripes} />
                    <span className="text-sm font-black text-white">
                      {currentUser.belt} Belt, {currentUser.stripes}{' '}
                      {currentUser.stripes === 1 ? 'Stripe' : 'Stripes'}
                    </span>
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Classes Attended · {currentMonthYearName}
                </div>
                <div className="text-xl font-black font-mono text-white">
                  {monthlyClassesAttended}
                </div>
              </div>

              <div className={`grid ${showBeltRankForCurrent ? 'grid-cols-2' : 'grid-cols-1'} gap-4 pt-1`}>
                {showBeltRankForCurrent && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Promotion Date
                    </div>
                    <div className="text-sm font-bold text-white">
                      {formatDateDisplay(currentUser.beltPromotionDate, 'Not recorded')}
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Member Since
                  </div>
                  <div className="text-sm font-bold text-white">
                    {formatDateDisplay(currentUser.joinedDate, 'Not recorded')}
                  </div>
                </div>
              </div>

              {(() => {
                const usingAdminOverride = hasAdminBillingOverride(currentUser);
                const adminAutoPayOn = Boolean(currentUser.customAutoPay);
                const adminNextDueIso = usingAdminOverride
                  ? computeEffectiveNextDueDate(
                      currentUser.membershipBillingStartDate,
                      activeBillingLabel,
                      adminAutoPayOn
                    )
                  : null;

                return (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        Next Payment Date
                      </div>
                      {!usingAdminOverride &&
                        (validStripeId ||
                          (currentUser.email &&
                            !currentUser.email.endsWith('@stripe-import.local'))) && (
                          <button
                            type="button"
                            disabled={loadingPaymentSchedule}
                            onClick={() => setScheduleRefreshNonce((n) => n + 1)}
                            className="text-[10px] font-mono font-bold text-zinc-400 hover:text-white inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                            title="Refresh Stripe payment schedule"
                          >
                            <RefreshCw
                              className={`w-3 h-3 ${loadingPaymentSchedule ? 'animate-spin' : ''}`}
                            />
                            <span>{loadingPaymentSchedule ? 'Checking...' : 'Refresh'}</span>
                          </button>
                        )}
                    </div>

                    {usingAdminOverride ? (
                      <div className="space-y-1.5">
                        <div className="text-sm font-bold text-emerald-400">
                          {adminNextDueIso
                            ? formatDateDisplay(adminNextDueIso)
                            : 'No payment date scheduled'}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider border ${
                              adminAutoPayOn
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : 'bg-zinc-800 text-zinc-300 border-zinc-700'
                            }`}
                          >
                            {adminAutoPayOn ? 'Auto-Pay On' : 'Auto-Pay Off'}
                          </span>
                          <span className="text-[11px] font-mono text-zinc-400">
                            ${membershipRate.toFixed(2)}
                            {activeBillingLabel && activeBillingLabel !== 'None'
                              ? ` · ${activeBillingLabel}`
                              : ''}
                          </span>
                        </div>
                        {currentUser.membershipBillingStartDate &&
                          adminNextDueIso &&
                          currentUser.membershipBillingStartDate !== adminNextDueIso && (
                            <div className="text-[11px] font-mono text-zinc-500">
                              Cycle started{' '}
                              {formatDateDisplay(currentUser.membershipBillingStartDate)}
                            </div>
                          )}
                      </div>
                    ) : loadingPaymentSchedule ? (
                      <div className="text-xs font-mono text-zinc-400">
                        Checking Stripe payment schedule...
                      </div>
                    ) : paymentSchedule?.error ? (
                      <div className="text-xs text-zinc-400">
                        Unable to load Stripe payment schedule right now.
                      </div>
                    ) : paymentSchedule?.status === 'paused' ? (
                      <div className="text-sm font-bold text-amber-400">
                        Auto-pay paused in Stripe
                      </div>
                    ) : paymentSchedule?.nextPaymentDate ? (
                      <div className="space-y-0.5">
                        <div
                          className={`text-sm font-bold ${
                            paymentSchedule.status === 'past_due' ||
                            paymentSchedule.status === 'unpaid'
                              ? 'text-amber-400'
                              : paymentSchedule.cancelAtPeriodEnd
                              ? 'text-amber-300'
                              : 'text-emerald-400'
                          }`}
                        >
                          {paymentSchedule.cancelAtPeriodEnd ? 'Ends ' : ''}
                          {formatDateDisplay(paymentSchedule.nextPaymentDate)}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400">
                          {paymentSchedule.cancelAtPeriodEnd
                            ? 'Auto-renewal cancelled in Stripe'
                            : paymentSchedule.status === 'past_due' ||
                              paymentSchedule.status === 'unpaid'
                            ? `Payment ${paymentSchedule.status.replace('_', ' ')}${
                                typeof paymentSchedule.amount === 'number'
                                  ? ` · $${paymentSchedule.amount.toFixed(2)}`
                                  : ''
                              }`
                            : paymentSchedule.status === 'trialing'
                            ? `Trial ends · ${
                                typeof paymentSchedule.amount === 'number'
                                  ? `$${paymentSchedule.amount.toFixed(2)}`
                                  : `$${membershipRate.toFixed(2)}`
                              }${
                                paymentSchedule.intervalLabel
                                  ? ` (${paymentSchedule.intervalLabel})`
                                  : ''
                              }`
                            : `${
                                typeof paymentSchedule.amount === 'number'
                                  ? `$${paymentSchedule.amount.toFixed(2)}`
                                  : `$${membershipRate.toFixed(2)}`
                              }${
                                paymentSchedule.intervalLabel
                                  ? ` · ${paymentSchedule.intervalLabel} Auto-Pay`
                                  : ''
                              }`}
                        </div>
                      </div>
                    ) : (
                      <div className="text-sm font-bold text-zinc-400">
                        {currentUser.role === 'admin' || currentUser.role === 'coach'
                          ? 'Staff Account (No Billing)'
                          : 'No recurring Stripe payment scheduled'}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            <div className="border-t border-zinc-800 pt-4 space-y-1">
              <div className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                Stripe Customer Profile
              </div>
              <div className="text-xs text-zinc-400">
                {validStripeId ? (
                  <span>
                    Linked ID:{' '}
                    <strong className="font-mono text-emerald-400 select-all">{validStripeId}</strong>
                  </span>
                ) : paymentSchedule?.stripeCustomerId ? (
                  <span>
                    Linked ID:{' '}
                    <strong className="font-mono text-emerald-400 select-all">
                      {paymentSchedule.stripeCustomerId}
                    </strong>
                  </span>
                ) : (
                  <span>Customer ID is automatically synced on store checkout or login.</span>
                )}
              </div>
            </div>
          </div>
          )}
          </div>

          {/* Full-Width Long Bar Below: Latest 3 News Updates */}
          {(() => {
            const latestThreeNews = [...announcements]
              .sort((a, b) => {
                const timeA = a.createdAtMs || Date.parse(a.date) || 0;
                const timeB = b.createdAtMs || Date.parse(b.date) || 0;
                if (timeB !== timeA) return timeB - timeA;
                return b.id.localeCompare(a.id);
              })
              .slice(0, 3);

            const getNewsExcerpt = (content: string) => {
              const firstSection = content.split(/\n\s*\n/)[0]?.trim() || content.trim();
              if (firstSection.length <= 145) return firstSection;
              return `${firstSection.slice(0, 142).trimEnd()}...`;
            };

            return (
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3.5">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 shrink-0">
                      <Megaphone className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-black uppercase tracking-wider text-white">
                        News
                      </h2>
                      <p className="text-xs text-zinc-400">
                        Latest academy updates and announcements.
                      </p>
                    </div>
                  </div>
                  {onNavigateTab && announcements.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('news')}
                      className="text-xs font-bold text-red-400 hover:text-red-300 inline-flex items-center gap-1 transition-colors"
                    >
                      <span>All News</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {latestThreeNews.length === 0 ? (
                  <div className="p-5 rounded-xl bg-zinc-950 border border-zinc-800 text-center">
                    <p className="text-xs sm:text-sm text-zinc-400">
                      No new updates right now. Check back later for news updates.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {latestThreeNews.map((ann) => {
                      const imgCount = Array.isArray(ann.imageUrls) ? ann.imageUrls.length : 0;
                      return (
                        <div
                          key={ann.id}
                          className={`p-4 rounded-xl bg-zinc-950 border flex flex-col justify-between gap-3 ${
                            ann.priority === 'urgent'
                              ? 'border-red-600/50'
                              : 'border-zinc-800'
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                              <span
                                className={`px-2 py-0.5 rounded font-black uppercase tracking-wider ${
                                  ann.priority === 'urgent'
                                    ? 'bg-red-600/20 text-red-400 border border-red-600/30'
                                    : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                                }`}
                              >
                                {ann.priority === 'urgent' ? 'Urgent' : 'Update'}
                              </span>
                              <span className="text-zinc-500">{ann.date}</span>
                            </div>

                            <h3 className="text-sm font-black text-white leading-snug line-clamp-2">
                              {ann.title}
                            </h3>

                            <p className="text-xs text-zinc-400 leading-relaxed line-clamp-3">
                              {getNewsExcerpt(ann.content)}
                            </p>

                            {imgCount > 0 && (
                              <div className="inline-flex items-center gap-1 text-[11px] font-mono text-zinc-400 pt-0.5">
                                <ImageIcon className="w-3.5 h-3.5 text-red-400" />
                                <span>
                                  {imgCount} {imgCount === 1 ? 'image' : 'images'} attached
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-800/80">
                            <span className="text-[11px] font-mono text-zinc-500 truncate">
                              {ann.author}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedNewsItem(ann)}
                              className="text-xs font-bold text-red-400 hover:text-red-300 underline-offset-2 hover:underline shrink-0"
                            >
                              View More
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {/* PROMOTION REQUIREMENTS TAB */}
      {profileTab === 'requirements' && (
        <div className="space-y-6">
          {/* Header + Admin Athlete Selector */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-zinc-800 pb-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-black uppercase tracking-wide text-white">
                    Promotion Requirements &amp; Stripe Path
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {targetReqAthlete.belt === 'Black'
                      ? 'Black Belt degree progression standards and attendance tracking.'
                      : `Requirements for ${targetReqAthlete.belt} Belt progression toward ${
                          targetReqAthlete.belt === 'White'
                            ? isYouthAthlete(targetReqAthlete)
                              ? 'Grey Belt'
                              : 'Blue Belt'
                            : targetReqAthlete.belt === 'Grey'
                            ? 'Yellow Belt'
                            : targetReqAthlete.belt === 'Yellow'
                            ? 'Orange Belt'
                            : targetReqAthlete.belt === 'Orange'
                            ? 'Green Belt'
                            : targetReqAthlete.belt === 'Green'
                            ? 'Blue Belt (Junior Transition)'
                            : targetReqAthlete.belt === 'Blue'
                            ? 'Purple Belt'
                            : targetReqAthlete.belt === 'Purple'
                            ? 'Brown Belt'
                            : 'Black Belt'
                        } (Stripes 1–4 & Belt Exam).`}
                  </p>
                </div>
              </div>

              {isCoachOrAdminViewer && allUsers.length > 0 && (
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0 max-w-full w-full lg:w-auto">
                  <span className="text-[11px] font-mono uppercase text-zinc-400 font-bold whitespace-nowrap shrink-0">
                    Inspect / Check Off Athlete:
                  </span>
                  <select
                    value={targetReqAthlete.id}
                    onChange={(e) => {
                      setSelectedReqAthleteId(e.target.value);
                      setReqFeedback(null);
                    }}
                    className="bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2 text-xs font-bold text-white focus:outline-none focus:border-red-600 w-full sm:w-auto sm:min-w-[220px] max-w-full"
                  >
                    {allUsers
                      .filter((u) => !isNoBeltRankUser(u))
                      .slice()
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name} ({u.belt} Belt · {u.stripes} Stripes)
                        </option>
                      ))}
                  </select>
                </div>
              )}
            </div>

            {/* Summary Strip: Current Rank, Promotion Date, Sessions Attended Since Promotion */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                  Current Rank
                </div>
                <div className="flex items-center gap-3">
                  <BeltBar belt={targetReqAthlete.belt} stripes={targetReqAthlete.stripes} />
                  <div>
                    <div className="text-sm font-black text-white">
                      {targetReqAthlete.belt} Belt
                    </div>
                    <div className="text-xs font-mono text-zinc-400">
                      {targetReqAthlete.stripes}{' '}
                      {targetReqAthlete.stripes === 1 ? 'Stripe' : 'Stripes'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                  Most Recent Promotion Date
                </div>
                <div className="text-base font-black text-white">
                  {formatDateDisplay(
                    targetReqAthlete.beltPromotionDate || targetReqAthlete.joinedDate,
                    'Not recorded'
                  )}
                </div>
                <div className="text-[11px] font-mono text-zinc-500">
                  {targetReqAthlete.beltPromotionDate
                    ? 'Attendance tallies reset from this date'
                    : 'Using join date until Promotion Date is set'}
                </div>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                  Classes Attended Since Promotion Date
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black font-mono text-emerald-400 tabular-nums">
                    {attendanceSincePromotion.count}
                  </span>
                  <span className="text-xs font-mono text-zinc-400">recorded sessions</span>
                </div>
                <div className="text-[11px] text-zinc-500">
                  Updates automatically each time attendance is checked off in class.
                </div>
              </div>
            </div>

            {reqFeedback && (
              <div
                className={`p-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 ${
                  reqFeedback.type === 'success'
                    ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                    : 'bg-red-600/15 border-red-600/40 text-red-300'
                }`}
              >
                <span>{reqFeedback.msg}</span>
                <button
                  type="button"
                  onClick={() => setReqFeedback(null)}
                  className="text-zinc-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {isAdminViewer && (
              <div className="p-3.5 rounded-xl bg-red-600/10 border border-red-600/25 text-xs text-zinc-300 flex items-center gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-red-400 shrink-0" />
                <span>
                  <strong>Admin Mode:</strong> Click any requirement below to apply or remove a completion checkmark for{' '}
                  <strong className="text-white">{targetReqAthlete.name}</strong>.
                </span>
              </div>
            )}
          </div>

          {/* Grouped Stripe 1-4 & Belt Promotion Cards */}
          {groupedRequirements.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center text-xs text-zinc-400">
              No promotion requirements configured for {targetReqAthlete.belt} Belt yet.
            </div>
          ) : (
            <div className="space-y-4">
              {groupedRequirements.map((group) => {
                const requiredStripes =
                  group.key === '1'
                    ? 0
                    : group.key === '2'
                    ? 1
                    : group.key === '3'
                    ? 2
                    : group.key === '4'
                    ? 3
                    : group.key === 'Belt Promotion'
                    ? 4
                    : 0;
                const isGroupLocked = targetReqAthlete.stripes < requiredStripes;
                const offset =
                  group.key === '1'
                    ? 0
                    : group.key === '2'
                    ? 20
                    : group.key === '3'
                    ? 40
                    : group.key === '4'
                    ? 60
                    : group.key === 'Belt Promotion'
                    ? 80
                    : 0;

                const completedInGroup = group.items.filter(
                  (r) => Boolean(activeProgressMap[r.id])
                ).length;
                const allGroupDone =
                  group.items.length > 0 && completedInGroup === group.items.length;

                return (
                  <div
                    key={group.key}
                    className={`bg-zinc-900 border rounded-2xl p-5 space-y-4 ${
                      isGroupLocked
                        ? 'border-zinc-800/60 opacity-60'
                        : allGroupDone
                        ? 'border-emerald-500/40'
                        : 'border-zinc-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider border ${
                            isGroupLocked
                              ? 'bg-zinc-800 text-zinc-500 border-zinc-700'
                              : group.key === 'Belt Promotion'
                              ? 'bg-red-600/20 text-red-400 border-red-600/40'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          }`}
                        >
                          {group.key === 'Belt Promotion'
                            ? 'Belt Exam'
                            : group.key === 'General'
                            ? 'General'
                            : `Stripe ${group.key}`}
                        </span>
                        <h3 className="text-base font-black uppercase tracking-wide text-white flex items-center gap-2">
                          <span>{group.label}</span>
                          {isGroupLocked && (
                            <span className="text-[11px] font-mono font-normal text-amber-400">
                              (Locked — Requires Stripe {requiredStripes})
                            </span>
                          )}
                        </h3>
                      </div>

                      <div className="flex items-center gap-2 text-xs font-mono">
                        <span
                          className={`font-bold ${
                            isGroupLocked
                              ? 'text-zinc-600'
                              : allGroupDone
                              ? 'text-emerald-400'
                              : 'text-zinc-400'
                          }`}
                        >
                          {completedInGroup} / {group.items.length} Checked Off
                        </span>
                      </div>
                    </div>

                    {isGroupLocked && (
                      <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-400 flex items-center gap-2">
                        <span>🔒 Locked — Complete and award Stripe {requiredStripes} first before activating Stripe {group.key} requirements.</span>
                      </div>
                    )}

                    <div className="space-y-3">
                      {group.items.map((req) => {
                        const isChecked = Boolean(activeProgressMap[req.id]);
                        const hasTarget =
                          typeof req.targetClasses === 'number' && req.targetClasses > 0;
                        const targetCount = hasTarget ? req.targetClasses! : 0;
                        const effectiveAttendance = isGroupLocked
                          ? 0
                          : Math.max(0, attendanceSincePromotion.count - offset);
                        const cappedAttended = hasTarget
                          ? Math.min(effectiveAttendance, targetCount)
                          : 0;
                        const goalMet = hasTarget && effectiveAttendance >= targetCount;
                        const isBusy = togglingReqId === req.id;

                        const handleToggleCheck = async () => {
                          if (!isAdminViewer || isBusy) return;
                          if (isGroupLocked) {
                            setReqFeedback({
                              type: 'error',
                              msg: `Complete and award Stripe ${requiredStripes} first before checking off Stripe ${group.key} requirements.`,
                            });
                            return;
                          }
                          setTogglingReqId(req.id);
                          setReqFeedback(null);
                          const nextVal = !isChecked;
                          try {
                            if (onToggleUserRequirement) {
                              await onToggleUserRequirement(
                                targetReqAthlete.id,
                                req.id,
                                nextVal,
                                req
                              );
                            } else {
                              await toggleMemberBeltProgressInDb(
                                targetReqAthlete.id,
                                req.id,
                                nextVal,
                                req
                              );
                            }
                            if (targetReqAthlete.id !== currentUser.id) {
                              setInspectedProgressMap((prev) => ({
                                ...prev,
                                [req.id]: nextVal,
                              }));
                            }
                          } catch (err: any) {
                            setReqFeedback({
                              type: 'error',
                              msg: err?.message || 'Unable to update requirement status.',
                            });
                          } finally {
                            setTogglingReqId(null);
                          }
                        };

                        return (
                          <div
                            key={req.id}
                            onClick={isAdminViewer ? handleToggleCheck : undefined}
                            className={`p-4 rounded-xl border transition-all space-y-3 ${
                              isAdminViewer ? 'cursor-pointer' : ''
                            } ${
                              isChecked
                                ? 'bg-emerald-950/20 border-emerald-500/40'
                                : goalMet
                                ? 'bg-zinc-950 border-amber-500/40'
                                : 'bg-zinc-950 border-zinc-800'
                            } ${isAdminViewer ? 'hover:border-red-500/60' : ''}`}
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start gap-3 min-w-0">
                                <div className="mt-0.5 shrink-0">
                                  {isChecked ? (
                                    <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                                  ) : (
                                    <Circle
                                      className={`w-5 h-5 ${
                                        isAdminViewer
                                          ? 'text-zinc-500 hover:text-red-400'
                                          : 'text-zinc-600'
                                      }`}
                                    />
                                  )}
                                </div>
                                <div className="space-y-1 min-w-0">
                                  <div
                                    className={`text-sm font-bold leading-snug ${
                                      isChecked ? 'text-emerald-200' : 'text-white'
                                    }`}
                                  >
                                    {req.requirement}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                                    <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                                      {req.category}
                                    </span>
                                    {isChecked && (
                                      <span className="text-emerald-400 font-bold">
                                        ✓ Coach Approved
                                      </span>
                                    )}
                                    {isAdminViewer && (
                                      <span className="text-zinc-500">
                                        {isBusy
                                          ? 'Saving...'
                                          : isChecked
                                          ? 'Click to uncheck'
                                          : 'Click to check off'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {hasTarget && (
                                <div className="shrink-0 text-right">
                                  <div
                                    className={`px-3 py-1 rounded-lg text-xs font-black font-mono tabular-nums border ${
                                      goalMet
                                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                        : 'bg-zinc-900 text-amber-300 border-zinc-700'
                                    }`}
                                  >
                                    {cappedAttended}/{targetCount} Sessions
                                  </div>
                                  {attendanceSincePromotion.count > targetCount && (
                                    <div className="text-[10px] font-mono text-zinc-500 mt-1">
                                      ({attendanceSincePromotion.count} total since promotion)
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Visual Session Attendance Tally Marks (1/20, 2/20 ... 20/20) */}
                            {hasTarget && (
                              <div className="pl-8 space-y-2">
                                <div className="flex flex-wrap items-center gap-2.5">
                                  {Array.from({
                                    length: Math.ceil(Math.min(targetCount, 40) / 5),
                                  }).map((_, groupIdx) => {
                                    const startIdx = groupIdx * 5;
                                    const groupSize = Math.min(
                                      5,
                                      Math.min(targetCount, 40) - startIdx
                                    );
                                    return (
                                      <div
                                        key={groupIdx}
                                        className="flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-900 border border-zinc-800"
                                        title={`Sessions ${startIdx + 1}–${startIdx + groupSize}`}
                                      >
                                        {Array.from({ length: groupSize }).map((__, slotIdx) => {
                                          const sessionNumber = startIdx + slotIdx + 1;
                                          const filled = cappedAttended >= sessionNumber;
                                          return (
                                            <span
                                              key={slotIdx}
                                              className={`w-1.5 h-4 rounded-xs transition-colors ${
                                                filled
                                                  ? goalMet
                                                    ? 'bg-emerald-400'
                                                    : 'bg-red-500'
                                                  : 'bg-zinc-700'
                                              }`}
                                              title={`Session ${sessionNumber} of ${targetCount}${
                                                filled ? ' (Attended)' : ''
                                              }`}
                                            />
                                          );
                                        })}
                                      </div>
                                    );
                                  })}
                                  {targetCount > 40 && (
                                    <span className="text-[11px] font-mono text-zinc-400">
                                      {cappedAttended} / {targetCount} completed
                                    </span>
                                  )}
                                </div>
                                <div className="h-1.5 w-full bg-zinc-900 rounded-full overflow-hidden border border-zinc-800">
                                  <div
                                    className={`h-full transition-all duration-300 ${
                                      goalMet ? 'bg-emerald-500' : 'bg-red-600'
                                    }`}
                                    style={{
                                      width: `${Math.min(
                                        100,
                                        Math.round((cappedAttended / targetCount) * 100)
                                      )}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* EDIT PROFILE MODAL POPUP (Dark Theme — All Image 2 Fields) */}
      {isEditModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 sm:p-7 relative shadow-2xl max-h-[90vh] overflow-y-auto space-y-5">
            <button
              type="button"
              onClick={() => setIsEditModalOpen(false)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                Edit Personal Information
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Update your contact details, mailing address, photo, and emergency contact.
              </p>
            </div>

            {saveErrMsg && (
              <div className="p-3.5 rounded-xl bg-red-600/15 border border-red-600/40 text-red-300 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                <span>{saveErrMsg}</span>
              </div>
            )}

            {/* Avatar + Change photo button */}
            <div className="flex items-center gap-4 bg-zinc-950 border border-zinc-800 rounded-xl p-4">
              <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-700 text-white font-black text-lg flex items-center justify-center overflow-hidden shrink-0">
                {avatarUrl && (avatarUrl.startsWith('http') || avatarUrl.startsWith('data:')) ? (
                  <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  initials
                )}
              </div>

              <div className="space-y-1.5">
                <div className="text-xs font-bold text-zinc-300">Profile Photo</div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 transition-colors"
                >
                  <Camera className="w-4 h-4 text-red-400" />
                  <span>Change photo</span>
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveChanges} className="space-y-4">
              {/* First name & Last name */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    First name
                  </label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="First name"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Last name
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Last name"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              {/* Phone & Email (disabled) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. (325) 253-5170"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 flex items-center justify-between">
                    <span>Email</span>
                    <span className="text-[10px] text-zinc-500 font-mono font-normal">Account login</span>
                  </label>
                  <input
                    type="email"
                    value={currentUser.email}
                    disabled
                    className="w-full bg-zinc-950/60 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-zinc-500 font-mono cursor-not-allowed select-none"
                  />
                </div>
              </div>

              {/* Date of birth & Kiosk Code */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Date of birth
                  </label>
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    <KeyRound className="w-3.5 h-3.5 text-red-500" />
                    <span>Kiosk Code (4 Digits)</span>
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={4}
                    value={kioskCodeInput}
                    onChange={(e) => {
                      setKioskCodeInput(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setSaveErrMsg(null);
                    }}
                    placeholder={
                      currentUser.hasKioskCode || currentUser.kioskCodeHash
                        ? '•••• (leave blank to keep current)'
                        : 'Enter 4-digit code'
                    }
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono tracking-widest placeholder:tracking-normal focus:outline-none focus:border-red-600"
                  />
                  <p className="text-[11px] text-zinc-500">
                    {currentUser.hasKioskCode || currentUser.kioskCodeHash
                      ? 'Code is set and hidden. Enter 4 new digits to update it for door kiosk check-in.'
                      : '4-digit code used only for class kiosk check-in.'}
                  </p>
                </div>
              </div>

              {/* Mailing address */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-red-500" />
                  <span>Mailing address</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase">
                      Street number
                    </label>
                    <input
                      type="text"
                      value={streetNumber}
                      onChange={(e) => setStreetNumber(e.target.value)}
                      placeholder="e.g. 5852"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>

                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase">
                      Street name
                    </label>
                    <input
                      type="text"
                      value={streetName}
                      onChange={(e) => setStreetName(e.target.value)}
                      placeholder="e.g. Bridlewood Court"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase">
                      City
                    </label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. San Angelo"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase">
                      State
                    </label>
                    <input
                      type="text"
                      value={state}
                      onChange={(e) => setState(e.target.value)}
                      placeholder="e.g. TX"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase">
                      ZIP code
                    </label>
                    <input
                      type="text"
                      value={zipCode}
                      onChange={(e) => setZipCode(e.target.value)}
                      placeholder="e.g. 76904"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>
              </div>

              {/* Emergency contact */}
              <div className="border-t border-zinc-800 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                    Emergency contact <span className="text-zinc-500 font-normal">(optional)</span>
                  </span>
                  {!showEmergencyFields && (
                    <button
                      type="button"
                      onClick={() => setShowEmergencyFields(true)}
                      className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-lg transition-colors border border-zinc-700"
                    >
                      Add emergency contact
                    </button>
                  )}
                </div>

                {showEmergencyFields && (
                  <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-mono text-zinc-400 uppercase">
                          Contact Name
                        </label>
                        <input
                          type="text"
                          value={emergencyName}
                          onChange={(e) => setEmergencyName(e.target.value)}
                          placeholder="Full name"
                          className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-900 text-white text-xs focus:outline-none focus:border-red-600"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[10px] font-mono text-zinc-400 uppercase">
                          Relationship
                        </label>
                        <input
                          type="text"
                          value={emergencyRelation}
                          onChange={(e) => setEmergencyRelation(e.target.value)}
                          placeholder="e.g. Spouse / Parent"
                          className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-900 text-white text-xs focus:outline-none focus:border-red-600"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="block text-[10px] font-mono text-zinc-400 uppercase">
                          Phone
                        </label>
                        <input
                          type="tel"
                          value={emergencyPhone}
                          onChange={(e) => setEmergencyPhone(e.target.value)}
                          placeholder="Phone number"
                          className="w-full px-3 py-2 rounded-lg border border-zinc-800 bg-zinc-900 text-white text-xs focus:outline-none focus:border-red-600"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setEmergencyName('');
                          setEmergencyPhone('');
                          setEmergencyRelation('');
                          setShowEmergencyFields(false);
                        }}
                        className="text-[11px] text-zinc-400 hover:text-red-400 transition-colors"
                      >
                        Clear emergency contact
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(false)}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors shadow-lg shadow-red-600/25 disabled:opacity-50"
                >
                  {isSavingProfile ? 'Saving...' : 'Save changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WAIVERS TAB */}
      {profileTab === 'waivers' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
          <div>
            <h2 className="text-lg font-black uppercase tracking-wide text-white">
              {waiverTargetOptions.length > 1
                ? `WAIVERS FOR ${activeWaiverTarget.name.toUpperCase()}`
                : 'MY COMPLETED & ACTIVE WAIVERS'}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {activeWaiverTarget.id !== currentUser.id
                ? `Reviewing and signing liability waivers as guardian for student athlete ${activeWaiverTarget.name}.`
                : 'View, print, or download PDF copies of every waiver you have executed.'}
            </p>
          </div>

          {waiverTargetOptions.length > 1 && (
            <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2">
              <div className="text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                Viewing &amp; Signing Waivers For
              </div>
              <div className="flex flex-wrap gap-2">
                {waiverTargetOptions.map((target) => {
                  const isSelected = target.id === activeWaiverTarget.id;
                  const missingCount = activeWaivers.filter(
                    (w) => !hasSignedCurrentWaiverVersion(signatures, target.id, w)
                  ).length;
                  return (
                    <button
                      key={target.id}
                      type="button"
                      onClick={() => setWaiverTargetId(target.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black tracking-wide border transition-colors inline-flex items-center gap-2 ${
                        isSelected
                          ? 'bg-red-600 text-white border-red-500 shadow'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white'
                      }`}
                    >
                      <span>
                        {target.id === currentUser.id ? `${target.name} (Self)` : target.name}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase ${
                          missingCount > 0
                            ? isSelected
                              ? 'bg-white text-red-600'
                              : 'bg-amber-500/20 text-amber-300 border border-amber-500/35'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {missingCount > 0 ? `${missingCount} Unsigned` : 'Signed'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeWaivers.length === 0 && userSignatures.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400 bg-zinc-950 rounded-xl border border-zinc-800">
              No waivers on file yet.
            </div>
          ) : (
            <div className="space-y-3">
              {activeWaivers.map((waiver) => {
                const sig = hasSignedCurrentWaiverVersion(
                  signatures,
                  activeWaiverTarget.id,
                  waiver
                );
                return (
                  <div
                    key={waiver.id}
                    className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                      sig
                        ? 'bg-zinc-950 border-emerald-500/30'
                        : 'bg-zinc-950 border-red-600/40'
                    }`}
                  >
                    <div>
                      <div className="text-sm font-black text-white">{waiver.title}</div>
                      {sig ? (
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-emerald-400 mt-1">
                          <Clock className="w-3.5 h-3.5" />
                          <span>Signed {sig.signedDate}</span>
                          {sig.guardianSignatureText && (
                            <span className="text-zinc-400">
                              · Guardian: {sig.guardianSignatureText}
                            </span>
                          )}
                          <span className="text-zinc-500">· v{waiver.version}</span>
                        </div>
                      ) : (
                        <div className="text-xs font-mono text-red-400 mt-1">
                          Pending signature for {activeWaiverTarget.name} · v{waiver.version}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {sig ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setViewingPdf({ waiver, signature: sig })}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold border border-zinc-700 transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5 text-emerald-400" />
                            <span>View Waiver (PDF)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadSignedWaiverPdf(waiver, sig, fallbackLogoUrl)
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Download PDF</span>
                          </button>
                        </>
                      ) : (
                        onSignWaiver && (
                          <button
                            type="button"
                            onClick={() => setSigningWaiver(waiver)}
                            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider transition-colors shadow"
                          >
                            <PenTool className="w-3.5 h-3.5" />
                            <span>
                              {activeWaiverTarget.id !== currentUser.id
                                ? `Sign for ${activeWaiverTarget.firstName || activeWaiverTarget.name}`
                                : 'Review & Sign'}
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PURCHASES TAB: UNIFIES MEMBERSHIP PAYMENTS & GEAR (MATCHING IMAGE 4 FORMAT) */}
      {profileTab === 'purchases' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-black uppercase tracking-wide text-white">
                MY STRIPE PURCHASES &amp; INVOICES
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                View completed Stripe payment records for memberships, tuition auto-pay, and academy gear orders.
              </p>
            </div>

            <div className="flex items-center gap-2">
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('gear')}
                  className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-1.5"
                >
                  <ShoppingBag className="w-3.5 h-3.5" />
                  <span>Online Store</span>
                </button>
              )}
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('membership-store')}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider transition-colors shadow"
                >
                  Browse Plans →
                </button>
              )}
            </div>
          </div>

          {/* Sub-Filters: All, Membership Payments, Gear Purchases */}
          <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 pb-3">
            <button
              type="button"
              onClick={() => setPurchasesFilter('all')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
                purchasesFilter === 'all'
                  ? 'bg-red-600 text-white shadow'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
              }`}
            >
              All Purchases ({userTxns.length})
            </button>
            <button
              type="button"
              onClick={() => setPurchasesFilter('memberships')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
                purchasesFilter === 'memberships'
                  ? 'bg-red-600 text-white shadow'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
              }`}
            >
              Membership Payments ({membershipTxns.length})
            </button>
            <button
              type="button"
              onClick={() => setPurchasesFilter('gear')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
                purchasesFilter === 'gear'
                  ? 'bg-red-600 text-white shadow'
                  : 'bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800'
              }`}
            >
              Gear Purchases ({gearTxns.length})
            </button>
          </div>

          {txnDeleteSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center justify-between gap-2">
              <span>{txnDeleteSuccess}</span>
              <button
                type="button"
                onClick={() => setTxnDeleteSuccess(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {txnDeleteError && (
            <div className="p-3 rounded-xl bg-red-600/15 border border-red-600/40 text-red-300 text-xs font-bold flex items-center justify-between gap-2">
              <span>{txnDeleteError}</span>
              <button
                type="button"
                onClick={() => setTxnDeleteError(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Section: Membership Payments (Shows last 12 completed Stripe membership payments with Purchase ID) */}
          {(purchasesFilter === 'all' || purchasesFilter === 'memberships') && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-zinc-400 tracking-wider">
                  Membership Payments (Last {last12MembershipTxns.length} Recorded)
                </span>
              </div>

              {last12MembershipTxns.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500 bg-zinc-950 rounded-xl border border-zinc-800">
                  No membership payments recorded for this profile yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {last12MembershipTxns.map((txn) => {
                    const purchaseId = txn.stripeSessionId || txn.id;
                    const isConfirming = confirmDeleteTxnId === txn.id;
                    const isDeleting = deletingTxnId === txn.id;

                    return (
                      <div
                        key={txn.id}
                        className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors hover:border-zinc-700"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-white">
                              {txn.itemDetails || `${txn.type} Payment`}
                            </span>
                            {txn.isFamilyPurchase && (
                              <span className="px-2 py-0.5 rounded bg-purple-600/20 border border-purple-500/35 text-purple-200 text-[10px] font-black uppercase tracking-wider">
                                Family Plan ({txn.familyAssignments?.length || txn.coveredMemberNames?.length || 1} Members)
                              </span>
                            )}
                          </div>
                          {txn.isFamilyPurchase &&
                            Array.isArray(txn.familyAssignments) &&
                            txn.familyAssignments.length > 0 && (
                              <div className="text-[11px] font-mono text-zinc-300">
                                {txn.familyAssignments
                                  .map(
                                    (a) =>
                                      `${a.spotLabel} (${a.ageGroup === 'youth' ? 'Youth' : 'Adult'}): ${a.name} ($${Number(
                                        a.amount
                                      ).toFixed(2)}/mo)`
                                  )
                                  .join(' · ')}
                              </div>
                            )}
                          <div className="text-xs font-mono text-zinc-400">
                            Date: {txn.date}
                            {txn.frequencyLabel ? ` · ${txn.frequencyLabel}` : ''} · Status:{' '}
                            <span className="text-emerald-400 font-bold">{txn.status}</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-xs font-mono pt-0.5">
                            <span className="text-zinc-400">Purchase ID:</span>
                            <span className="text-amber-400 font-black px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 select-all">
                              {purchaseId}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 sm:ml-auto">
                          <div className="text-lg font-black font-mono text-white">
                            ${txn.amount.toFixed(2)}
                          </div>

                          {/* Red Button to view details & receipt (Image 4 style) */}
                          <button
                            type="button"
                            onClick={() => setSelectedReceiptTxn(txn)}
                            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors shadow flex items-center gap-1.5"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>View Receipt</span>
                          </button>

                          {/* Admin remove unpurchased or test record */}
                          {currentUser.role === 'admin' && onDeleteTransaction && (
                            isConfirming ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={async () => {
                                    setDeletingTxnId(txn.id);
                                    setTxnDeleteError(null);
                                    try {
                                      await onDeleteTransaction(txn.id);
                                      setConfirmDeleteTxnId(null);
                                      setTxnDeleteSuccess(
                                        `Removed test record "${txn.itemDetails || txn.type}" ($${txn.amount.toFixed(2)}).`
                                      );
                                    } catch (err: any) {
                                      setTxnDeleteError(
                                        err?.message || 'Unable to remove membership payment.'
                                      );
                                    } finally {
                                      setDeletingTxnId(null);
                                    }
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-black uppercase tracking-wider disabled:opacity-50"
                                >
                                  {isDeleting ? 'Removing...' : 'Confirm'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeleting}
                                  onClick={() => setConfirmDeleteTxnId(null)}
                                  className="px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-bold"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setTxnDeleteError(null);
                                  setConfirmDeleteTxnId(txn.id);
                                }}
                                title="Remove test or unpurchased membership record"
                                className="p-2 rounded-lg bg-zinc-900 hover:bg-red-600/20 border border-zinc-800 hover:border-red-600/40 text-zinc-400 hover:text-red-400 transition-colors"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Section: Gear Purchases (Shows last 12 gear purchases through Stripe with Purchase ID and View Items) */}
          {(purchasesFilter === 'all' || purchasesFilter === 'gear') && (
            <div className="space-y-3 pt-4 border-t border-zinc-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-black uppercase text-zinc-400 tracking-wider">
                  Gear Purchases (Last {last12GearTxns.length} Recorded)
                </span>
              </div>

              {last12GearTxns.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-500 bg-zinc-950 rounded-xl border border-zinc-800">
                  No gear orders recorded for this profile yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {last12GearTxns.map((txn) => {
                    const purchaseId = txn.stripeSessionId || txn.id;
                    const matchedGear = gearItems.find(
                      (g) =>
                        txn.itemDetails?.toLowerCase().includes(g.name.toLowerCase()) ||
                        g.name.toLowerCase().includes(txn.itemDetails?.toLowerCase() || '')
                    );

                    return (
                      <div
                        key={txn.id}
                        className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors hover:border-zinc-700"
                      >
                        <div className="flex items-start gap-3">
                          <ProductThumbnail
                            imageUrl={matchedGear?.imageUrl}
                            name={txn.itemDetails || 'Gear Item'}
                            className="w-14 h-14 rounded-xl shrink-0"
                          />
                          <div className="space-y-1">
                            <div className="text-sm font-black text-white">
                              {txn.itemDetails || `${txn.type} Order`}
                            </div>
                            <div className="text-xs font-mono text-zinc-400">
                              Date: {txn.date}
                              {txn.selectedColor ? ` · Color: ${txn.selectedColor}` : ''}
                              {txn.selectedSize ? ` · Size: ${txn.selectedSize}` : ''} · Status:{' '}
                              <span className="text-emerald-400 font-bold">{txn.status}</span>
                            </div>
                            <div className="flex items-center gap-1.5 text-xs font-mono pt-0.5">
                              <span className="text-zinc-400">Purchase ID:</span>
                              <span className="text-amber-400 font-black px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 select-all">
                                {purchaseId}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 sm:ml-auto">
                          <div className="text-lg font-black font-mono text-white">
                            ${txn.amount.toFixed(2)}
                          </div>

                          {/* Red Button to view purchased items in popup (Image 4 style) */}
                          <button
                            type="button"
                            onClick={() => setSelectedGearTxn(txn)}
                            className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors shadow flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View Items</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* POPUP 1: MEMBERSHIP RECEIPT MODAL */}
      {selectedReceiptTxn && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-400">
                  <Receipt className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black uppercase text-white">
                    Membership Payment Receipt
                  </h3>
                  <div className="text-xs font-mono text-zinc-400">Stripe Payment Record</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedReceiptTxn(null)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Purchase / Session ID:</span>
                <div className="flex items-center gap-1 font-mono text-amber-400 font-bold">
                  <span>{selectedReceiptTxn.stripeSessionId || selectedReceiptTxn.id}</span>
                  <button
                    type="button"
                    onClick={() =>
                      copyToClipboard(selectedReceiptTxn.stripeSessionId || selectedReceiptTxn.id)
                    }
                    className="p-1 hover:text-white"
                    title="Copy Purchase ID"
                  >
                    {copiedTxnId === (selectedReceiptTxn.stripeSessionId || selectedReceiptTxn.id) ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Member:</span>
                <span className="text-white font-bold">{currentUser.name}</span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Email:</span>
                <span className="text-white font-mono">{currentUser.email}</span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Membership Item:</span>
                <span className="text-white font-bold">
                  {selectedReceiptTxn.itemDetails || 'Membership Tuition'}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">
                  {selectedReceiptTxn.isCustomSale ? 'Coverage Duration:' : 'Billing Interval:'}
                </span>
                <span className="text-zinc-300">
                  {selectedReceiptTxn.customSaleDuration ||
                    selectedReceiptTxn.frequencyLabel ||
                    'Monthly Auto-Pay'}
                </span>
              </div>

              {selectedReceiptTxn.isCustomSale && selectedReceiptTxn.customSaleExpiryDate && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Access Expires:</span>
                  <span className="text-emerald-400 font-mono font-bold">
                    {selectedReceiptTxn.customSaleExpiryDate}
                  </span>
                </div>
              )}

              {selectedReceiptTxn.isCustomSale &&
                Array.isArray(selectedReceiptTxn.coveredMemberNames) &&
                selectedReceiptTxn.coveredMemberNames.length > 0 && (
                  <div className="flex items-start justify-between gap-3 text-xs">
                    <span className="text-zinc-400 shrink-0">Covered Members:</span>
                    <span className="text-white font-bold text-right">
                      {selectedReceiptTxn.coveredMemberNames.join(', ')}
                    </span>
                  </div>
                )}

              {selectedReceiptTxn.isFamilyPurchase &&
                Array.isArray(selectedReceiptTxn.familyAssignments) &&
                selectedReceiptTxn.familyAssignments.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-zinc-800/80">
                    <div className="text-[11px] font-black uppercase tracking-wider text-purple-300">
                      Family Member Breakdown ({selectedReceiptTxn.familyAssignments.length})
                    </div>
                    <div className="space-y-1">
                      {selectedReceiptTxn.familyAssignments.map((a, idx) => (
                        <div
                          key={`${a.userId}-${idx}`}
                          className="flex items-center justify-between text-xs bg-zinc-900/80 border border-zinc-800 rounded-lg px-2.5 py-1.5"
                        >
                          <span className="text-zinc-200">
                            <strong className="text-purple-300 font-mono">Spot {a.spotNumber}</strong> · {a.name}{' '}
                            <span className="text-zinc-400">({a.ageGroup === 'youth' ? 'Youth' : 'Adult'})</span>
                          </span>
                          <span className="font-mono font-bold text-white">
                            ${Number(a.amount).toFixed(2)}/mo
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Date Processed:</span>
                <span className="text-white font-mono">{selectedReceiptTxn.date}</span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-400">Payment Status:</span>
                <span className="px-2 py-0.5 rounded text-[11px] font-black uppercase bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  {selectedReceiptTxn.status}
                </span>
              </div>

              <div className="border-t border-zinc-800 pt-3 flex items-center justify-between">
                <span className="text-sm font-bold text-zinc-300">Total Paid:</span>
                <span className="text-xl font-black font-mono text-emerald-400">
                  ${selectedReceiptTxn.amount.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSelectedReceiptTxn(null)}
                className="px-5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold transition-colors"
              >
                Close Receipt
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP 2: GEAR ITEMS PURCHASED MODAL */}
      {selectedGearTxn && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-2xl relative">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-400">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black uppercase text-white">
                    Order Details &amp; Purchased Items
                  </h3>
                  <div className="text-xs font-mono text-zinc-400">Stripe Gear Order</div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedGearTxn(null)}
                className="text-zinc-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Purchase ID bar */}
            <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between text-xs font-mono">
              <span className="text-zinc-400">Purchase ID:</span>
              <div className="flex items-center gap-1.5 text-amber-400 font-bold">
                <span>{selectedGearTxn.stripeSessionId || selectedGearTxn.id}</span>
                <button
                  type="button"
                  onClick={() =>
                    copyToClipboard(selectedGearTxn.stripeSessionId || selectedGearTxn.id)
                  }
                  className="p-1 hover:text-white"
                  title="Copy Purchase ID"
                >
                  {copiedTxnId === (selectedGearTxn.stripeSessionId || selectedGearTxn.id) ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Purchased Item details card */}
            {(() => {
              const matchedGear = gearItems.find(
                (g) =>
                  selectedGearTxn.itemDetails?.toLowerCase().includes(g.name.toLowerCase()) ||
                  g.name.toLowerCase().includes(selectedGearTxn.itemDetails?.toLowerCase() || '')
              );

              return (
                <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-4">
                  <div className="flex items-start gap-4">
                    <ProductThumbnail
                      imageUrl={matchedGear?.imageUrl}
                      name={selectedGearTxn.itemDetails || 'Gear Item'}
                      className="w-20 h-20 rounded-xl shrink-0"
                    />
                    <div className="space-y-1.5 flex-1">
                      <div className="text-sm font-black text-white">
                        {matchedGear?.name || selectedGearTxn.itemDetails || 'Academy Apparel'}
                      </div>
                      <div className="text-xs text-zinc-400">
                        Category: <span className="text-zinc-300 font-bold">{matchedGear?.category || 'Gear Sale'}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                        {selectedGearTxn.selectedColor && (
                          <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                            Color: <strong>{selectedGearTxn.selectedColor}</strong>
                          </span>
                        )}
                        {selectedGearTxn.selectedSize && (
                          <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                            Size: <strong>{selectedGearTxn.selectedSize}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-zinc-800 pt-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between text-zinc-400">
                      <span>Order Date:</span>
                      <span className="text-white font-mono">{selectedGearTxn.date}</span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-400">
                      <span>Customer:</span>
                      <span className="text-white font-bold">{currentUser.name}</span>
                    </div>
                    <div className="flex items-center justify-between text-zinc-400">
                      <span>Fulfillment Status:</span>
                      <span className="text-emerald-400 font-bold uppercase">{selectedGearTxn.status}</span>
                    </div>
                    <div className="flex items-center justify-between border-t border-zinc-800 pt-2 text-sm">
                      <span className="font-bold text-white">Total Amount Paid:</span>
                      <span className="text-xl font-black font-mono text-emerald-400">
                        ${selectedGearTxn.amount.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })()}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSelectedGearTxn(null)}
                className="px-5 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PDF Viewing Modal for Waivers */}
      {viewingPdf && (
        <SignedWaiverPdfModal
          waiver={viewingPdf.waiver}
          signature={viewingPdf.signature}
          fallbackLogoUrl={fallbackLogoUrl}
          onClose={() => setViewingPdf(null)}
        />
      )}

      {/* Waiver Signing Modal */}
      {signingWaiver && onSignWaiver && (
        <WaiverSigningModal
          key={`${signingWaiver.id}-${activeWaiverTarget.id}`}
          waiver={signingWaiver}
          currentUser={activeWaiverTarget}
          guardianUser={
            activeWaiverTarget.id !== currentUser.id
              ? currentUser
              : effectiveViewer.id !== currentUser.id && effectiveViewer.role !== 'admin'
              ? effectiveViewer
              : undefined
          }
          fallbackLogoUrl={fallbackLogoUrl}
          onClose={() => setSigningWaiver(null)}
          onSubmitSignature={async (sig) => {
            await onSignWaiver(sig);
            setSigningWaiver(null);
          }}
        />
      )}

      {/* Full News Post Popup Modal ("View More") */}
      {selectedNewsItem && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedNewsItem(null)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-zinc-400">
                  <span
                    className={`px-2 py-0.5 rounded font-black uppercase ${
                      selectedNewsItem.priority === 'urgent'
                        ? 'bg-red-600/20 border border-red-600/40 text-red-400'
                        : 'bg-zinc-800 text-zinc-300'
                    }`}
                  >
                    {selectedNewsItem.priority === 'urgent' ? 'Urgent Notice' : 'Academy Update'}
                  </span>
                  <span>{selectedNewsItem.date}</span>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white leading-snug">
                  {selectedNewsItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNewsItem(null)}
                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-4 text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {selectedNewsItem.content}
            </div>

            {Array.isArray(selectedNewsItem.imageUrls) &&
              selectedNewsItem.imageUrls.length > 0 && (
                <div
                  className={`grid gap-3 ${
                    selectedNewsItem.imageUrls.length === 1
                      ? 'grid-cols-1'
                      : 'grid-cols-1 sm:grid-cols-2'
                  }`}
                >
                  {selectedNewsItem.imageUrls.map((imgUrl, idx) => (
                    <img
                      key={`${selectedNewsItem.id}-popup-img-${idx}`}
                      src={imgUrl}
                      alt={`${selectedNewsItem.title} ${idx + 1}`}
                      className="w-full max-h-96 object-contain rounded-xl border border-zinc-800 bg-zinc-950"
                    />
                  ))}
                </div>
              )}

            <div className="flex items-center justify-between text-xs text-zinc-500 font-mono pt-2 border-t border-zinc-800">
              <span>Posted by {selectedNewsItem.author}</span>
              <button
                type="button"
                onClick={() => setSelectedNewsItem(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-sans font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <GuardianClassReservationModal
        isOpen={Boolean(guardianBookingClassId)}
        classSession={
          guardianBookingClassId
            ? classes.find((c) => c.id === guardianBookingClassId) || null
            : null
        }
        athletes={guardianAthletes}
        allClasses={classes}
        onClose={() => setGuardianBookingClassId(null)}
        onNavigateTab={onNavigateTab}
        onConfirm={async (selectedAthleteIds, candidateAthleteIds) => {
          const targetCls = guardianBookingClassId
            ? classes.find((c) => c.id === guardianBookingClassId) || null
            : null;
          if (!targetCls || !onSaveAthleteBookings) return;
          await onSaveAthleteBookings(targetCls, selectedAthleteIds, candidateAthleteIds);
          setBookingFeedback(
            selectedAthleteIds.length > 0
              ? `Updated reservations for ${selectedAthleteIds.length} student athlete${
                  selectedAthleteIds.length === 1 ? '' : 's'
                } on ${targetCls.title}.`
              : `Cleared student athlete reservations for ${targetCls.title}.`
          );
          setTimeout(() => setBookingFeedback(null), 4500);
        }}
      />
    </div>
  );
};
