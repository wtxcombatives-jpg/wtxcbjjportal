import React, { useState } from 'react';
import {
  UserProfile,
  Announcement,
  StripeTransaction,
  MembershipType,
  Technique,
  WaiverDocument,
  WaiverSignatureRecord,
  ClassSession,
  BeltRequirementItem,
  MembershipTierConfig,
  GearItem,
  MemberPermissions,
  PortalConfig,
  PortalIntegrationsConfig,
  PortalMenuId,
  VideoProgram,
  VideoCategoryItem,
  VideoTechniqueItem,
  VideoEntry,
  CurriculumProgram,
  CurriculumCategory,
  CurriculumLesson,
  BroadcastEmailRecord,
} from '../types';
import {
  getEffectiveAllowedMenus,
  isNoBeltRankUser,
  syncPermissionsFromAllowedMenus,
} from '../utils/menuPermissions';
import { isYouthAthlete } from '../utils/familyPricing';
import { sanitizeFriendlyErrorMessage } from '../firebase';
import {
  compressProductImageFile,
  compressNewsImageFile,
  pullAndSyncStripeCustomersInDb,
  assignGuardianToAthleteInDb,
  removeGuardianFromAthleteInDb,
  createAthleteUnderGuardianInDb,
  repairUsersAndVerifyStripeMembershipsInDb,
} from '../services/firestoreSheets';
import { pullAndSyncStripeCustomersToSupabase } from '../services/supabaseClient';
import { AdminSettingsView } from './AdminSettingsView';
import { AdminWaiverManager } from './AdminWaiverManager';
import { AdminMembershipsSection } from './AdminMembershipsSection';
import { AdminGearShop } from './AdminGearShop';
import { AdminVideoLibraryManager } from './AdminVideoLibraryManager';
import { AdminBroadcastSection } from './AdminBroadcastSection';
import { CurriculumView } from './CurriculumView';
import { TimePickerWheel } from './TimePickerWheel';
import { CurriculumLessonDropdown } from './CurriculumLessonDropdown';
import {
  Shield,
  ShieldCheck,
  Plus,
  Trash2,
  CheckCircle2,
  Send,
  Mail,
  X,
  Search,
  Calendar,
  Swords,
  Newspaper,
  FileText,
  CreditCard,
  ShoppingBag,
  Edit3,
  UserCheck,
  UserPlus,
  UserX,
  Database,
  Clock,
  Eye,
  ChevronRight,
  ArrowLeft,
  BookOpen,
  Users,
  Check,
  Camera,
  MapPin,
  KeyRound,
  Tablet,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { hashKioskCode, isValidKioskCodeInput } from '../utils/kioskCode';

const STANDARD_BILLING_FREQUENCIES = [
  'Monthly',
  'Bi-Weekly',
  'Weekly',
  'Every 3 Months',
  'Every 6 Months',
  'Yearly',
  'One-Time',
];

function formatPricingOptionFrequency(
  interval?: string,
  intervalCount = 1,
  explicitLabel?: string
): string {
  const trimmed = (explicitLabel || '').trim();
  if (trimmed) return trimmed;
  if (interval === 'one_time') return 'One-Time';
  if (interval === 'week' && intervalCount === 2) return 'Bi-Weekly';
  if (interval === 'week' && intervalCount === 1) return 'Weekly';
  if (interval === 'month' && intervalCount === 1) return 'Monthly';
  if (interval === 'month' && intervalCount === 3) return 'Every 3 Months';
  if (interval === 'month' && intervalCount === 6) return 'Every 6 Months';
  if (interval === 'year' && intervalCount === 1) return 'Yearly';
  if (!interval) return 'Monthly';
  return intervalCount > 1 ? `Every ${intervalCount} ${interval}s` : interval;
}

interface TierBillingPreset {
  key: string;
  amount: number;
  frequencyLabel: string;
  stripePriceId?: string;
}

function getTierBillingPresets(
  membershipType: string,
  membershipConfigs: MembershipTierConfig[]
): { presets: TierBillingPreset[]; frequencies: string[] } {
  const lower = String(membershipType || '').trim().toLowerCase();
  const cfg =
    membershipConfigs.find((c) => c.type.trim().toLowerCase() === lower) ||
    membershipConfigs.find(
      (c) => c.type.toLowerCase().includes(lower) || lower.includes(c.type.toLowerCase())
    );

  const presets: TierBillingPreset[] = [];
  if (cfg?.pricingOptions && cfg.pricingOptions.length > 0) {
    cfg.pricingOptions.forEach((opt, idx) => {
      const amount = Math.max(0, Number(opt.amount) || 0);
      const freq = formatPricingOptionFrequency(opt.interval, opt.intervalCount || 1, opt.label);
      presets.push({
        key: `${opt.id || idx}::${amount.toFixed(2)}::${freq}`,
        amount,
        frequencyLabel: freq,
        stripePriceId: opt.stripePriceId,
      });
    });
  } else if (cfg && typeof cfg.monthlyTuition === 'number' && cfg.monthlyTuition > 0) {
    const isDayPass = lower.includes('day pass');
    presets.push({
      key: `default::${cfg.monthlyTuition.toFixed(2)}::${isDayPass ? 'One-Time' : 'Monthly'}`,
      amount: Math.max(0, cfg.monthlyTuition),
      frequencyLabel: isDayPass ? 'One-Time' : 'Monthly',
      stripePriceId: cfg.stripePriceId,
    });
  }

  const tierFrequencies = Array.from(
    new Set(presets.map((p) => p.frequencyLabel).filter(Boolean))
  );
  const frequencies = Array.from(
    new Set([...tierFrequencies, ...STANDARD_BILLING_FREQUENCIES])
  );

  return { presets, frequencies };
}

export type AdminMenuTab =
  | 'athletes'
  | 'datasheets'
  | 'classes'
  | 'messages'
  | 'videos'
  | 'curriculum'
  | 'news'
  | 'waivers'
  | 'memberships'
  | 'gear'
  | 'settings';

interface AdminPanelProps {
  activeSection: AdminMenuTab;
  rosterSource?: 'firebase' | 'supabase';
  onRefreshSupabaseAthletes?: () => Promise<void>;
  announcements: Announcement[];
  onAddAnnouncement: (ann: Announcement) => void | Promise<void>;
  onDeleteAnnouncement: (id: string) => void | Promise<void>;
  onDeleteAllAnnouncements?: () => Promise<number | void> | void;
  users: UserProfile[];
  onUpdateMember: (
    userId: string,
    patch: {
      displayName?: string;
      firstName?: string;
      lastName?: string;
      photoURL?: string;
      role?: UserProfile['role'];
      membershipType?: MembershipType;
      belt?: UserProfile['belt'];
      stripes?: number;
      status?: UserProfile['status'];
      permissions?: MemberPermissions;
      allowedMenus?: PortalMenuId[];
      coachNotes?: Array<{ id: string; date: string; author: string; text: string }>;
      techniqueProgress?: Record<string, number>;
      dateOfBirth?: string;
      beltPromotionDate?: string;
      joinedDate?: string;
      streetNumber?: string;
      streetName?: string;
      city?: string;
      state?: string;
      zipCode?: string;
      emergencyContact?: { name: string; phone: string; relation?: string };
      stripeCustomerId?: string;
      customMembershipRate?: number | null;
      purchasedMembershipRate?: number | null;
      membershipBillingLabel?: string | null;
      membershipBillingStartDate?: string | null;
      customAutoPay?: boolean | null;
      membershipStripePriceId?: string | null;
      kioskCodeHash?: string;
    }
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateMemberPhone: (
    userId: string,
    email: string,
    phone: string
  ) => Promise<{ ok: boolean; error?: string }>;
  onDeleteMember: (userId: string) => Promise<{ ok: boolean; error?: string }>;
  onOpenDataSheets?: () => void;
  onOpenKiosk?: () => void;
  techniques: Technique[];
  onAddTechnique: (tech: Technique) => void;
  onDeleteTechnique: (id: string) => void;
  videoPrograms: VideoProgram[];
  videoCategories: VideoCategoryItem[];
  videoTechniques: VideoTechniqueItem[];
  videoEntries: VideoEntry[];
  onCreateVideoProgram: (program: VideoProgram) => Promise<void>;
  onUpdateVideoProgram: (
    id: string,
    patch: Partial<Pick<VideoProgram, 'name' | 'description' | 'order'>>
  ) => Promise<void>;
  onDeleteVideoProgram: (id: string) => Promise<void>;
  onCreateVideoCategory: (cat: VideoCategoryItem) => Promise<void>;
  onUpdateVideoCategory: (
    id: string,
    patch: Partial<Pick<VideoCategoryItem, 'name' | 'order'>>
  ) => Promise<void>;
  onDeleteVideoCategory: (id: string) => Promise<void>;
  onCreateVideoTechnique: (tech: VideoTechniqueItem) => Promise<void>;
  onUpdateVideoTechnique: (
    id: string,
    patch: Partial<Pick<VideoTechniqueItem, 'name' | 'order'>>
  ) => Promise<void>;
  onDeleteVideoTechnique: (id: string) => Promise<void>;
  onCreateVideoEntry: (video: VideoEntry) => Promise<void>;
  onUpdateVideoEntry: (id: string, patch: Partial<Omit<VideoEntry, 'id'>>) => Promise<void>;
  onDeleteVideoEntry: (id: string) => Promise<void>;
  classes: ClassSession[];
  onAddClass: (cls: ClassSession) => void;
  onUpdateClass?: (
    id: string,
    patch: Partial<Omit<ClassSession, 'id' | 'isBooked'>>
  ) => Promise<void>;
  onDeleteClass: (id: string) => void;
  onDeleteAllClasses?: () => Promise<number | void> | void;
  onCheckInClass: (id: string) => void;
  onMarkClassAttendance?: (params: {
    classSession: ClassSession;
    dateKey: string;
    athleteId: string;
    attended: boolean;
    techniqueId?: string;
  }) => Promise<void>;
  onRemoveClassReservation?: (cls: ClassSession, athleteId: string) => Promise<void>;
  curriculumPrograms: CurriculumProgram[];
  onSaveCurriculumProgram: (program: CurriculumProgram) => Promise<void>;
  requirements: BeltRequirementItem[];
  onAddRequirement: (req: BeltRequirementItem) => void;
  onDeleteRequirement: (id: string) => void;
  transactions: StripeTransaction[];
  broadcastEmails?: BroadcastEmailRecord[];
  onDeleteTransaction?: (txnId: string) => Promise<void> | void;
  waivers: WaiverDocument[];
  signatures: WaiverSignatureRecord[];
  onAddWaiver: (waiver: WaiverDocument) => Promise<void> | void;
  onUpdateWaiver: (
    id: string,
    patch: Partial<Omit<WaiverDocument, 'id' | 'createdBy'>>
  ) => Promise<void> | void;
  onDeleteWaiver: (id: string) => Promise<void> | void;
  membershipConfigs: MembershipTierConfig[];
  onUpdateMembershipConfig: (cfg: MembershipTierConfig) => Promise<void>;
  onDeleteMembershipConfig: (idOrType: string) => Promise<void>;
  gearItems: GearItem[];
  onAddGearItem: (item: GearItem) => Promise<void>;
  onUpdateGearItem: (id: string, patch: Partial<Omit<GearItem, 'id'>>) => Promise<void>;
  onDeleteGearItem: (id: string) => Promise<void>;
  isAddMemberOpen: boolean;
  setIsAddMemberOpen: (open: boolean) => void;
  portalConfig: PortalConfig;
  portalIntegrations: PortalIntegrationsConfig;
  onSavePortalConfig: (cfg: PortalConfig) => Promise<void>;
  onSavePortalIntegrations: (cfg: PortalIntegrationsConfig) => Promise<void>;
  onPreviewUser?: (user: UserProfile) => void;
  onRecountFamily?: (scopeUserIds?: string[]) => Promise<void> | void;
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  activeSection,
  rosterSource = 'firebase',
  onRefreshSupabaseAthletes,
  announcements,
  onAddAnnouncement,
  onDeleteAnnouncement,
  onDeleteAllAnnouncements,
  users,
  onUpdateMember,
  onUpdateMemberPhone,
  onDeleteMember,
  onOpenDataSheets,
  onOpenKiosk,
  techniques,
  onAddTechnique,
  onDeleteTechnique,
  videoPrograms,
  videoCategories,
  videoTechniques,
  videoEntries,
  onCreateVideoProgram,
  onUpdateVideoProgram,
  onDeleteVideoProgram,
  onCreateVideoCategory,
  onUpdateVideoCategory,
  onDeleteVideoCategory,
  onCreateVideoTechnique,
  onUpdateVideoTechnique,
  onDeleteVideoTechnique,
  onCreateVideoEntry,
  onUpdateVideoEntry,
  onDeleteVideoEntry,
  classes,
  onAddClass,
  onUpdateClass,
  onDeleteClass,
  onDeleteAllClasses,
  onCheckInClass,
  onMarkClassAttendance,
  onRemoveClassReservation,
  curriculumPrograms,
  onSaveCurriculumProgram,
  requirements,
  onAddRequirement,
  onDeleteRequirement,
  transactions,
  broadcastEmails = [],
  onDeleteTransaction,
  waivers,
  signatures,
  onAddWaiver,
  onUpdateWaiver,
  onDeleteWaiver,
  membershipConfigs,
  onUpdateMembershipConfig,
  onDeleteMembershipConfig,
  gearItems,
  onAddGearItem,
  onUpdateGearItem,
  onDeleteGearItem,
  isAddMemberOpen,
  setIsAddMemberOpen,
  portalConfig,
  portalIntegrations,
  onSavePortalConfig,
  onSavePortalIntegrations,
  onPreviewUser,
  onRecountFamily,
}) => {
  // Athletes Roster Search & Filter
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'trial' | 'active'>('all');
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [pullingStripeCustomers, setPullingStripeCustomers] = useState(false);
  const [verifyingStripeMemberships, setVerifyingStripeMemberships] = useState(false);
  const [guardianSearchQuery, setGuardianSearchQuery] = useState('');
  const [guardianBusyId, setGuardianBusyId] = useState<string | null>(null);
  const [showCreateUnderGuardian, setShowCreateUnderGuardian] = useState(false);
  const [newAthleteFirst, setNewAthleteFirst] = useState('');
  const [newAthleteLast, setNewAthleteLast] = useState('');
  const [newAthleteDob, setNewAthleteDob] = useState('');
  const [newAthleteKioskPin, setNewAthleteKioskPin] = useState('');
  const [newAthleteMembership, setNewAthleteMembership] = useState<MembershipType>('Trial Member');
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteTxnId, setConfirmDeleteTxnId] = useState<string | null>(null);
  const [deletingTxnId, setDeletingTxnId] = useState<string | null>(null);

  // Modals
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [editFirstName, setEditFirstName] = useState('');
  const [editLastName, setEditLastName] = useState('');
  const [editDisplayName, setEditDisplayName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editDob, setEditDob] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState('');
  const [editStreetNumber, setEditStreetNumber] = useState('');
  const [editStreetName, setEditStreetName] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editState, setEditState] = useState('');
  const [editZipCode, setEditZipCode] = useState('');
  const [editEmergencyName, setEditEmergencyName] = useState('');
  const [editEmergencyRelation, setEditEmergencyRelation] = useState('');
  const [editEmergencyPhone, setEditEmergencyPhone] = useState('');
  const [editBelt, setEditBelt] = useState<UserProfile['belt']>('White');
  const [editStripes, setEditStripes] = useState<number>(0);
  const [editPromoDate, setEditPromoDate] = useState('');
  const [editJoinedDate, setEditJoinedDate] = useState('');
  const [editMembershipType, setEditMembershipType] = useState<MembershipType>('Trial Member');
  const [editFeeSelection, setEditFeeSelection] = useState<string>('__custom__');
  const [editMembershipRate, setEditMembershipRate] = useState<string>('');
  const [editBillingFrequency, setEditBillingFrequency] = useState<string>('Monthly');
  const [editBillingStartDate, setEditBillingStartDate] = useState<string>('');
  const [editAutoPay, setEditAutoPay] = useState<boolean>(false);
  const [editBillingPriceId, setEditBillingPriceId] = useState<string>('');
  const [billingOverrideTouched, setBillingOverrideTouched] = useState<boolean>(false);
  const [clearBillingOverridesOnSave, setClearBillingOverridesOnSave] = useState<boolean>(false);
  const [editStatus, setEditStatus] = useState<UserProfile['status']>('active');
  const [editRole, setEditRole] = useState<UserProfile['role']>('member');
  const [editKioskCode, setEditKioskCode] = useState('');
  const [editPhotoError, setEditPhotoError] = useState<string | null>(null);

  const [notesUser, setNotesUser] = useState<UserProfile | null>(null);
  const [newNoteText, setNewNoteText] = useState('');

  const [curriculumUser, setCurriculumUser] = useState<UserProfile | null>(null);
  const [attendanceUser, setAttendanceUser] = useState<UserProfile | null>(null);
  const [attendanceMonth, setAttendanceMonth] = useState(new Date().toISOString().slice(0, 7));

  // Classes Form State
  const [clsTitle, setClsTitle] = useState('Fundamental Combatives');
  const [clsType, setClsType] = useState<ClassSession['type']>('Gi');
  const [clsDay, setClsDay] = useState('Monday');
  const [clsDate, setClsDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [clsTime, setClsTime] = useState('6:00 PM - 7:00 PM');
  const [clsInstructor, setClsInstructor] = useState('Coach Jerimie Fry');
  const [clsMats, setClsMats] = useState('Mat 1 (Main Hall)');
  const [clsCapacity, setClsCapacity] = useState('30');
  const [clsPrice, setClsPrice] = useState('0');
  const [clsProgramId, setClsProgramId] = useState('');
  const [clsTechniqueId, setClsTechniqueId] = useState('');
  const [clsProgramId2, setClsProgramId2] = useState('');
  const [clsTechniqueId2, setClsTechniqueId2] = useState('');
  const [clsTechniqueTitle2, setClsTechniqueTitle2] = useState('');
  const [showClsSecondLesson, setShowClsSecondLesson] = useState(false);
  const [showManageSecondLesson, setShowManageSecondLesson] = useState(false);
  const [isTimePickerOpen, setIsTimePickerOpen] = useState(false);

  // Class Attendance & Technique Modal State
  const [managingClassId, setManagingClassId] = useState<string | null>(null);
  const [manageDateKey, setManageDateKey] = useState(() => new Date().toISOString().slice(0, 10));
  const [manageAthleteSearch, setManageAthleteSearch] = useState('');
  const [attendanceBusyId, setAttendanceBusyId] = useState<string | null>(null);
  const [manageReservationBusyId, setManageReservationBusyId] = useState<string | null>(null);
  const [attendanceFeedback, setAttendanceFeedback] = useState<string | null>(null);
  const [confirmDeleteAllClasses, setConfirmDeleteAllClasses] = useState(false);
  const [deletingAllClasses, setDeletingAllClasses] = useState(false);
  const [confirmingDeleteClassId, setConfirmingDeleteClassId] = useState<string | null>(null);

  // Admin Curriculum Editor State
  const [selectedCurrProgId, setSelectedCurrProgId] = useState<string | null>(null);
  const [selectedCurrCategoryId, setSelectedCurrCategoryId] = useState<string>('all');
  const [currSearchQuery, setCurrSearchQuery] = useState('');
  const [currCategoryModal, setCurrCategoryModal] = useState<
    { mode: 'add' } | { mode: 'edit'; categoryId: string } | null
  >(null);
  const [currCatName, setCurrCatName] = useState('');
  const [currLessonModal, setCurrLessonModal] = useState<
    { mode: 'add' } | { mode: 'edit'; lessonId: string; originalCategoryId: string } | null
  >(null);
  const [currLessonCategoryId, setCurrLessonCategoryId] = useState<string>('');
  const [currLessonTitle, setCurrLessonTitle] = useState('');
  const [currLessonDesc, setCurrLessonDesc] = useState('');
  const [currLessonDuration, setCurrLessonDuration] = useState('');
  const [currDeleteTarget, setCurrDeleteTarget] = useState<
    | { kind: 'category'; categoryId: string; label: string }
    | { kind: 'lesson'; categoryId: string; lessonId: string; label: string }
    | null
  >(null);
  const [currBusy, setCurrBusy] = useState(false);
  const [currFeedback, setCurrFeedback] = useState<string | null>(null);

  // News Form State
  const [newsTitle, setNewsTitle] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [newsPriority, setNewsPriority] = useState<'normal' | 'urgent'>('normal');
  const [newsImages, setNewsImages] = useState<string[]>([]);
  const [newsImageUrlInput, setNewsImageUrlInput] = useState('');
  const [newsImageBusy, setNewsImageBusy] = useState(false);
  const [newsImageError, setNewsImageError] = useState<string | null>(null);
  const [confirmDeleteAllNews, setConfirmDeleteAllNews] = useState(false);
  const [deletingAllNews, setDeletingAllNews] = useState(false);
  const [newsFeedback, setNewsFeedback] = useState<string | null>(null);

  const membershipTypesList: MembershipType[] = membershipConfigs.map((c) => c.type);

  const filteredUsers = users.filter((u) => {
    const matchesSearch =
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.membershipType.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;
    if (statusFilter === 'pending')
      return u.status === 'pending_approval' || u.linkStatus === 'pending_review';
    if (statusFilter === 'trial') return u.membershipType === 'Trial Member';
    if (statusFilter === 'active')
      return u.status === 'active' && u.linkStatus !== 'pending_review';
    return true;
  });

  const openEditProfileModal = (usr: UserProfile) => {
    const parts = (usr.name || '').trim().split(/\s+/);
    setEditingUser(usr);
    setEditFirstName(usr.firstName || parts[0] || '');
    setEditLastName(usr.lastName || parts.slice(1).join(' ') || '');
    setEditDisplayName(usr.name || '');
    setEditPhone(usr.phone ?? '');
    setEditDob(usr.dateOfBirth ?? '');
    setEditPhotoUrl(usr.avatarUrl ?? '');
    setEditStreetNumber(usr.streetNumber ?? '');
    setEditStreetName(usr.streetName ?? '');
    setEditCity(usr.city ?? '');
    setEditState(usr.state ?? '');
    setEditZipCode(usr.zipCode ?? '');
    setEditEmergencyName(usr.emergencyContact?.name ?? '');
    setEditEmergencyRelation(usr.emergencyContact?.relation ?? '');
    setEditEmergencyPhone(usr.emergencyContact?.phone ?? '');
    setEditBelt(usr.belt || 'White');
    setEditStripes(Number(usr.stripes ?? 0));
    setEditPromoDate(usr.beltPromotionDate ?? '');
    setEditJoinedDate(usr.joinedDate ?? '');
    const initialMembershipType = usr.membershipType || 'Trial Member';
    setEditMembershipType(initialMembershipType);

    const { presets } = getTierBillingPresets(initialMembershipType, membershipConfigs);
    const hasExistingOverride =
      (usr.customMembershipRate !== undefined && usr.customMembershipRate !== null) ||
      usr.customAutoPay !== undefined ||
      Boolean(usr.membershipBillingStartDate && usr.membershipBillingStartDate.trim());

    if (hasExistingOverride) {
      const rateNum =
        usr.customMembershipRate !== undefined && usr.customMembershipRate !== null
          ? Number(usr.customMembershipRate)
          : null;
      const existingFreqLower = String(usr.membershipBillingLabel || '').trim().toLowerCase();
      const matchedPreset =
        rateNum !== null
          ? presets.find(
              (p) =>
                Math.abs(p.amount - rateNum) < 0.01 &&
                (!existingFreqLower || p.frequencyLabel.toLowerCase() === existingFreqLower)
            ) || presets.find((p) => Math.abs(p.amount - rateNum) < 0.01)
          : undefined;
      if (matchedPreset) {
        setEditFeeSelection(matchedPreset.key);
        setEditMembershipRate(matchedPreset.amount.toFixed(2));
        setEditBillingFrequency(
          usr.membershipBillingLabel || matchedPreset.frequencyLabel || 'Monthly'
        );
        setEditBillingPriceId(matchedPreset.stripePriceId || '');
      } else {
        setEditFeeSelection('__custom__');
        setEditMembershipRate(rateNum !== null ? String(rateNum) : '0.00');
        setEditBillingFrequency(
          usr.membershipBillingLabel ||
            (initialMembershipType === 'None' ||
            initialMembershipType === 'Trial Member' ||
            initialMembershipType === 'Coach'
              ? 'None'
              : presets[0]?.frequencyLabel || 'Monthly')
        );
        setEditBillingPriceId('');
      }
      setEditBillingStartDate(usr.membershipBillingStartDate || '');
      setEditAutoPay(Boolean(usr.customAutoPay));
      setBillingOverrideTouched(true);
      setClearBillingOverridesOnSave(false);
    } else {
      const matchedStripePreset =
        (usr.membershipStripePriceId &&
          presets.find((p) => p.stripePriceId === usr.membershipStripePriceId)) ||
        (usr.purchasedMembershipRate !== undefined &&
          usr.purchasedMembershipRate !== null &&
          presets.find(
            (p) => Math.abs(p.amount - Number(usr.purchasedMembershipRate)) < 0.01
          )) ||
        presets[0];

      if (matchedStripePreset) {
        setEditFeeSelection(matchedStripePreset.key);
        setEditMembershipRate(matchedStripePreset.amount.toFixed(2));
        setEditBillingFrequency(
          usr.membershipBillingLabel || matchedStripePreset.frequencyLabel || 'Monthly'
        );
        setEditBillingPriceId(matchedStripePreset.stripePriceId || '');
      } else {
        setEditFeeSelection('__custom__');
        setEditMembershipRate(
          usr.purchasedMembershipRate !== undefined && usr.purchasedMembershipRate !== null
            ? String(usr.purchasedMembershipRate)
            : '0.00'
        );
        setEditBillingFrequency(
          usr.membershipBillingLabel ||
            (initialMembershipType === 'None' ||
            initialMembershipType === 'Trial Member' ||
            initialMembershipType === 'Coach'
              ? 'None'
              : 'Monthly')
        );
        setEditBillingPriceId('');
      }
      setEditBillingStartDate('');
      setEditAutoPay(false);
      setBillingOverrideTouched(false);
      setClearBillingOverridesOnSave(false);
    }

    const isPrimaryAdmin =
      (usr.email || '').trim().toLowerCase() === 'wtxcombatives@gmail.com';
    setEditStatus(isPrimaryAdmin ? 'active' : usr.status || 'active');
    setEditRole(
      isPrimaryAdmin ? 'admin' : usr.role === 'admin' ? 'member' : usr.role || 'member'
    );
    setEditKioskCode('');
    setEditPhotoError(null);
    setRosterError(null);
    setGuardianSearchQuery('');
    setGuardianBusyId(null);
    setShowCreateUnderGuardian(false);
    setNewAthleteFirst('');
    setNewAthleteLast('');
    setNewAthleteDob('');
    setNewAthleteKioskPin('');
    setNewAthleteMembership('Trial Member');
  };

  const handleEditPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEditPhotoError(null);
    try {
      const compressed = await compressProductImageFile(file);
      setEditPhotoUrl(compressed);
    } catch {
      setEditPhotoError('Unable to compress photo. Please select a smaller PNG or JPG.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    const combinedFirstLast = `${editFirstName.trim()} ${editLastName.trim()}`.trim();
    const nextDisplayName = combinedFirstLast || editDisplayName.trim() || editingUser.name;
    if (!nextDisplayName) return;

    if (editKioskCode.trim().length > 0 && !isValidKioskCodeInput(editKioskCode)) {
      setEditPhotoError('Kiosk Code must be exactly 4 numeric digits (0–9), or leave blank.');
      return;
    }

    setBusyUserId(editingUser.id);
    setRosterError(null);
    setSyncMessage(null);

    const nextKioskCodeHash = isValidKioskCodeInput(editKioskCode)
      ? await hashKioskCode(editKioskCode, editingUser.id)
      : undefined;
    setEditKioskCode('');

    const membershipChanged = editMembershipType !== editingUser.membershipType;
    const tierConfig = membershipConfigs.find(
      (c) => c.type.trim().toLowerCase() === editMembershipType.trim().toLowerCase()
    );
    const nextMenus =
      membershipChanged && tierConfig ? getEffectiveAllowedMenus(tierConfig) : undefined;
    const nextPerms =
      membershipChanged && tierConfig
        ? nextMenus
          ? syncPermissionsFromAllowedMenus(tierConfig.defaultPermissions, nextMenus)
          : tierConfig.defaultPermissions
        : undefined;

    const isPrimaryAdmin =
      (editingUser.email || '').trim().toLowerCase() === 'wtxcombatives@gmail.com';
    const sanitizedMembershipType: MembershipType = isPrimaryAdmin
      ? 'Administrator'
      : editMembershipType === 'Administrator'
      ? editRole === 'guardian'
        ? 'None'
        : 'Trial Member'
      : editRole === 'guardian' &&
        (editMembershipType === 'Trial Member' || !editMembershipType)
      ? 'None'
      : editMembershipType;
    const derivedRole: UserProfile['role'] = isPrimaryAdmin
      ? 'admin'
      : sanitizedMembershipType === 'Coach' || editRole === 'coach'
      ? 'coach'
      : editRole === 'guardian'
      ? 'guardian'
      : 'member';

    const effectiveTierConfig = membershipConfigs.find(
      (c) => c.type.trim().toLowerCase() === sanitizedMembershipType.trim().toLowerCase()
    );
    const tierMenusForSave =
      (membershipChanged || sanitizedMembershipType !== editingUser.membershipType) &&
      effectiveTierConfig
        ? getEffectiveAllowedMenus(effectiveTierConfig)
        : sanitizedMembershipType.trim().toLowerCase() === 'none'
        ? (['profile', 'schedule', 'news', 'family', 'waivers'] as PortalMenuId[])
        : nextMenus;
    const tierPermsForSave =
      (membershipChanged || sanitizedMembershipType !== editingUser.membershipType) &&
      effectiveTierConfig
        ? tierMenusForSave
          ? syncPermissionsFromAllowedMenus(
              effectiveTierConfig.defaultPermissions,
              tierMenusForSave
            )
          : effectiveTierConfig.defaultPermissions
        : nextPerms;

    const emergencyContactData =
      editEmergencyName.trim() || editEmergencyPhone.trim() || editEmergencyRelation.trim()
        ? {
            name: editEmergencyName.trim(),
            phone: editEmergencyPhone.trim(),
            relation: editEmergencyRelation.trim() || 'Emergency Contact',
          }
        : { name: '', phone: '', relation: '' };

    const trimmedRate = editMembershipRate.trim();
    const parsedRate =
      trimmedRate !== '' && !Number.isNaN(Number(trimmedRate))
        ? Math.max(0, Number(trimmedRate))
        : 0;
    const isEffectiveMembershipChange =
      membershipChanged || sanitizedMembershipType !== editingUser.membershipType;

    const res = await onUpdateMember(editingUser.id, {
      displayName: nextDisplayName,
      firstName: editFirstName.trim(),
      lastName: editLastName.trim(),
      ...(editPhotoUrl ? { photoURL: editPhotoUrl } : {}),
      dateOfBirth: editDob.trim(),
      streetNumber: editStreetNumber.trim(),
      streetName: editStreetName.trim(),
      city: editCity.trim(),
      state: editState.trim(),
      zipCode: editZipCode.trim(),
      emergencyContact: emergencyContactData,
      belt: editBelt,
      stripes: Math.max(0, Math.min(4, Number(editStripes) || 0)),
      beltPromotionDate: editPromoDate.trim(),
      ...(editJoinedDate.trim() ? { joinedDate: editJoinedDate.trim() } : {}),
      membershipType: sanitizedMembershipType,
      ...(clearBillingOverridesOnSave
        ? {
            customMembershipRate: null,
            customAutoPay: null,
            membershipBillingStartDate: null,
            ...(isEffectiveMembershipChange
              ? {
                  purchasedMembershipRate: null,
                  membershipBillingLabel: null,
                  membershipStripePriceId: null,
                }
              : {}),
          }
        : billingOverrideTouched
        ? {
            customMembershipRate: parsedRate,
            membershipBillingLabel: editBillingFrequency || 'None',
            membershipBillingStartDate: editBillingStartDate.trim()
              ? editBillingStartDate.trim()
              : null,
            customAutoPay: editAutoPay,
            membershipStripePriceId:
              editFeeSelection !== '__custom__' && editBillingPriceId
                ? editBillingPriceId
                : null,
            ...(isEffectiveMembershipChange ? { purchasedMembershipRate: null } : {}),
          }
        : isEffectiveMembershipChange
        ? {
            purchasedMembershipRate: null,
            membershipBillingLabel: null,
            membershipStripePriceId: null,
          }
        : {}),
      status: isPrimaryAdmin ? 'active' : editStatus,
      role: derivedRole,
      ...(tierPermsForSave ? { permissions: tierPermsForSave } : {}),
      ...(tierMenusForSave ? { allowedMenus: tierMenusForSave } : {}),
      ...(nextKioskCodeHash ? { kioskCodeHash: nextKioskCodeHash } : {}),
    });

    if (res.ok) {
      await onUpdateMemberPhone(editingUser.id, editingUser.email, editPhone.trim());
    }
    setBusyUserId(null);
    if (!res.ok) {
      setRosterError(res.error || 'Failed to update member profile');
      return;
    }
    if (!billingOverrideTouched) {
      await onRecountFamily?.([editingUser.id]);
    }
    setSyncMessage(
      `Saved profile, rank, and membership access (${sanitizedMembershipType}) for ${nextDisplayName}.`
    );
    setEditingUser(null);
  };

  const handleSuspendToggle = async (usr: UserProfile) => {
    setBusyUserId(usr.id);
    setRosterError(null);
    setSyncMessage(null);
    const nextStatus = usr.status === 'suspended' ? 'active' : 'suspended';
    const res = await onUpdateMember(usr.id, { status: nextStatus });
    setBusyUserId(null);
    if (!res.ok) {
      setRosterError(res.error || 'Failed to update member status');
      return;
    }
    await onRecountFamily?.([usr.id]);
    setSyncMessage(
      nextStatus === 'suspended' ? `Suspended ${usr.name}` : `Reactivated ${usr.name}`
    );
  };

  const handleConfirmDeleteMember = async (usr: UserProfile) => {
    setBusyUserId(usr.id);
    setRosterError(null);
    setSyncMessage(null);
    const res = await onDeleteMember(usr.id);
    setBusyUserId(null);
    setConfirmDeleteId(null);
    if (!res.ok) {
      setRosterError(res.error || 'Failed to delete member record');
      return;
    }
    setEditingUser((prev) => (prev?.id === usr.id ? null : prev));
    setSyncMessage(`Permanently removed ${usr.name} from the roster and database.`);
  };

  const togglePermission = async (usr: UserProfile, key: keyof UserProfile['permissions']) => {
    setBusyUserId(usr.id);
    setRosterError(null);
    const nextPerms: MemberPermissions = {
      ...usr.permissions,
      [key]: !usr.permissions[key],
    };
    const res = await onUpdateMember(usr.id, { permissions: nextPerms });
    setBusyUserId(null);
    if (!res.ok) {
      setRosterError(res.error || 'Failed to update section permissions');
    }
  };

  const toggleStatus = async (usr: UserProfile) => {
    setBusyUserId(usr.id);
    setRosterError(null);
    const res = await onUpdateMember(usr.id, {
      status: usr.status === 'active' ? 'pending_approval' : 'active',
    });
    setBusyUserId(null);
    if (!res.ok) {
      setRosterError(res.error || 'Failed to update approval status');
      return;
    }
    await onRecountFamily?.([usr.id]);
  };

  const handleMembershipChange = async (usr: UserProfile, membershipType: MembershipType) => {
    setBusyUserId(usr.id);
    setRosterError(null);
    const role =
      membershipType === 'Administrator'
        ? 'admin'
        : membershipType === 'Coach'
        ? 'coach'
        : 'member';
    const tierConfig = membershipConfigs.find((c) => c.type === membershipType);
    const nextMenus = tierConfig ? getEffectiveAllowedMenus(tierConfig) : undefined;
    const nextPerms =
      tierConfig && nextMenus
        ? syncPermissionsFromAllowedMenus(tierConfig.defaultPermissions, nextMenus)
        : tierConfig?.defaultPermissions;
    const res = await onUpdateMember(usr.id, {
      membershipType,
      role,
      ...(nextPerms ? { permissions: nextPerms } : {}),
      ...(nextMenus ? { allowedMenus: nextMenus } : {}),
    });
    if (!res.ok) {
      setRosterError(res.error || 'Failed to update membership tier');
    } else {
      await onRecountFamily?.([usr.id]);
    }
    setBusyUserId(null);
  };

  const handleDeleteMemberPayment = async (txn: StripeTransaction) => {
    if (!onDeleteTransaction) return;
    setDeletingTxnId(txn.id);
    setRosterError(null);
    setSyncMessage(null);
    try {
      await onDeleteTransaction(txn.id);
      setConfirmDeleteTxnId(null);
      setSyncMessage(
        `Removed recorded ${txn.itemDetails || txn.type} payment ($${txn.amount.toFixed(2)}) for ${txn.customerName}.`
      );
    } catch (err: any) {
      setRosterError(err?.message || 'Failed to delete payment record');
    } finally {
      setDeletingTxnId(null);
    }
  };

  const handleBeltChange = async (
    usr: UserProfile,
    belt: UserProfile['belt']
  ) => {
    setBusyUserId(usr.id);
    setRosterError(null);
    const res = await onUpdateMember(usr.id, { belt });
    setBusyUserId(null);
    if (!res.ok) {
      setRosterError(sanitizeFriendlyErrorMessage(res.error, 'Failed to update belt rank'));
    }
  };

  const resolveLessonInfo = (programId: string, lessonId: string) => {
    if (!programId || !lessonId) return null;
    const prog = curriculumPrograms.find((p) => p.id === programId);
    if (!prog) return null;
    for (const cat of prog.categories) {
      const found = cat.lessons.find((l) => l.id === lessonId);
      if (found) return { program: prog, category: cat, lesson: found };
    }
    return null;
  };

  const weekdayFromDateInput = (dateStr: string): string => {
    if (!dateStr) return clsDay;
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return clsDay;
    const dt = new Date(y, m - 1, d);
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return names[dt.getDay()] || clsDay;
  };

  const handleCreateClass = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clsTitle.trim()) return;
    const lessonMatch = resolveLessonInfo(clsProgramId, clsTechniqueId);
    const lessonMatch2 = showClsSecondLesson
      ? resolveLessonInfo(clsProgramId2, clsTechniqueId2)
      : null;
    const targetDate = clsDate || new Date().toISOString().slice(0, 10);
    const derivedDay = weekdayFromDateInput(targetDate);
    const parsedPrice = parseFloat(clsPrice);
    onAddClass({
      id: `cls-${Date.now()}`,
      title: clsTitle.trim(),
      type: clsType,
      day: derivedDay,
      classDate: targetDate,
      time: clsTime.trim() || '6:00 PM - 7:00 PM',
      instructor: clsInstructor.trim() || 'Coach Jerimie Fry',
      mats: 'Mat 1 (Main Hall)',
      capacity: parseInt(clsCapacity, 10) || 30,
      ...(clsTitle === 'Special Event' && !isNaN(parsedPrice) && parsedPrice > 0
        ? { price: parsedPrice }
        : {}),
      bookedCount: 0,
      bookedUserIds: [],
      attendanceByDate: {},
      ...(lessonMatch
        ? {
            curriculumProgramId: lessonMatch.program.id,
            techniqueId: lessonMatch.lesson.id,
            techniqueTitle: lessonMatch.lesson.title,
          }
        : {}),
      ...(lessonMatch2
        ? {
            curriculumProgramId2: lessonMatch2.program.id,
            techniqueId2: lessonMatch2.lesson.id,
            techniqueTitle2: lessonMatch2.lesson.title,
          }
        : {}),
    });
    setClsTitle('Fundamental Combatives');
    setClsPrice('0');
    setClsDate(new Date().toISOString().slice(0, 10));
    setClsDay(weekdayFromDateInput(new Date().toISOString().slice(0, 10)));
    setClsTechniqueId('');
    setClsProgramId2('');
    setClsTechniqueId2('');
    setClsTechniqueTitle2('');
    setShowClsSecondLesson(false);
  };

  const handleConfirmDeleteAllClasses = async () => {
    setDeletingAllClasses(true);
    setAttendanceFeedback(null);
    try {
      if (onDeleteAllClasses) {
        await onDeleteAllClasses();
      } else {
        await Promise.all(classes.map((c) => Promise.resolve(onDeleteClass(c.id))));
      }
      setConfirmDeleteAllClasses(false);
      setAttendanceFeedback('All classes have been removed from the schedule.');
      setTimeout(() => setAttendanceFeedback(null), 4000);
    } finally {
      setDeletingAllClasses(false);
    }
  };

  const sortedCurriculumPrograms = [...curriculumPrograms].sort((a, b) => a.order - b.order);
  const activeCurriculumProgram = selectedCurrProgId
    ? sortedCurriculumPrograms.find((p) => p.id === selectedCurrProgId) || null
    : null;
  const activeCurriculumCategory =
    activeCurriculumProgram && selectedCurrCategoryId !== 'all'
      ? activeCurriculumProgram.categories.find((c) => c.id === selectedCurrCategoryId) || null
      : null;

  const handleSaveCurrCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCurriculumProgram || !currCatName.trim() || !currCategoryModal) return;
    setCurrBusy(true);
    setCurrFeedback(null);
    try {
      let nextCategories: CurriculumCategory[];
      if (currCategoryModal.mode === 'add') {
        const nextOrder =
          activeCurriculumProgram.categories.reduce((max, c) => Math.max(max, c.order || 0), 0) + 1;
        const newCat: CurriculumCategory = {
          id: `ccat-${Date.now()}`,
          name: currCatName.trim(),
          order: nextOrder,
          lessons: [],
        };
        nextCategories = [...activeCurriculumProgram.categories, newCat];
        setCurrFeedback(`Added category "${newCat.name}" to ${activeCurriculumProgram.name}.`);
      } else {
        nextCategories = activeCurriculumProgram.categories.map((cat) =>
          cat.id === currCategoryModal.categoryId ? { ...cat, name: currCatName.trim() } : cat
        );
        setCurrFeedback(`Renamed category to "${currCatName.trim()}".`);
      }
      await onSaveCurriculumProgram({
        ...activeCurriculumProgram,
        categories: nextCategories,
      });
      setCurrCategoryModal(null);
      setCurrCatName('');
    } finally {
      setCurrBusy(false);
    }
  };

  const handleSaveCurrLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !activeCurriculumProgram ||
      !currLessonCategoryId ||
      !currLessonTitle.trim() ||
      !currLessonModal
    ) {
      return;
    }
    const targetCategory = activeCurriculumProgram.categories.find(
      (c) => c.id === currLessonCategoryId
    );
    if (!targetCategory) return;

    setCurrBusy(true);
    setCurrFeedback(null);
    try {
      let nextCategories: CurriculumCategory[];

      if (currLessonModal.mode === 'add') {
        const nextOrder =
          activeCurriculumProgram.categories
            .flatMap((c) => c.lessons)
            .reduce((max, l) => Math.max(max, l.order || 0), 0) + 1;
        const newLesson: CurriculumLesson = {
          id: `clesson-${Date.now()}`,
          title: currLessonTitle.trim(),
          order: nextOrder,
          ...(currLessonDesc.trim() ? { description: currLessonDesc.trim() } : {}),
          ...(currLessonDuration.trim() ? { videoDuration: currLessonDuration.trim() } : {}),
        };
        nextCategories = activeCurriculumProgram.categories.map((cat) =>
          cat.id === targetCategory.id
            ? { ...cat, lessons: [...cat.lessons, newLesson] }
            : cat
        );
        setCurrFeedback(`Added "${newLesson.title}" to ${targetCategory.name}.`);
      } else {
        const { lessonId, originalCategoryId } = currLessonModal;
        const originalCat = activeCurriculumProgram.categories.find(
          (c) => c.id === originalCategoryId
        );
        const existingLesson = originalCat?.lessons.find((l) => l.id === lessonId);
        const updatedLesson: CurriculumLesson = {
          ...(existingLesson || { id: lessonId, order: 1 }),
          id: lessonId,
          title: currLessonTitle.trim(),
          description: currLessonDesc.trim() || undefined,
          videoDuration: currLessonDuration.trim() || undefined,
        };

        if (originalCategoryId === targetCategory.id) {
          nextCategories = activeCurriculumProgram.categories.map((cat) =>
            cat.id === targetCategory.id
              ? {
                  ...cat,
                  lessons: cat.lessons.map((l) => (l.id === lessonId ? updatedLesson : l)),
                }
              : cat
          );
        } else {
          nextCategories = activeCurriculumProgram.categories.map((cat) => {
            if (cat.id === originalCategoryId) {
              return { ...cat, lessons: cat.lessons.filter((l) => l.id !== lessonId) };
            }
            if (cat.id === targetCategory.id) {
              return { ...cat, lessons: [...cat.lessons, updatedLesson] };
            }
            return cat;
          });
        }
        setCurrFeedback(`Updated lesson "${updatedLesson.title}".`);
      }

      await onSaveCurriculumProgram({
        ...activeCurriculumProgram,
        categories: nextCategories,
      });
      setCurrLessonModal(null);
      setCurrLessonTitle('');
      setCurrLessonDesc('');
      setCurrLessonDuration('');
    } finally {
      setCurrBusy(false);
    }
  };

  const handleConfirmCurrDelete = async () => {
    if (!activeCurriculumProgram || !currDeleteTarget) return;
    setCurrBusy(true);
    setCurrFeedback(null);
    try {
      let nextCategories: CurriculumCategory[];
      if (currDeleteTarget.kind === 'category') {
        nextCategories = activeCurriculumProgram.categories.filter(
          (c) => c.id !== currDeleteTarget.categoryId
        );
        if (selectedCurrCategoryId === currDeleteTarget.categoryId) {
          setSelectedCurrCategoryId('all');
        }
        setCurrFeedback(`Removed category "${currDeleteTarget.label}".`);
      } else {
        nextCategories = activeCurriculumProgram.categories.map((c) =>
          c.id === currDeleteTarget.categoryId
            ? {
                ...c,
                lessons: c.lessons.filter((l) => l.id !== currDeleteTarget.lessonId),
              }
            : c
        );
        setCurrFeedback(`Removed lesson "${currDeleteTarget.label}".`);
      }
      await onSaveCurriculumProgram({
        ...activeCurriculumProgram,
        categories: nextCategories,
      });
      setCurrDeleteTarget(null);
    } finally {
      setCurrBusy(false);
    }
  };

  const handleAddNewsImageFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setNewsImageBusy(true);
    setNewsImageError(null);
    try {
      const next: string[] = [...newsImages];
      for (let i = 0; i < files.length; i++) {
        if (next.length >= 4) {
          setNewsImageError('Maximum 4 images per news post.');
          break;
        }
        const compressed = await compressNewsImageFile(files[i]);
        next.push(compressed);
      }
      setNewsImages(next);
    } catch (err: any) {
      setNewsImageError(err?.message || 'Unable to process image.');
    } finally {
      setNewsImageBusy(false);
    }
  };

  const handleAddNewsImageUrl = () => {
    const url = newsImageUrlInput.trim();
    if (!url) return;
    if (newsImages.length >= 4) {
      setNewsImageError('Maximum 4 images per news post.');
      return;
    }
    setNewsImageError(null);
    setNewsImages((prev) => [...prev, url]);
    setNewsImageUrlInput('');
  };

  const handleCreateNews = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsTitle.trim()) return;
    onAddAnnouncement({
      id: `ann-${Date.now()}`,
      title: newsTitle.trim(),
      date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      author: 'Academy Management',
      content: newsContent.trim() || 'Academy announcement update.',
      priority: newsPriority,
      ...(newsImages.length > 0 ? { imageUrls: newsImages } : {}),
    });
    setNewsTitle('');
    setNewsContent('');
    setNewsImages([]);
    setNewsImageUrlInput('');
    setNewsImageError(null);
    setNewsFeedback('News post published.');
    setTimeout(() => setNewsFeedback(null), 3500);
  };

  const handleConfirmDeleteAllNews = async () => {
    setDeletingAllNews(true);
    setNewsFeedback(null);
    try {
      if (onDeleteAllAnnouncements) {
        await onDeleteAllAnnouncements();
      } else {
        await Promise.all(announcements.map((a) => Promise.resolve(onDeleteAnnouncement(a.id))));
      }
      setConfirmDeleteAllNews(false);
      setNewsFeedback('All news posts have been removed.');
      setTimeout(() => setNewsFeedback(null), 4000);
    } finally {
      setDeletingAllNews(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* TAB 1: ATHLETES ROSTER */}
      {activeSection === 'athletes' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-black uppercase tracking-wide text-white">
                  Athletes Roster &amp; Trial Approvals
                </h2>
                {rosterSource === 'supabase' && (
                  <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    Supabase Preview Roster
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400">
                {rosterSource === 'supabase'
                  ? 'New Supabase sign-ins automatically join as Trial Members (Pending Approval). Approve members and assign membership tiers & section access directly in Supabase.'
                  : 'New Google sign-ins automatically join as Trial Members (Pending Approval). Approve members and assign membership tiers & section access directly in Firestore.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={pullingStripeCustomers || verifyingStripeMemberships}
                onClick={async () => {
                  setPullingStripeCustomers(true);
                  setRosterError(null);
                  setSyncMessage(null);
                  try {
                    const res =
                      rosterSource === 'supabase'
                        ? await pullAndSyncStripeCustomersToSupabase(users)
                        : await pullAndSyncStripeCustomersInDb(users);
                    if (rosterSource === 'supabase' && !res.error) {
                      await onRefreshSupabaseAthletes?.();
                    }
                    if (!res.stripeConfigured || res.error) {
                      setRosterError(
                        res.error ||
                          'Stripe is not configured on the server yet. Add STRIPE_SECRET_KEY in AI Studio App Settings -> Secrets, then retry.'
                      );
                    } else if (res.totalCustomers === 0) {
                      setSyncMessage(
                        `Connected to Stripe (${(res.stripeMode || 'live').toUpperCase()} mode), and found 0 active customers.`
                      );
                    } else {
                      const ectorNote = res.ectorFound
                        ? ' Ector Martinez assigned OG College Student membership.'
                        : '';
                      const staffNote =
                        res.skippedStaffCount > 0
                          ? ` (${res.skippedStaffCount} staff account(s) kept intact.)`
                          : '';
                      setSyncMessage(
                        `Pulled ${res.totalCustomers} Stripe customer(s) (${res.createdCount} added, ${res.updatedCount} updated)${
                          rosterSource === 'supabase' ? ' into Supabase' : ''
                        } as Trial Members.${ectorNote}${staffNote}`
                      );
                    }
                  } catch (err: any) {
                    setRosterError(err?.message || 'Failed to pull customers from Stripe.');
                  } finally {
                    setPullingStripeCustomers(false);
                  }
                }}
                className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-emerald-300 text-xs font-bold uppercase tracking-wider rounded-xl border border-emerald-500/30 flex items-center gap-2 transition-colors"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-emerald-400 ${
                    pullingStripeCustomers ? 'animate-spin' : ''
                  }`}
                />
                <span>
                  {pullingStripeCustomers ? 'Pulling Customers...' : 'Pull Stripe Customers'}
                </span>
              </button>
              <button
                type="button"
                disabled={verifyingStripeMemberships || pullingStripeCustomers}
                onClick={async () => {
                  setVerifyingStripeMemberships(true);
                  setRosterError(null);
                  setSyncMessage(null);
                  try {
                    if (rosterSource === 'supabase') {
                      const res = await pullAndSyncStripeCustomersToSupabase(users);
                      if (!res.success || res.error) {
                        setRosterError(res.error || 'Failed to verify Stripe customers in Supabase.');
                      } else {
                        await onRefreshSupabaseAthletes?.();
                        setSyncMessage(
                          `Supabase Stripe Sync (${(res.stripeMode || 'live').toUpperCase()}): ${res.totalCustomers} Stripe customer(s) checked (${res.createdCount} added, ${res.updatedCount} updated, ${res.skippedStaffCount} staff preserved).`
                        );
                      }
                      return;
                    }
                    const res = await repairUsersAndVerifyStripeMembershipsInDb(
                      users,
                      membershipConfigs
                    );
                    if (res.error) {
                      setRosterError(res.error);
                    } else {
                      setSyncMessage(
                        `Stripe Verification (${(res.stripeMode || 'live').toUpperCase()}): ${res.verifiedPaidCount} paid membership(s) verified, ${res.resetToTrialCount} set to Trial Member, ${res.fixedAdminCount} non-admin account(s) corrected.`
                      );
                    }
                  } catch (err: any) {
                    setRosterError(err?.message || 'Failed to verify Stripe memberships.');
                  } finally {
                    setVerifyingStripeMemberships(false);
                  }
                }}
                className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-amber-300 text-xs font-bold uppercase tracking-wider rounded-xl border border-amber-500/30 flex items-center gap-2 transition-colors"
              >
                <ShieldCheck
                  className={`w-3.5 h-3.5 text-amber-400 ${
                    verifyingStripeMemberships ? 'animate-pulse' : ''
                  }`}
                />
                <span>
                  {verifyingStripeMemberships ? 'Verifying Stripe...' : 'Verify Stripe & Roles'}
                </span>
              </button>
              {onOpenDataSheets && (
                <button
                  type="button"
                  onClick={onOpenDataSheets}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold uppercase tracking-wider rounded-xl border border-zinc-700 flex items-center gap-2 transition-colors"
                >
                  <Database className="w-3.5 h-3.5 text-red-400" />
                  <span>Open Data Sheets</span>
                </button>
              )}
              <button
                onClick={() => setIsAddMemberOpen(true)}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>Add Member</span>
              </button>
            </div>
          </div>

          {syncMessage && (
            <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-4 py-2.5 text-xs font-bold text-emerald-400">
              {syncMessage}
            </div>
          )}

          {rosterError && (
            <div className="bg-red-500/15 border border-red-500/30 rounded-xl px-4 py-2.5 text-xs font-bold text-red-400">
              {rosterError}
            </div>
          )}

          {/* Search & Status Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
              <input
                type="text"
                placeholder="Search athlete name, email, or membership..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
              />
            </div>
            <div className="flex gap-2 font-mono text-xs overflow-x-auto">
              {(
                [
                  { key: 'all', label: `All (${users.length})` },
                  {
                    key: 'pending',
                    label: `Pending (${
                      users.filter(
                        (u) => u.status === 'pending_approval' || u.linkStatus === 'pending_review'
                      ).length
                    })`,
                  },
                  {
                    key: 'trial',
                    label: `Trial (${users.filter((u) => u.membershipType === 'Trial Member').length})`,
                  },
                  {
                    key: 'active',
                    label: `Active (${
                      users.filter(
                        (u) => u.status === 'active' && u.linkStatus !== 'pending_review'
                      ).length
                    })`,
                  },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  onClick={() => setStatusFilter(f.key)}
                  className={`px-3.5 py-2 rounded-xl border font-bold whitespace-nowrap transition-colors ${
                    statusFilter === f.key
                      ? 'bg-red-600 text-white border-red-600'
                      : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {/* Categorized Athlete Sections (Image 3) */}
          {(() => {
            const adminCoachList = filteredUsers.filter(
              (u) => u.role === 'admin' || u.role === 'coach'
            );
            const inactiveList = filteredUsers.filter((u) => u.status === 'suspended');
            const guardianList = filteredUsers.filter(
              (u) =>
                u.status !== 'suspended' &&
                !adminCoachList.includes(u) &&
                (u.role === 'guardian' ||
                  String(u.membershipType || '').trim().toLowerCase() === 'none' ||
                  u.membershipType?.toLowerCase().includes('guardian') ||
                  u.membershipType?.toLowerCase().includes('parent'))
            );
            const trialList = filteredUsers.filter(
              (u) =>
                u.role === 'member' &&
                u.membershipType === 'Trial Member' &&
                u.status !== 'suspended' &&
                !guardianList.includes(u)
            );
            const memberRosterList = filteredUsers.filter(
              (u) =>
                u.role === 'member' &&
                u.membershipType !== 'Trial Member' &&
                u.status !== 'suspended' &&
                !guardianList.includes(u) &&
                !adminCoachList.includes(u)
            );

            const sections = [
              { title: 'ADMINS AND COACHES', list: adminCoachList },
              { title: 'TRIAL MEMBERS', list: trialList },
              { title: 'MEMBER ROSTER', list: memberRosterList },
              { title: 'GUARDIANS', list: guardianList },
              { title: 'INACTIVE MEMBERS', list: inactiveList },
            ];

            return sections.map((sec) => {
              if (sec.list.length === 0) return null;
              return (
                <div key={sec.title} className="space-y-3 pt-2">
                  <div className="text-xs font-black uppercase tracking-widest text-red-500 font-mono">
                    {sec.title} ({sec.list.length})
                  </div>
                  <div className="space-y-3">
                    {sec.list.map((usr) => {
                      const isBusy = busyUserId === usr.id;
                      const isSuspended = usr.status === 'suspended';
                      const lastSeenText = (() => {
                        if (usr.lastLoginAt) {
                          try {
                            const d = new Date(usr.lastLoginAt);
                            if (!isNaN(d.getTime())) {
                              return `Last Seen ${d.toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric',
                              })}`;
                            }
                          } catch {}
                        }
                        const t = transactions.find((txn) =>
                          txn.customerName.toLowerCase().includes(usr.name.toLowerCase())
                        );
                        if (t) return `Last Seen ${t.date}`;
                        return 'Last Seen Never';
                      })();

                      return (
                        <div
                          key={usr.id}
                          className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-sm"
                        >
                          <div className="flex items-center gap-4">
                            <img
                              src={usr.avatarUrl}
                              alt={usr.name}
                              className="w-12 h-12 rounded-full object-cover border border-zinc-700 shrink-0"
                            />
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-black text-white">{usr.name}</span>
                                <span className="text-xs text-zinc-400 font-mono">
                                  {usr.email}
                                </span>
                                {isSuspended && (
                                  <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border bg-amber-500/20 text-amber-400 border-amber-500/40">
                                    Suspended
                                  </span>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-3 mt-1.5 text-xs">
                                <span className="font-mono text-zinc-400">{lastSeenText}</span>

                                {/* Belt Rank Icon Badge with Stripes (Hidden for Guardian/None accounts) */}
                                {!isNoBeltRankUser(usr) &&
                                  (() => {
                                    const belt = usr.belt || 'White';
                                    const stripes = usr.stripes || 0;
                                    const lower = belt.toLowerCase();
                                    let beltBg = 'bg-zinc-200 border-zinc-300';
                                    let sleeveBg = 'bg-zinc-900';
                                    let textColor = 'text-zinc-200';
                                    if (lower.includes('grey') || lower.includes('gray')) {
                                      beltBg = 'bg-zinc-500 border-zinc-400';
                                      textColor = 'text-zinc-200';
                                    } else if (lower.includes('yellow')) {
                                      beltBg = 'bg-yellow-400 border-yellow-500';
                                      textColor = 'text-yellow-300';
                                    } else if (lower.includes('orange')) {
                                      beltBg = 'bg-orange-500 border-orange-600';
                                      textColor = 'text-orange-300';
                                    } else if (lower.includes('green')) {
                                      beltBg = 'bg-emerald-600 border-emerald-500';
                                      textColor = 'text-emerald-300';
                                    } else if (lower.includes('blue')) {
                                      beltBg = 'bg-blue-600 border-blue-500';
                                      textColor = 'text-blue-300';
                                    } else if (lower.includes('purple')) {
                                      beltBg = 'bg-purple-600 border-purple-500';
                                      textColor = 'text-purple-300';
                                    } else if (lower.includes('brown')) {
                                      beltBg = 'bg-amber-800 border-amber-700';
                                      textColor = 'text-amber-300';
                                    } else if (lower.includes('black')) {
                                      beltBg = 'bg-zinc-950 border-zinc-700';
                                      sleeveBg = 'bg-red-600';
                                      textColor = 'text-zinc-100';
                                    }

                                    return (
                                      <div
                                        className="inline-flex items-center gap-2 px-2 py-0.5 rounded-lg bg-zinc-950 border border-zinc-800"
                                        title={`${belt} Belt · ${stripes} Stripe(s)`}
                                      >
                                        <div
                                          className={`h-3.5 w-14 rounded-xs border flex overflow-hidden shadow-xs shrink-0 ${beltBg}`}
                                        >
                                          <div className="flex-1" />
                                          <div
                                            className={`w-4.5 h-full ${sleeveBg} flex items-center justify-evenly px-0.5`}
                                          >
                                            {Array.from({ length: Math.min(stripes, 4) }).map(
                                              (_, i) => (
                                                <div
                                                  key={i}
                                                  className="w-0.5 h-2 bg-white rounded-xs"
                                                />
                                              )
                                            )}
                                          </div>
                                        </div>
                                        <span
                                          className={`text-[11px] font-black uppercase tracking-wider ${textColor}`}
                                        >
                                          {belt}
                                        </span>
                                      </div>
                                    );
                                  })()}

                                <span className="font-bold text-red-400 font-mono">
                                  {usr.membershipType}
                                </span>
                                {usr.role === 'guardian' && (
                                  <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
                                    Guardian ·{' '}
                                    {
                                      users.filter(
                                        (a) =>
                                          a.id !== usr.id &&
                                          (a.guardianIds?.includes(usr.id) ||
                                            usr.managedAthleteIds?.includes(a.id))
                                      ).length
                                    }{' '}
                                    Athlete(s)
                                  </span>
                                )}
                                {usr.guardianIds && usr.guardianIds.length > 0 && (
                                  <span className="text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded border bg-cyan-500/15 text-cyan-300 border-cyan-500/30">
                                    Linked to Guardian
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Action Buttons & Icons */}
                          <div className="flex flex-wrap items-center gap-2">
                            {usr.linkStatus === 'pending_review' && (
                              <span
                                title={usr.linkReviewNotes || 'Matched imported profile — awaiting admin verification'}
                                className="text-[10px] px-2 py-1 rounded-lg font-mono font-bold uppercase tracking-wider bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                              >
                                Link Review
                              </span>
                            )}

                            {/* Approve Button for Pending Trial or Pending Link Review */}
                            {(usr.status === 'pending_approval' ||
                              usr.linkStatus === 'pending_review') && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={async () => {
                                  setBusyUserId(usr.id);
                                  setRosterError(null);
                                  const res = await onUpdateMember(usr.id, {
                                    status: 'active',
                                  });
                                  setBusyUserId(null);
                                  if (!res.ok) {
                                    setRosterError(res.error || 'Failed to approve member');
                                  } else {
                                    setSyncMessage(
                                      `Approved ${usr.name} (${usr.email}). Updated in Roster & Athletes Data Sheet.`
                                    );
                                    await onRecountFamily?.([usr.id]);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{isBusy ? 'Approving...' : 'Approve'}</span>
                              </button>
                            )}

                            {/* Status badge */}
                            <span
                              className={`text-[11px] px-2.5 py-1 rounded-lg font-bold uppercase tracking-wider ${
                                usr.status === 'active' && usr.linkStatus !== 'pending_review'
                                  ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                              }`}
                            >
                              {usr.status === 'active' && usr.linkStatus !== 'pending_review'
                                ? 'Active'
                                : 'Pending'}
                            </span>

                            {/* Curriculum Checkmarks Icon */}
                            <button
                              type="button"
                              onClick={() => setCurriculumUser(usr)}
                              title="View & Mark Curriculum Techniques"
                              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-zinc-700 transition-colors"
                            >
                              <FileText className="w-4 h-4 text-cyan-400" />
                            </button>

                            {/* Attendance History Clock Icon */}
                            <button
                              type="button"
                              onClick={() => setAttendanceUser(usr)}
                              title="View Attendance History"
                              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-zinc-700 transition-colors"
                            >
                              <Clock className="w-4 h-4 text-amber-400" />
                            </button>

                            {/* Coach Notes Notepad Icon */}
                            <button
                              type="button"
                              onClick={() => setNotesUser(usr)}
                              title="Coach Notes & Feedback"
                              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-zinc-700 transition-colors"
                            >
                              <Edit3 className="w-4 h-4 text-emerald-400" />
                            </button>

                            {/* Preview Portal Button */}
                            {onPreviewUser && (
                              <button
                                type="button"
                                onClick={() => onPreviewUser(usr)}
                                title="Preview Portal as Athlete"
                                className="px-3 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border border-blue-500/40 text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-1.5"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Preview portal</span>
                              </button>
                            )}

                            {/* Edit Button */}
                            <button
                              type="button"
                              onClick={() => openEditProfileModal(usr)}
                              title="Edit Athlete Profile"
                              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-zinc-700 transition-colors"
                            >
                              <Edit3 className="w-4 h-4 text-red-400" />
                            </button>

                            {/* Delete Member Button */}
                            {(usr.email || '').trim().toLowerCase() !== 'wtxcombatives@gmail.com' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setRosterError(null);
                                  setConfirmDeleteId(usr.id);
                                }}
                                title="Delete Member from Roster & Database"
                                className="p-2 rounded-xl bg-zinc-800 hover:bg-red-600/20 text-zinc-400 hover:text-red-400 border border-zinc-700 hover:border-red-500/40 transition-colors disabled:opacity-50"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            });
          })()}
        </div>
      )}

      {/* TAB 2: CLASSES & ATTENDANCE */}
      {activeSection === 'classes' && (
        <div className="space-y-6">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Calendar className="w-6 h-6 text-red-500" />
                <div>
                  <h2 className="text-xl font-black uppercase tracking-wide text-white">
                    Classes &amp; Attendance Management
                  </h2>
                  <p className="text-xs text-zinc-400">
                    Host scheduled classes, assign the Curriculum Technique being taught, and check off athletes who attend.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {classes.length > 0 && (
                  !confirmDeleteAllClasses ? (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAllClasses(true)}
                      className="px-4 py-2 bg-red-600/15 hover:bg-red-600/25 text-red-400 border border-red-600/40 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Remove All Classes ({classes.length})</span>
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 bg-red-950/40 border border-red-600/50 rounded-xl px-3 py-1.5">
                      <span className="text-xs font-bold text-red-300">
                        Remove all {classes.length} classes?
                      </span>
                      <button
                        type="button"
                        disabled={deletingAllClasses}
                        onClick={handleConfirmDeleteAllClasses}
                        className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg disabled:opacity-50"
                      >
                        {deletingAllClasses ? 'Removing...' : 'Confirm Remove All'}
                      </button>
                      <button
                        type="button"
                        disabled={deletingAllClasses}
                        onClick={() => setConfirmDeleteAllClasses(false)}
                        className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded-lg"
                      >
                        Cancel
                      </button>
                    </div>
                  )
                )}
                {onOpenKiosk && (
                  <button
                    type="button"
                    onClick={onOpenKiosk}
                    className="px-4 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-black uppercase tracking-wider text-white flex items-center gap-2 transition-colors"
                  >
                    <Tablet className="w-4 h-4 text-red-500" />
                    <span>Open Door Kiosk (/kiosk)</span>
                  </button>
                )}
              </div>
            </div>

            {attendanceFeedback && (
              <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-4 py-2.5 text-xs font-bold text-emerald-400">
                {attendanceFeedback}
              </div>
            )}

            <form
              onSubmit={handleCreateClass}
              className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4"
            >
              {/* Class Title */}
              <div className={clsTitle === 'Special Event' ? 'sm:col-span-1' : 'sm:col-span-2'}>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Class Title
                </label>
                <select
                  value={clsTitle}
                  onChange={(e) => setClsTitle(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                >
                  <option value="Fundamental Combatives">Fundamental Combatives</option>
                  <option value="Advanced Jiu-Jitsu">Advanced Jiu-Jitsu</option>
                  <option value="Special Event">Special Event</option>
                  <option value="Open Mat">Open Mat</option>
                  <option value="Consultation">Consultation</option>
                  <option value="Private Session">Private Session</option>
                </select>
              </div>

              {/* Special Event Price */}
              {clsTitle === 'Special Event' && (
                <div className="sm:col-span-1">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-400 mb-1">
                    Event Fee ($ USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder="e.g. 25"
                    value={clsPrice}
                    onChange={(e) => setClsPrice(e.target.value)}
                    className="w-full bg-zinc-900 border border-amber-500/40 rounded-lg px-3 py-2 text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}

              {/* Specific Date */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Class Date (Required)
                </label>
                <input
                  type="date"
                  required
                  value={clsDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setClsDate(val);
                    if (val) setClsDay(weekdayFromDateInput(val));
                  }}
                  title="Specific calendar date for this class"
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:border-red-600 focus:outline-none"
                />
                <span className="text-[10px] text-zinc-500 mt-1 block">
                  Scheduled for this date only (no weekly recurring)
                </span>
              </div>

              {/* Weekday */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Weekday (Auto from date)
                </label>
                <input
                  type="text"
                  disabled
                  value={clsDay}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-300 font-mono disabled:opacity-75"
                />
              </div>

              {/* Class Type */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Class Type
                </label>
                <select
                  value={clsType}
                  onChange={(e) => setClsType(e.target.value as ClassSession['type'])}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
                >
                  <option value="Gi">Gi</option>
                  <option value="No-Gi">No-Gi</option>
                  <option value="Mixed">Mixed</option>
                </select>
              </div>

              {/* Time */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Time (Click to Select)
                </label>
                <button
                  type="button"
                  onClick={() => setIsTimePickerOpen(true)}
                  className="w-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white font-mono flex items-center justify-between transition-colors text-left"
                >
                  <span className="truncate font-bold">{clsTime}</span>
                  <Clock className="w-3.5 h-3.5 text-red-500 shrink-0" />
                </button>
              </div>

              {isTimePickerOpen && (
                <TimePickerWheel
                  value={clsTime}
                  onChange={(newTime) => setClsTime(newTime)}
                  onClose={() => setIsTimePickerOpen(false)}
                />
              )}

              {/* Instructor */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Instructor
                </label>
                <input
                  type="text"
                  placeholder="Instructor"
                  value={clsInstructor}
                  onChange={(e) => setClsInstructor(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
                />
              </div>

              {/* Capacity */}
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Capacity
                </label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  placeholder="Capacity (e.g. 30)"
                  value={clsCapacity}
                  onChange={(e) => setClsCapacity(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white font-mono"
                />
              </div>

              {/* Curriculum Technique Slot 1 */}
              <div className="sm:col-span-2 lg:col-span-3">
                <CurriculumLessonDropdown
                  programId={clsProgramId}
                  techniqueId={clsTechniqueId}
                  curriculumPrograms={curriculumPrograms}
                  label="Curriculum Technique Being Taught (Lesson 1)"
                  slotNumber={1}
                  onSelectProgram={(pId) => {
                    setClsProgramId(pId);
                    setClsTechniqueId('');
                  }}
                  onSelectTechnique={(tId) => setClsTechniqueId(tId)}
                />
              </div>

              {/* Curriculum Technique Slot 2 */}
              {showClsSecondLesson && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <CurriculumLessonDropdown
                    programId={clsProgramId2 || clsProgramId}
                    techniqueId={clsTechniqueId2}
                    techniqueTitle={clsTechniqueTitle2}
                    curriculumPrograms={curriculumPrograms}
                    label="Curriculum Technique Being Taught (Second Lesson)"
                    slotNumber={2}
                    onRemoveSlot={() => {
                      setShowClsSecondLesson(false);
                      setClsProgramId2('');
                      setClsTechniqueId2('');
                      setClsTechniqueTitle2('');
                    }}
                    onSelectProgram={(pId) => {
                      setClsProgramId2(pId);
                      setClsTechniqueId2('');
                      setClsTechniqueTitle2('');
                    }}
                    onSelectTechnique={(tId, tTitle) => {
                      setClsTechniqueId2(tId);
                      setClsTechniqueTitle2(tTitle);
                    }}
                  />
                </div>
              )}

              {/* Bottom Action Bar: Button on the far left across from Submit / Host Class */}
              <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowClsSecondLesson((prev) => {
                      const next = !prev;
                      if (!next) {
                        setClsProgramId2('');
                        setClsTechniqueId2('');
                        setClsTechniqueTitle2('');
                      } else if (!clsProgramId2 && clsProgramId) {
                        setClsProgramId2(clsProgramId);
                      }
                      return next;
                    });
                  }}
                  className="px-3.5 py-2 rounded-lg border border-dashed border-blue-500/50 hover:border-blue-400 bg-blue-950/20 hover:bg-blue-900/30 text-blue-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-4 h-4 text-blue-400" />
                  <span>
                    {showClsSecondLesson ? '— Remove Second Lesson' : '+ Add Second Lesson'}
                  </span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-5 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg flex items-center justify-center gap-1.5 shadow-lg shadow-red-600/30 transition-colors h-[38px]"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Host Class</span>
                  </button>
                </div>
              </div>
            </form>

            <div className="space-y-3 pt-2">
              {classes.length === 0 ? (
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-6 text-center text-xs text-zinc-400">
                  No classes scheduled yet. Use the form above to add classes manually.
                </div>
              ) : (
                classes.map((cls) => (
                  <div
                    key={cls.id}
                    className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-red-600/15 text-red-400 text-[10px] font-black uppercase">
                          {cls.classDate ? `${cls.classDate} (${cls.day})` : `${cls.day} · Weekly`} · {cls.type}
                        </span>
                        <span className="text-xs font-mono text-zinc-400">{cls.time}</span>
                      </div>
                      <div className="text-sm font-black text-white">{cls.title}</div>
                      <div className="text-xs text-zinc-400 font-mono">
                        {cls.instructor} · {cls.mats}
                      </div>
                      {(cls.techniqueTitle || cls.techniqueTitle2) ? (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          {cls.techniqueTitle && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600/15 border border-blue-500/30 text-blue-300 text-[11px] font-bold">
                              <BookOpen className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                              <span>L1: {cls.techniqueTitle}</span>
                            </div>
                          )}
                          {cls.techniqueTitle2 && (
                            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-600/15 border border-purple-500/30 text-purple-300 text-[11px] font-bold">
                              <BookOpen className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                              <span>L2: {cls.techniqueTitle2}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] text-amber-400/80 font-mono mt-1">
                          No curriculum technique assigned yet
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-bold px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-amber-400">
                        {cls.bookedCount} / {cls.capacity} Reserved
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setManagingClassId(cls.id);
                          setManageDateKey(cls.classDate || new Date().toISOString().slice(0, 10));
                          setManageAthleteSearch('');
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Users className="w-3.5 h-3.5" />
                        <span>Technique &amp; Attendance</span>
                      </button>
                      {confirmingDeleteClassId === cls.id ? (
                        <div className="flex items-center gap-1.5 bg-red-950/60 border border-red-600/50 rounded-lg px-2 py-1">
                          <span className="text-[10px] font-bold text-red-200">Delete?</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteClass(cls.id);
                              setConfirmingDeleteClassId(null);
                            }}
                            className="px-2 py-0.5 bg-red-600 hover:bg-red-500 text-white text-[10px] font-black uppercase rounded"
                          >
                            Yes
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmingDeleteClassId(null)}
                            className="px-2 py-0.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-bold rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmingDeleteClassId(cls.id)}
                          className="p-2 rounded-lg bg-zinc-900 hover:bg-red-600/20 text-zinc-400 hover:text-red-400"
                          title="Delete class"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: EMAIL MEMBERS BROADCAST */}
      {activeSection === 'messages' && (
        <AdminBroadcastSection
          users={users}
          membershipConfigs={membershipConfigs}
          broadcastEmails={broadcastEmails}
        />
      )}

      {/* TAB 4: VIDEO LIBRARY */}
      {activeSection === 'videos' && (
        <AdminVideoLibraryManager
          programs={videoPrograms}
          categories={videoCategories}
          videoTechniques={videoTechniques}
          videos={videoEntries}
          onCreateProgram={onCreateVideoProgram}
          onUpdateProgram={onUpdateVideoProgram}
          onDeleteProgram={onDeleteVideoProgram}
          onCreateCategory={onCreateVideoCategory}
          onUpdateCategory={onUpdateVideoCategory}
          onDeleteCategory={onDeleteVideoCategory}
          onCreateTechnique={onCreateVideoTechnique}
          onUpdateTechnique={onUpdateVideoTechnique}
          onDeleteTechnique={onDeleteVideoTechnique}
          onCreateVideo={onCreateVideoEntry}
          onUpdateVideo={onUpdateVideoEntry}
          onDeleteVideo={onDeleteVideoEntry}
        />
      )}

      {/* TAB 5: CURRICULUM (Matches Athlete Curriculum view without checkmarks or completion %) */}
      {activeSection === 'curriculum' && (
        <div className="space-y-6 pb-8">
          {currFeedback && (
            <div className="bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-4 py-2.5 text-xs font-bold text-emerald-400 flex items-center justify-between">
              <span>{currFeedback}</span>
              <button
                type="button"
                onClick={() => setCurrFeedback(null)}
                className="text-emerald-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* SCREEN 1: PROGRAMS OVERVIEW */}
          {!activeCurriculumProgram && (
            <div className="space-y-8">
              <div>
                <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide text-white">
                  Curriculum
                </h1>
                <p className="text-xs text-zinc-400 mt-1">
                  Select a program to view its full ordered lesson list, filter by category tabs, and add or edit categories and lessons.
                </p>
              </div>

              {/* Search bar */}
              <div className="relative w-full">
                <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-3.5" />
                <input
                  type="text"
                  placeholder="Search all curriculum lessons..."
                  value={currSearchQuery}
                  onChange={(e) => setCurrSearchQuery(e.target.value)}
                  className="w-full bg-zinc-900/90 border border-zinc-800 rounded-2xl pl-11 pr-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600 transition-colors shadow-sm"
                />
              </div>

              {currSearchQuery.trim() ? (
                (() => {
                  const q = currSearchQuery.trim().toLowerCase();
                  const results = sortedCurriculumPrograms.flatMap((prog) =>
                    [...prog.categories]
                      .sort((a, b) => a.order - b.order)
                      .flatMap((cat) =>
                        [...cat.lessons]
                          .sort((a, b) => a.order - b.order)
                          .filter(
                            (les) =>
                              les.title.toLowerCase().includes(q) ||
                              cat.name.toLowerCase().includes(q) ||
                              prog.name.toLowerCase().includes(q)
                          )
                          .map((les) => ({ prog, cat, les }))
                      )
                  );
                  return (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                        <span>
                          Search results for &ldquo;{currSearchQuery}&rdquo; ({results.length}{' '}
                          {results.length === 1 ? 'lesson' : 'lessons'})
                        </span>
                        <button
                          type="button"
                          onClick={() => setCurrSearchQuery('')}
                          className="text-red-400 hover:underline font-bold"
                        >
                          Clear Search
                        </button>
                      </div>

                      <div className="space-y-2">
                        {results.map((item, idx) => (
                          <div
                            key={item.les.id}
                            onClick={() => {
                              setSelectedCurrProgId(item.prog.id);
                              setSelectedCurrCategoryId(item.cat.id);
                              setCurrSearchQuery('');
                            }}
                            className="bg-zinc-900/90 hover:bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 flex items-center justify-between gap-4 cursor-pointer group transition-all"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div className="w-7 h-7 rounded-full bg-black border border-zinc-700 flex items-center justify-center font-black text-xs text-white shrink-0 font-mono">
                                {idx + 1}
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors truncate">
                                  {item.les.title}
                                </div>
                                <div className="text-[10px] text-zinc-400 font-mono truncate">
                                  {item.prog.name} · {item.cat.name}
                                </div>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-white shrink-0" />
                          </div>
                        ))}
                        {results.length === 0 && (
                          <div className="text-center py-8 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-500 font-mono">
                            No curriculum lessons found matching your search.
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()
              ) : (
                (() => {
                  const fundamentals = sortedCurriculumPrograms.filter(
                    (p) =>
                      p.id === 'curriculum-fundamentals' ||
                      !p.name.toLowerCase().includes('master')
                  );
                  const masterClasses = sortedCurriculumPrograms.filter((p) =>
                    p.name.toLowerCase().includes('master')
                  );
                  const groups: Array<{ groupTitle: string; programs: CurriculumProgram[] }> = [];
                  if (fundamentals.length > 0) {
                    groups.push({ groupTitle: 'Fundamental Combatives', programs: fundamentals });
                  }
                  if (masterClasses.length > 0) {
                    groups.push({ groupTitle: 'Master Class', programs: masterClasses });
                  }

                  return groups.map((group) => (
                    <div key={group.groupTitle} className="space-y-4">
                      <div className="text-xs font-black uppercase tracking-widest text-zinc-400 font-mono">
                        {group.groupTitle}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {group.programs.map((prog) => {
                          const totalLessons = prog.categories.reduce(
                            (acc, c) => acc + c.lessons.length,
                            0
                          );
                          return (
                            <div
                              key={prog.id}
                              onClick={() => {
                                setSelectedCurrProgId(prog.id);
                                setSelectedCurrCategoryId('all');
                              }}
                              className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-2xl p-5 cursor-pointer transition-all duration-200 group relative overflow-hidden shadow-sm hover:shadow-lg"
                            >
                              <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-blue-600 via-blue-500 to-red-600" />
                              <BookOpen className="w-5 h-5 text-blue-500 mb-3" />

                              <div className="flex items-center justify-between gap-2">
                                <h3 className="text-sm font-black uppercase tracking-wide text-white group-hover:text-blue-400 transition-colors">
                                  {prog.name}
                                </h3>
                                <ChevronRight className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                              </div>

                              <div className="text-xs text-zinc-400 font-mono mt-1">
                                {prog.categories.length} categories · {totalLessons} lessons
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ));
                })()
              )}
            </div>
          )}

          {/* SCREEN 2: PROGRAM LESSONS LIST WITH TOP CATEGORY FILTER TABS */}
          {activeCurriculumProgram && (
            <div className="space-y-6">
              <button
                type="button"
                onClick={() => {
                  setSelectedCurrProgId(null);
                  setSelectedCurrCategoryId('all');
                }}
                className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>All programs</span>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-wide text-white">
                    {activeCurriculumProgram.name}
                  </h2>
                  <span className="text-xs font-mono uppercase px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-blue-400 font-bold">
                    {activeCurriculumProgram.beltLevel} Belt
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrCatName('');
                      setCurrCategoryModal({ mode: 'add' });
                    }}
                    className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-black uppercase tracking-wider rounded-xl border border-zinc-700 flex items-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-4 h-4 text-blue-400" />
                    <span>Add Category</span>
                  </button>

                  {activeCurriculumProgram.categories.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const defaultCatId =
                          selectedCurrCategoryId !== 'all'
                            ? selectedCurrCategoryId
                            : [...activeCurriculumProgram.categories].sort(
                                (a, b) => a.order - b.order
                              )[0]?.id || '';
                        setCurrLessonCategoryId(defaultCatId);
                        setCurrLessonTitle('');
                        setCurrLessonDesc('');
                        setCurrLessonDuration('');
                        setCurrLessonModal({ mode: 'add' });
                      }}
                      className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-1.5 transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Add Lesson</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Category Filter Tabs (Matches Athlete View) */}
              {(() => {
                const sortedCats = [...activeCurriculumProgram.categories].sort(
                  (a, b) => a.order - b.order
                );
                const totalLessonsCount = sortedCats.reduce(
                  (acc, c) => acc + c.lessons.length,
                  0
                );
                const displayedLessons =
                  selectedCurrCategoryId === 'all'
                    ? sortedCats
                        .flatMap((cat) =>
                          cat.lessons.map((lesson) => ({ cat, lesson }))
                        )
                        .sort((a, b) => a.lesson.order - b.lesson.order)
                    : activeCurriculumCategory
                    ? [...activeCurriculumCategory.lessons]
                        .sort((a, b) => a.order - b.order)
                        .map((lesson) => ({ cat: activeCurriculumCategory, lesson }))
                    : [];

                return (
                  <>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedCurrCategoryId('all')}
                        className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider border transition-colors ${
                          selectedCurrCategoryId === 'all'
                            ? 'bg-red-600 text-white border-red-600 shadow'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                        }`}
                      >
                        All Lessons ({totalLessonsCount})
                      </button>

                      {sortedCats.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setSelectedCurrCategoryId(cat.id)}
                          className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors ${
                            selectedCurrCategoryId === cat.id
                              ? 'bg-blue-600 text-white border-blue-600 shadow'
                              : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                          }`}
                        >
                          {cat.name} ({cat.lessons.length})
                        </button>
                      ))}
                    </div>

                    {/* Active Category Inline Rename / Delete Bar when a specific category tab is selected */}
                    {activeCurriculumCategory && (
                      <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs font-mono text-zinc-300">
                          Filtering by category:{' '}
                          <strong className="text-white uppercase">
                            {activeCurriculumCategory.name}
                          </strong>{' '}
                          ({activeCurriculumCategory.lessons.length}{' '}
                          {activeCurriculumCategory.lessons.length === 1 ? 'lesson' : 'lessons'})
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setCurrCatName(activeCurriculumCategory.name);
                              setCurrCategoryModal({
                                mode: 'edit',
                                categoryId: activeCurriculumCategory.id,
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold flex items-center gap-1"
                          >
                            <Edit3 className="w-3 h-3" />
                            <span>Rename Category</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setCurrDeleteTarget({
                                kind: 'category',
                                categoryId: activeCurriculumCategory.id,
                                label: activeCurriculumCategory.name,
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-red-600/20 text-zinc-300 hover:text-red-400 text-[11px] font-bold flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete Category</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Ordered Lessons List (No checkmarks, no completion %) */}
                    <div className="space-y-2">
                      {displayedLessons.map((item, idx) => (
                        <div
                          key={item.lesson.id}
                          className="bg-zinc-900/90 hover:bg-zinc-900 border border-zinc-800/80 rounded-xl px-4 py-3 flex items-center justify-between gap-4 transition-all group"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div className="w-7 h-7 rounded-full bg-black border border-zinc-700 flex items-center justify-center font-black text-xs text-white shrink-0 font-mono">
                              {idx + 1}
                            </div>
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors truncate">
                                {item.lesson.title}
                              </div>
                              <div className="text-[10px] text-zinc-400 font-mono truncate">
                                {item.cat.name}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setCurrLessonCategoryId(item.cat.id);
                                setCurrLessonTitle(item.lesson.title);
                                setCurrLessonDesc(item.lesson.description || '');
                                setCurrLessonDuration(item.lesson.videoDuration || '');
                                setCurrLessonModal({
                                  mode: 'edit',
                                  lessonId: item.lesson.id,
                                  originalCategoryId: item.cat.id,
                                });
                              }}
                              title="Edit lesson"
                              className="p-2 rounded-lg bg-zinc-950/70 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 transition-colors"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setCurrDeleteTarget({
                                  kind: 'lesson',
                                  categoryId: item.cat.id,
                                  lessonId: item.lesson.id,
                                  label: item.lesson.title,
                                })
                              }
                              title="Delete lesson"
                              className="p-2 rounded-lg bg-zinc-950/70 hover:bg-red-600/20 text-zinc-400 hover:text-red-400 border border-zinc-800 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}

                      {displayedLessons.length === 0 && (
                        <div className="text-center py-10 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-500 font-mono">
                          No lessons registered here yet. Click &ldquo;+ Add Lesson&rdquo; to create one.
                        </div>
                      )}
                    </div>
                  </>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* TAB 6: NEWS */}
      {activeSection === 'news' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Newspaper className="w-6 h-6 text-red-500 shrink-0" />
              <div>
                <h2 className="text-xl font-black uppercase tracking-wide text-white">
                  News &amp; Announcements Manager
                </h2>
                <p className="text-xs text-zinc-400">
                  Publish updates (with optional images) visible on member profiles, dashboards, and the News feed.
                </p>
              </div>
            </div>

            {announcements.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {!confirmDeleteAllNews ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAllNews(true)}
                    className="px-4 py-2 bg-red-600/15 hover:bg-red-600/25 text-red-400 border border-red-600/40 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove All News ({announcements.length})</span>
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 bg-red-950/40 border border-red-600/50 rounded-xl px-3 py-1.5">
                    <span className="text-xs font-bold text-red-300">
                      Delete all {announcements.length} news posts?
                    </span>
                    <button
                      type="button"
                      disabled={deletingAllNews}
                      onClick={handleConfirmDeleteAllNews}
                      className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg disabled:opacity-50"
                    >
                      {deletingAllNews ? 'Removing...' : 'Confirm Remove All'}
                    </button>
                    <button
                      type="button"
                      disabled={deletingAllNews}
                      onClick={() => setConfirmDeleteAllNews(false)}
                      className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded-lg"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {newsFeedback && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{newsFeedback}</span>
            </div>
          )}

          <form onSubmit={handleCreateNews} className="space-y-3 bg-zinc-950 p-4 rounded-xl border border-zinc-800">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="Headline title..."
                value={newsTitle}
                onChange={(e) => setNewsTitle(e.target.value)}
                className="sm:col-span-2 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white"
              />
              <select
                value={newsPriority}
                onChange={(e) => setNewsPriority(e.target.value as 'normal' | 'urgent')}
                className="bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-bold text-white"
              >
                <option value="normal">Normal Update</option>
                <option value="urgent">Urgent Notice</option>
              </select>
            </div>
            <textarea
              rows={3}
              required
              placeholder="Announcement details..."
              value={newsContent}
              onChange={(e) => setNewsContent(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl p-3 text-sm text-white resize-none"
            />

            {/* Optional Images for News Post */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <label className="px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer transition-colors">
                  <Camera className="w-3.5 h-3.5 text-red-400" />
                  <span>{newsImageBusy ? 'Processing...' : 'Attach Image(s)'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={newsImageBusy || newsImages.length >= 4}
                    onChange={(e) => {
                      handleAddNewsImageFiles(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>

                <div className="flex-1 min-w-[200px] flex items-center gap-2">
                  <input
                    type="url"
                    placeholder="Or paste image URL (https://...)"
                    value={newsImageUrlInput}
                    onChange={(e) => setNewsImageUrlInput(e.target.value)}
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddNewsImageUrl}
                    disabled={!newsImageUrlInput.trim() || newsImages.length >= 4}
                    className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200 disabled:opacity-40"
                  >
                    Add URL
                  </button>
                </div>
              </div>

              {newsImageError && (
                <p className="text-xs text-red-400 font-bold">{newsImageError}</p>
              )}

              {newsImages.length > 0 && (
                <div className="flex flex-wrap gap-2.5 pt-1">
                  {newsImages.map((imgUrl, idx) => (
                    <div
                      key={`${idx}-${imgUrl.slice(0, 24)}`}
                      className="relative w-20 h-20 rounded-xl overflow-hidden border border-zinc-700 bg-zinc-900"
                    >
                      <img src={imgUrl} alt={`News attachment ${idx + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setNewsImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white hover:bg-red-600"
                        title="Remove image"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl"
            >
              Post News Announcement
            </button>
          </form>

          {announcements.length === 0 ? (
            <div className="p-6 rounded-xl bg-zinc-950 border border-zinc-800 text-center text-xs text-zinc-400">
              No active news posts. Athletes currently see: &ldquo;No new updates right now. Check back later for news updates.&rdquo;
            </div>
          ) : (
            <div className="space-y-3">
              {announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 flex items-start justify-between gap-4"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs font-mono">
                      <span className={ann.priority === 'urgent' ? 'text-red-400 font-bold' : 'text-zinc-400'}>
                        [{ann.priority.toUpperCase()}]
                      </span>
                      <span className="text-zinc-500">{ann.date}</span>
                    </div>
                    <div className="text-sm font-black text-white">{ann.title}</div>
                    <p className="text-xs text-zinc-400 whitespace-pre-wrap">{ann.content}</p>
                    {Array.isArray(ann.imageUrls) && ann.imageUrls.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1.5">
                        {ann.imageUrls.map((imgUrl, idx) => (
                          <img
                            key={`${ann.id}-img-${idx}`}
                            src={imgUrl}
                            alt={`${ann.title} ${idx + 1}`}
                            className="w-16 h-16 rounded-lg object-cover border border-zinc-800"
                          />
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteAnnouncement(ann.id)}
                    className="p-2 rounded-lg bg-zinc-900 hover:bg-red-600/20 text-zinc-400 hover:text-red-400 shrink-0"
                    title="Delete news post"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: WAIVERS */}
      {activeSection === 'waivers' && (
        <AdminWaiverManager
          waivers={waivers}
          signatures={signatures}
          portalLogoUrl={portalConfig.menuLogoUrl}
          onAddWaiver={onAddWaiver}
          onUpdateWaiver={onUpdateWaiver}
          onDeleteWaiver={onDeleteWaiver}
        />
      )}

      {/* TAB 8: MEMBERSHIPS & STRIPE PLANS */}
      {activeSection === 'memberships' && (
        <AdminMembershipsSection
          membershipConfigs={membershipConfigs}
          gearItems={gearItems}
          users={users}
          onSaveMembershipConfig={onUpdateMembershipConfig}
          onDeleteMembershipConfig={onDeleteMembershipConfig}
          onUpdateMember={onUpdateMember}
        />
      )}

      {/* TAB 9: ADMIN GEAR SHOP */}
      {activeSection === 'gear' && (
        <AdminGearShop
          gearItems={gearItems}
          membershipConfigs={membershipConfigs}
          onAddGearItem={onAddGearItem}
          onUpdateGearItem={onUpdateGearItem}
          onDeleteGearItem={onDeleteGearItem}
        />
      )}

      {/* TAB 10: SETTINGS (General, Menu & Navigation, Login Screen, Kiosk, Integrations & Access) */}
      {activeSection === 'settings' && (
        <AdminSettingsView
          portalConfig={portalConfig}
          portalIntegrations={portalIntegrations}
          onSavePortalConfig={onSavePortalConfig}
          onSavePortalIntegrations={onSavePortalIntegrations}
          onOpenKiosk={onOpenKiosk}
        />
      )}

      {/* EDIT MEMBER PROFILE MODAL (Full Personal Info, Rank, Join Date & Manual Membership Override) */}
      {editingUser && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 sm:p-7 relative shadow-2xl max-h-[90vh] overflow-y-auto space-y-5">
            <button
              type="button"
              onClick={() => setEditingUser(null)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                Edit Member Profile &amp; Membership
              </h3>
              <p className="text-xs text-zinc-400">
                Edit personal info, BJJ belt &amp; stripes, join date, or manually change membership tier &amp; site access.
              </p>
            </div>

            {editPhotoError && (
              <div className="p-3 rounded-xl bg-red-600/15 border border-red-600/40 text-xs text-red-300 font-bold">
                {editPhotoError}
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-5">
              {/* Photo + Verified Email */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 bg-zinc-950 border border-zinc-800 rounded-xl p-4">
                <div className="flex items-center gap-3.5">
                  <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-700 overflow-hidden shrink-0 flex items-center justify-center text-white font-black">
                    {editPhotoUrl ? (
                      <img src={editPhotoUrl} alt={editingUser.name} className="w-full h-full object-cover" />
                    ) : (
                      (editingUser.name || 'M')[0]?.toUpperCase()
                    )}
                  </div>
                  <label className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-2 border border-zinc-700 transition-colors">
                    <Camera className="w-3.5 h-3.5 text-red-400" />
                    <span>Change Photo</span>
                    <input type="file" accept="image/*" onChange={handleEditPhotoSelect} className="hidden" />
                  </label>
                </div>

                <div className="flex-1 sm:text-right">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Verified Account Email (Read Only)
                  </div>
                  <div className="text-xs font-mono text-zinc-300 mt-0.5 select-all">
                    {editingUser.email}
                  </div>
                  {editingUser.stripeCustomerId && (
                    <div className="text-[10px] font-mono text-emerald-400 mt-1">
                      Stripe ID: {editingUser.stripeCustomerId}
                    </div>
                  )}
                </div>
              </div>

              {/* Personal Info (Image 2 fields) */}
              <div className="space-y-3">
                <div className="text-xs font-black uppercase tracking-wider text-red-500 font-mono">
                  Personal Information
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      First Name
                    </label>
                    <input
                      type="text"
                      value={editFirstName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditFirstName(val);
                        setEditDisplayName(`${val} ${editLastName}`.trim());
                      }}
                      placeholder="First name"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Last Name
                    </label>
                    <input
                      type="text"
                      value={editLastName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setEditLastName(val);
                        setEditDisplayName(`${editFirstName} ${val}`.trim());
                      }}
                      placeholder="Last name"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Display Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editDisplayName}
                      onChange={(e) => setEditDisplayName(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="+1 (806) 555-0199"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Date of Birth
                    </label>
                    <input
                      type="date"
                      value={editDob}
                      onChange={(e) => setEditDob(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2 text-sm text-white font-mono focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>

                {/* Admin-Only Masked 4-Digit Kiosk Code */}
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-zinc-300">
                      <KeyRound className="w-3.5 h-3.5 text-red-500" />
                      <span>Kiosk Code (4-Digit Check-In PIN)</span>
                    </label>
                    <span className="text-[11px] font-mono text-zinc-400">
                      {editingUser.hasKioskCode || editingUser.kioskCodeHash
                        ? 'Code Set (Hidden)'
                        : 'Not Set'}
                    </span>
                  </div>
                  <input
                    type="password"
                    inputMode="numeric"
                    autoComplete="new-password"
                    maxLength={4}
                    value={editKioskCode}
                    onChange={(e) => {
                      setEditKioskCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                      setEditPhotoError(null);
                    }}
                    placeholder={
                      editingUser.hasKioskCode || editingUser.kioskCodeHash
                        ? '•••• (enter 4 new digits to replace)'
                        : 'Enter 4-digit Kiosk Code'
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3.5 py-2 text-sm text-white font-mono tracking-widest placeholder:tracking-normal focus:outline-none focus:border-red-600"
                  />
                  <p className="text-[11px] text-zinc-500">
                    Stored securely as a one-way hash and never displayed after saving. Used only for door kiosk check-in.
                  </p>
                </div>
              </div>

              {/* Mailing Address */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-black uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-red-500" />
                  <span>Mailing Address</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase mb-1">
                      Street #
                    </label>
                    <input
                      type="text"
                      value={editStreetNumber}
                      onChange={(e) => setEditStreetNumber(e.target.value)}
                      placeholder="5852"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase mb-1">
                      Street Name
                    </label>
                    <input
                      type="text"
                      value={editStreetName}
                      onChange={(e) => setEditStreetName(e.target.value)}
                      placeholder="Bridlewood Court"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase mb-1">
                      City
                    </label>
                    <input
                      type="text"
                      value={editCity}
                      onChange={(e) => setEditCity(e.target.value)}
                      placeholder="San Angelo"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase mb-1">
                      State
                    </label>
                    <input
                      type="text"
                      value={editState}
                      onChange={(e) => setEditState(e.target.value)}
                      placeholder="TX"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase mb-1">
                      ZIP Code
                    </label>
                    <input
                      type="text"
                      value={editZipCode}
                      onChange={(e) => setEditZipCode(e.target.value)}
                      placeholder="76904"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>
              </div>

              {/* Emergency Contact */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-black uppercase tracking-wider text-zinc-300">
                  Emergency Contact
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase mb-1">
                      Contact Name
                    </label>
                    <input
                      type="text"
                      value={editEmergencyName}
                      onChange={(e) => setEditEmergencyName(e.target.value)}
                      placeholder="Full name"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase mb-1">
                      Relationship
                    </label>
                    <input
                      type="text"
                      value={editEmergencyRelation}
                      onChange={(e) => setEditEmergencyRelation(e.target.value)}
                      placeholder="Spouse / Parent"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-mono text-zinc-400 uppercase mb-1">
                      Emergency Phone
                    </label>
                    <input
                      type="tel"
                      value={editEmergencyPhone}
                      onChange={(e) => setEditEmergencyPhone(e.target.value)}
                      placeholder="Phone number"
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>
              </div>

              {/* Academy Membership, BJJ Rank, Stripes & Dates */}
              <div className="bg-zinc-950 border border-red-600/30 rounded-xl p-4 space-y-4">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-red-400">
                    Membership Access, Rank &amp; Dates
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    Manually selecting a Membership Type automatically updates the athlete&apos;s unlocked portal menu sections.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                      Membership Type (Manual Access Control)
                    </label>
                    {(() => {
                      const isPrimaryAdmin =
                        (editingUser.email || '').trim().toLowerCase() ===
                        'wtxcombatives@gmail.com';
                      const selectableTypes = membershipTypesList.filter(
                        (t) =>
                          t.trim().toLowerCase() !== 'guardian' &&
                          (isPrimaryAdmin || t.trim().toLowerCase() !== 'administrator')
                      );
                      return (
                        <select
                          value={
                            !isPrimaryAdmin && editMembershipType === 'Administrator'
                              ? editRole === 'guardian'
                                ? 'None'
                                : 'Trial Member'
                              : editMembershipType
                          }
                          disabled={isPrimaryAdmin}
                          onChange={(e) => {
                            const nextType = e.target.value as MembershipType;
                            setEditMembershipType(nextType);
                            if (isPrimaryAdmin) {
                              setEditRole('admin');
                            } else if (nextType === 'Coach') {
                              setEditRole('coach');
                            } else if (nextType.trim().toLowerCase() === 'none') {
                              setEditRole('guardian');
                            } else if (editRole === 'admin') {
                              setEditRole('member');
                            }
                            const { presets } = getTierBillingPresets(nextType, membershipConfigs);
                            if (presets.length > 0) {
                              const first = presets[0];
                              setEditFeeSelection(first.key);
                              setEditMembershipRate(first.amount.toFixed(2));
                              setEditBillingFrequency(first.frequencyLabel);
                              setEditBillingPriceId(first.stripePriceId || '');
                            } else {
                              setEditFeeSelection('__custom__');
                              setEditMembershipRate('0.00');
                              setEditBillingFrequency('None');
                              setEditBillingPriceId('');
                            }
                            setBillingOverrideTouched(true);
                            setClearBillingOverridesOnSave(false);
                          }}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-red-600 disabled:opacity-75"
                        >
                          {editMembershipType &&
                            editMembershipType !== 'Guardian' &&
                            (isPrimaryAdmin || editMembershipType !== 'Administrator') &&
                            !selectableTypes.includes(editMembershipType) && (
                              <option value={editMembershipType}>{editMembershipType}</option>
                            )}
                          {isPrimaryAdmin && !selectableTypes.includes('Administrator') && (
                            <option value="Administrator">Administrator</option>
                          )}
                          {!selectableTypes.includes('None') && (
                            <option value="None">None</option>
                          )}
                          {!selectableTypes.includes('Coach') && (
                            <option value="Coach">Coach</option>
                          )}
                          {selectableTypes.map((typeName) => (
                            <option key={typeName} value={typeName}>
                              {typeName}
                            </option>
                          ))}
                        </select>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                      Portal Role
                    </label>
                    {(() => {
                      const isPrimaryAdmin =
                        (editingUser.email || '').trim().toLowerCase() ===
                        'wtxcombatives@gmail.com';
                      return (
                        <select
                          value={isPrimaryAdmin ? 'admin' : editRole === 'admin' ? 'member' : editRole}
                          disabled={isPrimaryAdmin}
                          onChange={(e) => {
                            const nextRole = e.target.value as UserProfile['role'];
                            if (!isPrimaryAdmin && nextRole === 'admin') {
                              setEditRole('member');
                              return;
                            }
                            setEditRole(nextRole);
                            if (
                              nextRole === 'guardian' &&
                              (editMembershipType === 'Trial Member' ||
                                editMembershipType === 'Administrator' ||
                                !editMembershipType)
                            ) {
                              setEditMembershipType('None');
                            } else if (nextRole === 'coach' && editMembershipType !== 'Coach') {
                              setEditMembershipType('Coach');
                            }
                          }}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-red-600 disabled:opacity-75"
                        >
                          <option value="member">Student / Member</option>
                          <option value="guardian">Guardian</option>
                          <option value="coach">Coach</option>
                          {isPrimaryAdmin && <option value="admin">Administrator</option>}
                        </select>
                      );
                    })()}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                      Account Status
                    </label>
                    <select
                      value={
                        (editingUser.email || '').trim().toLowerCase() ===
                        'wtxcombatives@gmail.com'
                          ? 'active'
                          : editStatus
                      }
                      disabled={
                        (editingUser.email || '').trim().toLowerCase() ===
                        'wtxcombatives@gmail.com'
                      }
                      onChange={(e) => setEditStatus(e.target.value as UserProfile['status'])}
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-red-600 disabled:opacity-75"
                    >
                      <option value="active">Active (Approved)</option>
                      <option value="pending_approval">Pending Approval</option>
                      <option value="suspended">Suspended (Inactive)</option>
                    </select>
                  </div>
                </div>

                {(() => {
                  const { presets, frequencies } = getTierBillingPresets(
                    editMembershipType,
                    membershipConfigs
                  );
                  const activeFeeValue =
                    editFeeSelection !== '__custom__' &&
                    presets.some((p) => p.key === editFeeSelection)
                      ? editFeeSelection
                      : '__custom__';

                  return (
                    <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-200">
                            Membership Fee, Billing Cycle &amp; Auto-Pay
                          </div>
                          <p className="text-[11px] text-zinc-500">
                            Admin override settings apply until the member completes a new Stripe checkout purchase.
                          </p>
                        </div>
                        {(billingOverrideTouched ||
                          editingUser.customMembershipRate !== undefined ||
                          editingUser.customAutoPay !== undefined ||
                          Boolean(editingUser.membershipBillingStartDate)) && (
                          <button
                            type="button"
                            onClick={() => {
                              setBillingOverrideTouched(false);
                              setClearBillingOverridesOnSave(true);
                              setEditBillingStartDate('');
                              setEditAutoPay(false);
                              const { presets: tierPresets } = getTierBillingPresets(
                                editMembershipType,
                                membershipConfigs
                              );
                              if (tierPresets.length > 0) {
                                setEditFeeSelection(tierPresets[0].key);
                                setEditMembershipRate(tierPresets[0].amount.toFixed(2));
                                setEditBillingFrequency(tierPresets[0].frequencyLabel);
                                setEditBillingPriceId(tierPresets[0].stripePriceId || '');
                              } else {
                                setEditFeeSelection('__custom__');
                                setEditMembershipRate('0.00');
                                setEditBillingFrequency('None');
                                setEditBillingPriceId('');
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-[10px] font-bold uppercase tracking-wider text-zinc-300 transition-colors"
                          >
                            Reset to Store Default
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Membership Fee Dropdown */}
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                            Membership Fee
                          </label>
                          <select
                            value={activeFeeValue}
                            onChange={(e) => {
                              const nextKey = e.target.value;
                              if (nextKey === '__custom__') {
                                setEditFeeSelection('__custom__');
                                setEditBillingPriceId('');
                                if (!editMembershipRate.trim()) {
                                  setEditMembershipRate('0.00');
                                }
                              } else {
                                const matched = presets.find((p) => p.key === nextKey);
                                if (matched) {
                                  setEditFeeSelection(matched.key);
                                  setEditMembershipRate(matched.amount.toFixed(2));
                                  setEditBillingFrequency(matched.frequencyLabel);
                                  setEditBillingPriceId(matched.stripePriceId || '');
                                }
                              }
                              setBillingOverrideTouched(true);
                              setClearBillingOverridesOnSave(false);
                            }}
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-red-600"
                          >
                            {presets.map((preset) => (
                              <option key={preset.key} value={preset.key}>
                                ${preset.amount.toFixed(2)} — {preset.frequencyLabel}
                              </option>
                            ))}
                            <option value="__custom__">Custom</option>
                          </select>
                        </div>

                        {/* Billing Frequency Dropdown */}
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                            Billing Frequency
                          </label>
                          <select
                            value={editBillingFrequency}
                            onChange={(e) => {
                              const nextFreq = e.target.value;
                              setEditBillingFrequency(nextFreq);
                              setBillingOverrideTouched(true);
                              setClearBillingOverridesOnSave(false);
                            }}
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2.5 text-xs font-bold text-white focus:outline-none focus:border-red-600"
                          >
                            {editBillingFrequency &&
                              editBillingFrequency !== 'None' &&
                              !frequencies.includes(editBillingFrequency) && (
                                <option value={editBillingFrequency}>
                                  {editBillingFrequency}
                                </option>
                              )}
                            {frequencies.map((freq) => (
                              <option key={freq} value={freq}>
                                {freq}
                              </option>
                            ))}
                            <option value="None">None</option>
                          </select>
                        </div>
                      </div>

                      {/* Custom Manual Fee Input */}
                      {activeFeeValue === '__custom__' && (
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                            Custom Membership Fee ($ USD)
                          </label>
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="relative flex-1 min-w-[160px]">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-400">
                                $
                              </span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={editMembershipRate}
                                onChange={(e) => {
                                  setEditMembershipRate(e.target.value);
                                  setBillingOverrideTouched(true);
                                  setClearBillingOverridesOnSave(false);
                                }}
                                placeholder="0.00"
                                className="w-full bg-zinc-950 border border-zinc-700 rounded-xl pl-7 pr-3 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-red-600"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setEditMembershipRate('0.00');
                                setBillingOverrideTouched(true);
                                setClearBillingOverridesOnSave(false);
                              }}
                              className="px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-mono font-bold text-emerald-400 transition-colors"
                            >
                              Set $0.00 (Free)
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        {/* Billing Cycle Start Date */}
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                            Billing Cycle Start Date
                          </label>
                          <input
                            type="date"
                            value={editBillingStartDate}
                            onChange={(e) => {
                              setEditBillingStartDate(e.target.value);
                              setBillingOverrideTouched(true);
                              setClearBillingOverridesOnSave(false);
                            }}
                            className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-red-600"
                          />
                        </div>

                        {/* Auto-Pay Toggle */}
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                            Auto-Pay
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditAutoPay(false);
                                setBillingOverrideTouched(true);
                                setClearBillingOverridesOnSave(false);
                              }}
                              className={`py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wider border transition-colors ${
                                !editAutoPay
                                  ? 'bg-zinc-800 text-white border-zinc-600'
                                  : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                              }`}
                            >
                              Off
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditAutoPay(true);
                                setBillingOverrideTouched(true);
                                setClearBillingOverridesOnSave(false);
                              }}
                              className={`py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wider border transition-colors ${
                                editAutoPay
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50'
                                  : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white'
                              }`}
                            >
                              On
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {editMembershipType.trim().toLowerCase() !== 'none' ? (
                    <>
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                            BJJ Belt Rank
                          </label>
                          {(() => {
                            const lower = String(editBelt || 'White').toLowerCase();
                            const beltColor =
                              lower === 'grey' || lower === 'gray'
                                ? 'bg-zinc-500 border-zinc-400'
                                : lower === 'yellow'
                                ? 'bg-yellow-400 border-yellow-500'
                                : lower === 'orange'
                                ? 'bg-orange-500 border-orange-600'
                                : lower === 'green'
                                ? 'bg-emerald-600 border-emerald-500'
                                : lower === 'blue'
                                ? 'bg-blue-600 border-blue-500'
                                : lower === 'purple'
                                ? 'bg-purple-600 border-purple-500'
                                : lower === 'brown'
                                ? 'bg-amber-800 border-amber-700'
                                : lower === 'black'
                                ? 'bg-zinc-950 border-zinc-700'
                                : 'bg-zinc-200 border-zinc-300';
                            const sleeve = lower === 'black' ? 'bg-red-600' : 'bg-zinc-900';
                            return (
                              <div className={`h-3 w-12 rounded-xs border flex overflow-hidden ${beltColor}`}>
                                <div className="flex-1" />
                                <div className={`w-3.5 h-full ${sleeve} flex items-center justify-evenly px-0.5`}>
                                  {Array.from({ length: Math.min(editStripes || 0, 4) }).map((_, i) => (
                                    <div key={i} className="w-0.5 h-2 bg-white rounded-xs" />
                                  ))}
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                        {(() => {
                          const showYouthRanks =
                            isYouthAthlete({
                              dateOfBirth: editDob,
                              familyAgeGroup: editingUser?.familyAgeGroup,
                              membershipType: editMembershipType,
                            }) ||
                            (!editDob.trim() &&
                              ['Grey', 'Yellow', 'Orange', 'Green'].includes(editBelt));
                          return (
                            <select
                              value={editBelt}
                              onChange={(e) => setEditBelt(e.target.value as UserProfile['belt'])}
                              className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-red-600"
                            >
                              {showYouthRanks ? (
                                <>
                                  <option value="White">White</option>
                                  <option value="Grey">Grey</option>
                                  <option value="Yellow">Yellow</option>
                                  <option value="Orange">Orange</option>
                                  <option value="Green">Green</option>
                                </>
                              ) : (
                                <>
                                  <option value="White">White</option>
                                  <option value="Blue">Blue</option>
                                  <option value="Purple">Purple</option>
                                  <option value="Brown">Brown</option>
                                  <option value="Black">Black</option>
                                </>
                              )}
                            </select>
                          );
                        })()}
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                          Stripes
                        </label>
                        <select
                          value={editStripes}
                          onChange={(e) => setEditStripes(Number(e.target.value))}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-red-600"
                        >
                          <option value={0}>0 Stripes</option>
                          <option value={1}>1 Stripe</option>
                          <option value={2}>2 Stripes</option>
                          <option value={3}>3 Stripes</option>
                          <option value={4}>4 Stripes</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                          Join Date
                        </label>
                        <input
                          type="date"
                          value={editJoinedDate}
                          onChange={(e) => setEditJoinedDate(e.target.value)}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-red-600"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                          Promotion Date
                        </label>
                        <input
                          type="date"
                          value={editPromoDate}
                          onChange={(e) => setEditPromoDate(e.target.value)}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-red-600"
                        />
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="col-span-2 sm:col-span-3 flex items-center bg-zinc-900/70 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-zinc-400">
                        Belt rank is omitted while membership is set to <strong className="text-zinc-200 ml-1">None</strong>.
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-300 mb-1">
                          Join Date
                        </label>
                        <input
                          type="date"
                          value={editJoinedDate}
                          onChange={(e) => setEditJoinedDate(e.target.value)}
                          className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-red-600"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Guardianship & Linked Athletes */}
              {(() => {
                const liveEditingUser =
                  users.find((u) => u.id === editingUser.id) || editingUser;
                const linkedAthletes = users.filter(
                  (u) =>
                    u.id !== editingUser.id &&
                    (u.guardianIds?.includes(editingUser.id) ||
                      liveEditingUser.managedAthleteIds?.includes(u.id))
                );
                const assignedGuardians = users.filter(
                  (g) =>
                    g.id !== editingUser.id &&
                    (liveEditingUser.guardianIds?.includes(g.id) ||
                      g.managedAthleteIds?.includes(editingUser.id))
                );
                const showSection =
                  editRole === 'guardian' ||
                  linkedAthletes.length > 0 ||
                  assignedGuardians.length > 0;

                if (!showSection) return null;

                const searchClean = guardianSearchQuery.trim().toLowerCase();
                const candidateAthletes = users
                  .filter((u) => {
                    if (u.id === editingUser.id) return false;
                    if (linkedAthletes.some((a) => a.id === u.id)) return false;
                    if (!searchClean) return false;
                    return (
                      u.name.toLowerCase().includes(searchClean) ||
                      u.email.toLowerCase().includes(searchClean)
                    );
                  })
                  .slice(0, 8);

                const assignableTiers = membershipConfigs
                  .map((c) => c.type)
                  .filter(
                    (t) =>
                      t.trim().toLowerCase() !== 'administrator' &&
                      t.trim().toLowerCase() !== 'none' &&
                      t.trim().toLowerCase() !== 'coach'
                  );

                return (
                  <div className="bg-zinc-950 border border-emerald-500/30 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-black uppercase tracking-wider text-emerald-400">
                          Guardianship &amp; Linked Athletes
                        </div>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Guardians get full access to edit linked athlete profiles, make Stripe purchases for them, and register them for classes.
                        </p>
                      </div>
                      {editRole === 'guardian' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRosterError(null);
                            setShowCreateUnderGuardian((prev) => !prev);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>
                            {showCreateUnderGuardian
                              ? 'Hide Student Form'
                              : '+ Add a Student to Guardian Profile'}
                          </span>
                        </button>
                      )}
                    </div>

                    {rosterError && (
                      <div className="p-2.5 rounded-lg bg-red-600/15 border border-red-600/40 text-xs font-bold text-red-300 flex items-center gap-2">
                        <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                        <span>{rosterError}</span>
                      </div>
                    )}
                    {syncMessage && (
                      <div className="p-2.5 rounded-lg bg-emerald-600/15 border border-emerald-600/40 text-xs font-bold text-emerald-300 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{syncMessage}</span>
                      </div>
                    )}

                    {assignedGuardians.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-mono uppercase text-zinc-400">
                          Guardians With Access To This Profile
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {assignedGuardians.map((g) => (
                            <div
                              key={g.id}
                              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-200"
                            >
                              <span className="font-bold">{g.name}</span>
                              <span className="text-zinc-500 font-mono text-[10px]">
                                {g.email}
                              </span>
                              <button
                                type="button"
                                disabled={guardianBusyId === g.id}
                                onClick={async () => {
                                  setGuardianBusyId(g.id);
                                  setRosterError(null);
                                  try {
                                    await removeGuardianFromAthleteInDb(g.id, editingUser.id);
                                    await onRecountFamily?.([editingUser.id, g.id]);
                                    setSyncMessage(
                                      `Removed ${g.name} as guardian for ${editingUser.name}.`
                                    );
                                  } catch (err: any) {
                                    setRosterError(
                                      err?.message || 'Failed to unlink guardian.'
                                    );
                                  } finally {
                                    setGuardianBusyId(null);
                                  }
                                }}
                                className="text-red-400 hover:text-red-300 font-bold text-[10px] uppercase ml-1 disabled:opacity-50"
                              >
                                Unlink
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Currently Linked Athletes */}
                    <div className="space-y-2">
                      <div className="text-[10px] font-mono uppercase text-zinc-400">
                        Athletes Under Guardianship ({linkedAthletes.length})
                      </div>
                      {linkedAthletes.length === 0 ? (
                        <div className="text-xs text-zinc-500 font-mono bg-zinc-900/60 border border-zinc-800 rounded-lg px-3 py-2.5">
                          No athletes assigned yet. Search for an athlete below or create a new athlete under this guardian.
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {linkedAthletes.map((ath) => (
                            <div
                              key={ath.id}
                              className="flex items-center justify-between gap-3 bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2.5"
                            >
                              <div>
                                <div className="text-xs font-black text-white flex items-center gap-2">
                                  <span>{ath.name}</span>
                                  <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                                    {ath.belt || 'White'} Belt · {ath.stripes || 0} Stripes
                                  </span>
                                </div>
                                <div className="text-[11px] font-mono text-zinc-400 mt-0.5">
                                  {ath.membershipType} · {ath.email}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={guardianBusyId === ath.id}
                                onClick={async () => {
                                  setGuardianBusyId(ath.id);
                                  setRosterError(null);
                                  try {
                                    await removeGuardianFromAthleteInDb(
                                      editingUser.id,
                                      ath.id
                                    );
                                    await onRecountFamily?.([editingUser.id, ath.id]);
                                    setSyncMessage(
                                      `Unlinked ${ath.name} from guardian ${editingUser.name}.`
                                    );
                                  } catch (err: any) {
                                    setRosterError(
                                      err?.message || 'Failed to unlink athlete.'
                                    );
                                  } finally {
                                    setGuardianBusyId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-red-600/15 hover:bg-red-600/30 border border-red-500/30 text-red-400 text-[10px] font-black uppercase tracking-wider disabled:opacity-50"
                              >
                                {guardianBusyId === ath.id ? 'Removing...' : 'Unlink'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Search Bar to Assign Existing Athlete */}
                    {editRole === 'guardian' && (
                      <div className="space-y-2 pt-1">
                        <label className="block text-[10px] font-mono uppercase text-zinc-400">
                          Search Athlete To Assign Guardianship
                        </label>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5" />
                          <input
                            type="text"
                            value={guardianSearchQuery}
                            onChange={(e) => setGuardianSearchQuery(e.target.value)}
                            placeholder="Type athlete name or email (e.g. Jaxon Dicky)..."
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-8 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                          />
                        </div>
                        {searchClean.length > 0 && (
                          <div className="border border-zinc-800 rounded-xl bg-zinc-900/90 divide-y divide-zinc-800 max-h-48 overflow-y-auto">
                            {candidateAthletes.length === 0 ? (
                              <div className="px-3 py-2.5 text-xs text-zinc-500 font-mono">
                                No matching unassigned athletes found for &ldquo;{guardianSearchQuery}&rdquo;.
                              </div>
                            ) : (
                              candidateAthletes.map((cand) => (
                                <div
                                  key={cand.id}
                                  className="flex items-center justify-between gap-2 px-3 py-2"
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-white truncate">
                                      {cand.name}
                                    </div>
                                    <div className="text-[10px] font-mono text-zinc-400 truncate">
                                      {isNoBeltRankUser(cand) ? 'No Belt Rank' : `${cand.belt || 'White'} Belt`} ·{' '}
                                      {cand.membershipType} · {cand.email}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={guardianBusyId === cand.id}
                                    onClick={async () => {
                                      setGuardianBusyId(cand.id);
                                      setRosterError(null);
                                      try {
                                        await assignGuardianToAthleteInDb(
                                          editingUser.id,
                                          cand.id
                                        );
                                        await onRecountFamily?.([editingUser.id, cand.id]);
                                        setGuardianSearchQuery('');
                                        setSyncMessage(
                                          `Assigned ${editingUser.name} as guardian over ${cand.name}.`
                                        );
                                      } catch (err: any) {
                                        setRosterError(
                                          err?.message || 'Failed to assign athlete.'
                                        );
                                      } finally {
                                        setGuardianBusyId(null);
                                      }
                                    }}
                                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider shrink-0 disabled:opacity-50"
                                  >
                                    {guardianBusyId === cand.id ? 'Linking...' : 'Assign Athlete'}
                                  </button>
                                </div>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Inline Form: Add a Student to Guardian Profile */}
                    {editRole === 'guardian' && showCreateUnderGuardian && (
                      <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                        <div className="text-[11px] font-black uppercase tracking-wider text-white">
                          Add a Student to {editingUser.name}&apos;s Guardian Profile
                        </div>

                        <div className="bg-zinc-950 border border-zinc-800 rounded-lg p-2.5 text-[11px] space-y-1">
                          <div className="text-[10px] font-mono uppercase text-emerald-400 font-bold">
                            Auto-Applied From Guardian Profile
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-zinc-300 font-mono text-[10px]">
                            <div className="truncate">Email: {editingUser.email || '—'}</div>
                            <div className="truncate">Phone: {editingUser.phone || '—'}</div>
                            <div className="sm:col-span-2 truncate">
                              Address:{' '}
                              {[
                                [editingUser.streetNumber, editingUser.streetName]
                                  .filter(Boolean)
                                  .join(' '),
                                editingUser.city,
                                editingUser.state,
                                editingUser.zipCode,
                              ]
                                .filter(Boolean)
                                .join(', ') || 'Inherited from guardian'}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                              First Name *
                            </label>
                            <input
                              type="text"
                              value={newAthleteFirst}
                              onChange={(e) => setNewAthleteFirst(e.target.value)}
                              placeholder="First name"
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                              Last Name *
                            </label>
                            <input
                              type="text"
                              value={newAthleteLast}
                              onChange={(e) => setNewAthleteLast(e.target.value)}
                              placeholder="Last name"
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                              Date of Birth
                            </label>
                            <input
                              type="date"
                              value={newAthleteDob}
                              onChange={(e) => setNewAthleteDob(e.target.value)}
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                              4-Digit Kiosk Check-In Code
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              value={newAthleteKioskPin}
                              onChange={(e) =>
                                setNewAthleteKioskPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                              }
                              placeholder="e.g. 1234"
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs font-mono tracking-widest text-white focus:outline-none focus:border-emerald-500"
                            />
                            <p className="text-[10px] text-zinc-500 mt-0.5">
                              Used with student first name for door kiosk check-in.
                            </p>
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                              Membership Tier
                            </label>
                            <select
                              value={newAthleteMembership}
                              onChange={(e) =>
                                setNewAthleteMembership(e.target.value as MembershipType)
                              }
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white font-bold focus:outline-none focus:border-emerald-500"
                            >
                              {!assignableTiers.includes('Trial Member') && (
                                <option value="Trial Member">Trial Member</option>
                              )}
                              {assignableTiers.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setNewAthleteKioskPin('');
                              setShowCreateUnderGuardian(false);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[11px] font-bold uppercase"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={
                              guardianBusyId === 'create-new' ||
                              !newAthleteFirst.trim() ||
                              !newAthleteLast.trim()
                            }
                            onClick={async () => {
                              const trimmedPin = newAthleteKioskPin.trim();
                              if (trimmedPin.length > 0 && !/^\d{4}$/.test(trimmedPin)) {
                                setRosterError(
                                  'Student 4-Digit Kiosk Check-In Code must be exactly 4 numeric digits (0–9), or leave blank.'
                                );
                                return;
                              }
                              setGuardianBusyId('create-new');
                              setRosterError(null);
                              try {
                                const created = await createAthleteUnderGuardianInDb({
                                  guardian: liveEditingUser,
                                  firstName: newAthleteFirst,
                                  lastName: newAthleteLast,
                                  dateOfBirth: newAthleteDob,
                                  membershipType: newAthleteMembership,
                                  membershipConfigs,
                                  kioskCode: trimmedPin || undefined,
                                });
                                await onRecountFamily?.([editingUser.id, created.id]);
                                setNewAthleteFirst('');
                                setNewAthleteLast('');
                                setNewAthleteDob('');
                                setNewAthleteKioskPin('');
                                setShowCreateUnderGuardian(false);
                                setSyncMessage(
                                  `Created student ${created.name} under guardian ${editingUser.name}.`
                                );
                              } catch (err: any) {
                                setRosterError(
                                  err?.message || 'Failed to create student under guardian.'
                                );
                              } finally {
                                setGuardianBusyId(null);
                              }
                            }}
                            className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-[11px] font-black uppercase tracking-wider"
                          >
                            {guardianBusyId === 'create-new'
                              ? 'Creating...'
                              : 'Create & Link Student'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800">
                <div>
                  {(editingUser.email || '').trim().toLowerCase() !== 'wtxcombatives@gmail.com' && (
                    <button
                      type="button"
                      disabled={busyUserId === editingUser.id}
                      onClick={() => {
                        setRosterError(null);
                        setConfirmDeleteId(editingUser.id);
                      }}
                      className="px-4 py-2.5 bg-red-950/50 hover:bg-red-600/25 border border-red-500/40 text-red-300 text-xs font-black uppercase tracking-wider rounded-xl transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Member</span>
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setEditingUser(null)}
                    className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busyUserId === editingUser.id}
                    className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 disabled:opacity-50"
                  >
                    {busyUserId === editingUser.id ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE MEMBER MODAL */}
      {confirmDeleteId && (() => {
        const targetMember = users.find((u) => u.id === confirmDeleteId);
        if (!targetMember) return null;
        const isDeleting = busyUserId === targetMember.id;
        return (
          <div className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-zinc-900 border border-red-600/50 rounded-2xl max-w-md w-full p-6 relative shadow-2xl space-y-4">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setConfirmDeleteId(null)}
                className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white disabled:opacity-50"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-500/40 flex items-center justify-center text-red-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black uppercase tracking-wide text-white">
                    Delete Member Profile?
                  </h3>
                  <p className="text-xs text-zinc-400 font-mono">
                    {targetMember.name} ({targetMember.email || targetMember.id})
                  </p>
                </div>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                This will permanently remove <strong>{targetMember.name}</strong> from the roster and delete their profile, private info, class reservations, belt progress, training logs, and guardian links from the database. This action cannot be undone.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white uppercase disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleConfirmDeleteMember(targetMember)}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white uppercase shadow-lg shadow-red-600/30 disabled:opacity-50 inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isDeleting ? 'Deleting...' : 'Delete Permanently'}</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ADD MEMBER INFO MODAL */}
      {isAddMemberOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 relative shadow-2xl space-y-4">
            <button
              onClick={() => setIsAddMemberOpen(false)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-black uppercase tracking-wide text-white">
              Member Sign-Up via Google Auth
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Have new students sign in directly at this portal using the &ldquo;Continue with Google&rdquo; button. Their profile is created automatically as a Trial Member awaiting your approval right here in the Athletes roster.
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setIsAddMemberOpen(false)}
                className="py-2.5 px-5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl"
              >
                Got It
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COACH NOTES MODAL */}
      {notesUser && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-6 relative shadow-2xl space-y-4">
            <button
              onClick={() => setNotesUser(null)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div>
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                Coach Notes for {notesUser.name}
              </h3>
              <p className="text-xs text-zinc-400">
                Newest notes on top. Keeps the last 5 notes. Saved to athlete profile.
              </p>
            </div>

            <div className="space-y-3">
              <textarea
                rows={3}
                placeholder="Type new coach note / feedback..."
                value={newNoteText}
                onChange={(e) => setNewNoteText(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white resize-none focus:outline-none focus:border-red-600"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!newNoteText.trim()) return;
                  const existingNotes = notesUser.coachNotes || [];
                  const newNote = {
                    id: `note-${Date.now()}`,
                    date: new Date().toISOString().replace('T', ' ').substring(0, 16),
                    author: 'Academy Coach',
                    text: newNoteText.trim(),
                  };
                  const updatedNotes = [newNote, ...existingNotes].slice(0, 5);
                  setBusyUserId(notesUser.id);
                  const res = await onUpdateMember(notesUser.id, {
                    coachNotes: updatedNotes as any,
                  } as any);
                  setBusyUserId(null);
                  if (res.ok) {
                    setNotesUser({ ...notesUser, coachNotes: updatedNotes });
                    setNewNoteText('');
                  } else {
                    setRosterError(res.error || 'Failed to save coach note');
                  }
                }}
                className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl"
              >
                Save Coach Note
              </button>
            </div>

            <div className="space-y-2 pt-2 max-h-60 overflow-y-auto">
              {(notesUser.coachNotes || []).map((note) => (
                <div key={note.id} className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs space-y-1">
                  <div className="flex items-center justify-between text-zinc-500 font-mono">
                    <span className="text-emerald-400 font-bold">{note.author}</span>
                    <span>{note.date}</span>
                  </div>
                  <p className="text-zinc-200 font-mono">{note.text}</p>
                </div>
              ))}
              {(!notesUser.coachNotes || notesUser.coachNotes.length === 0) && (
                <div className="text-xs text-zinc-500 text-center py-4 font-mono">No coach notes recorded yet.</div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CURRICULUM CHECKLIST MODAL (From Athletes Roster) */}
      {curriculumUser &&
        (() => {
          const liveCurriculumUser =
            users.find((u) => u.id === curriculumUser.id) || curriculumUser;
          return (
            <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-4xl w-full p-6 relative shadow-2xl max-h-[90vh] overflow-y-auto">
                <CurriculumView
                  currentUser={liveCurriculumUser}
                  targetUser={liveCurriculumUser}
                  curriculumPrograms={curriculumPrograms}
                  videoEntries={videoEntries}
                  isModal={true}
                  onCloseModal={() => setCurriculumUser(null)}
                  onUpdateMemberProgress={async (userId, progress) => {
                    setBusyUserId(userId);
                    const res = await onUpdateMember(userId, {
                      techniqueProgress: progress,
                    });
                    setBusyUserId(null);
                    if (res.ok) {
                      setCurriculumUser((prev) =>
                        prev ? { ...prev, techniqueProgress: progress } : null
                      );
                    }
                  }}
                />
              </div>
            </div>
          );
        })()}

      {/* CLASS TECHNIQUE & ATTENDANCE MODAL */}
      {managingClassId &&
        (() => {
          const cls = classes.find((c) => c.id === managingClassId);
          if (!cls) return null;
          const attendedIds = new Set(cls.attendanceByDate?.[manageDateKey] || []);
          const bookedIds = new Set(cls.bookedUserIds || []);
          const filteredAthletes = users
            .filter((u) => u.status !== 'suspended' || bookedIds.has(u.id))
            .filter((u) => {
              if (!manageAthleteSearch.trim()) return true;
              const q = manageAthleteSearch.toLowerCase();
              return (
                u.name.toLowerCase().includes(q) ||
                u.email.toLowerCase().includes(q) ||
                u.belt.toLowerCase().includes(q)
              );
            })
            .sort((a, b) => {
              const aBooked = bookedIds.has(a.id) ? 0 : 1;
              const bBooked = bookedIds.has(b.id) ? 0 : 1;
              if (aBooked !== bBooked) return aBooked - bBooked;
              return a.name.localeCompare(b.name);
            });

          return (
            <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 relative shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => setManagingClassId(null)}
                  className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>

                <div>
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-red-600/15 text-red-400 border border-red-600/30">
                    {cls.type} · {cls.day} · {cls.time}
                  </span>
                  <h3 className="text-xl font-black uppercase tracking-wide text-white mt-1.5">
                    {cls.title}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Assign the technique taught and mark which athletes attended on this date.
                  </p>
                </div>

                {/* Date & Technique Taught Selector */}
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                      Session Date
                    </label>
                    <input
                      type="date"
                      value={manageDateKey}
                      onChange={(e) => setManageDateKey(e.target.value)}
                      className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white font-mono"
                    />
                  </div>

                  <CurriculumLessonDropdown
                    programId={cls.curriculumProgramId || ''}
                    techniqueId={cls.techniqueId || ''}
                    techniqueTitle={cls.techniqueTitle || ''}
                    curriculumPrograms={curriculumPrograms}
                    label="Curriculum Technique Being Taught (Lesson 1)"
                    slotNumber={1}
                    onSelectProgram={async (progId) => {
                      if (!onUpdateClass) return;
                      await onUpdateClass(cls.id, {
                        curriculumProgramId: progId,
                        techniqueId: '',
                        techniqueTitle: '',
                      });
                    }}
                    onSelectTechnique={async (techId, techTitle) => {
                      if (!onUpdateClass) return;
                      await onUpdateClass(cls.id, {
                        techniqueId: techId,
                        techniqueTitle: techTitle,
                      });
                    }}
                  />

                  {(Boolean(cls.techniqueId2 || cls.curriculumProgramId2) || showManageSecondLesson) ? (
                    <CurriculumLessonDropdown
                      programId={cls.curriculumProgramId2 || cls.curriculumProgramId || ''}
                      techniqueId={cls.techniqueId2 || ''}
                      techniqueTitle={cls.techniqueTitle2 || ''}
                      curriculumPrograms={curriculumPrograms}
                      label="Curriculum Technique Being Taught (Second Lesson)"
                      slotNumber={2}
                      onRemoveSlot={async () => {
                        if (!onUpdateClass) return;
                        await onUpdateClass(cls.id, {
                          curriculumProgramId2: '',
                          techniqueId2: '',
                          techniqueTitle2: '',
                        });
                        setShowManageSecondLesson(false);
                      }}
                      onSelectProgram={async (progId) => {
                        if (!onUpdateClass) return;
                        await onUpdateClass(cls.id, {
                          curriculumProgramId2: progId,
                          techniqueId2: '',
                          techniqueTitle2: '',
                        });
                      }}
                      onSelectTechnique={async (techId, techTitle) => {
                        if (!onUpdateClass) return;
                        await onUpdateClass(cls.id, {
                          techniqueId2: techId,
                          techniqueTitle2: techTitle,
                        });
                      }}
                    />
                  ) : (
                    <div className="flex justify-start">
                      <button
                        type="button"
                        onClick={() => setShowManageSecondLesson(true)}
                        className="px-3 py-1.5 rounded-lg border border-dashed border-blue-500/50 hover:border-blue-400 bg-blue-950/20 hover:bg-blue-900/30 text-blue-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                      >
                        <Plus className="w-4 h-4 text-blue-400" />
                        <span>+ Add Second Lesson</span>
                      </button>
                    </div>
                  )}
                </div>

                {(cls.techniqueTitle || cls.techniqueTitle2) ? (
                  <div className="p-3 rounded-xl bg-blue-600/10 border border-blue-500/30 text-xs text-blue-200">
                    Marking an athlete <strong>Attended</strong> checks off{' '}
                    <strong>
                      {[cls.techniqueTitle, cls.techniqueTitle2].filter(Boolean).join(' & ')}
                    </strong>{' '}
                    (+1 mark each) on that athlete&apos;s personal curriculum.
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300">
                    Select Curriculum Program and Technique(s) above if you want attendance check-ins
                    to automatically check off lessons on each attended athlete&apos;s curriculum.
                  </div>
                )}

                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search athlete roster to mark attended..."
                    value={manageAthleteSearch}
                    onChange={(e) => setManageAthleteSearch(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                  />
                </div>

                {attendanceFeedback && (
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-bold text-emerald-300">
                    {attendanceFeedback}
                  </div>
                )}

                <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                  {filteredAthletes.map((athlete) => {
                    const isAttended = attendedIds.has(athlete.id);
                    const isBooked = bookedIds.has(athlete.id);
                    const marks = cls.techniqueId
                      ? athlete.techniqueProgress?.[cls.techniqueId] || 0
                      : 0;
                    const marks2 = cls.techniqueId2
                      ? athlete.techniqueProgress?.[cls.techniqueId2] || 0
                      : 0;
                    const busy = attendanceBusyId === athlete.id;
                    return (
                      <div
                        key={athlete.id}
                        className={`p-3 rounded-xl border flex items-center justify-between gap-3 ${
                          isAttended
                            ? 'bg-emerald-500/10 border-emerald-500/40'
                            : 'bg-zinc-950 border-zinc-800'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={athlete.avatarUrl}
                            alt={athlete.name}
                            className="w-8 h-8 rounded-full object-cover border border-zinc-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-white truncate">
                                {athlete.name}
                              </span>
                              {isBooked && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                                  Reserved
                                </span>
                              )}
                            </div>
                            <div className="text-[10px] text-zinc-400 font-mono truncate">
                              {athlete.belt} Belt
                              {cls.techniqueId ? ` · L1: ${marks}/3` : ''}
                              {cls.techniqueId2 ? ` · L2: ${marks2}/3` : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {isBooked && onRemoveClassReservation && (
                            <button
                              type="button"
                              disabled={busy || manageReservationBusyId === athlete.id}
                              onClick={async () => {
                                setManageReservationBusyId(athlete.id);
                                try {
                                  await onRemoveClassReservation(cls, athlete.id);
                                  setAttendanceFeedback(
                                    `Removed ${athlete.name}'s reservation from ${cls.title}.`
                                  );
                                } finally {
                                  setManageReservationBusyId(null);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-zinc-900 hover:bg-red-600/20 text-red-400 hover:text-red-300 border border-red-500/35 transition-colors flex items-center gap-1 disabled:opacity-50"
                              title="Remove reservation"
                            >
                              <X className="w-3.5 h-3.5" />
                              <span>
                                {manageReservationBusyId === athlete.id ? 'Removing...' : 'Remove'}
                              </span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={
                              busy ||
                              manageReservationBusyId === athlete.id ||
                              !onMarkClassAttendance
                            }
                            onClick={async () => {
                              if (!onMarkClassAttendance) return;
                              setAttendanceBusyId(athlete.id);
                              try {
                                await onMarkClassAttendance({
                                  classSession: cls,
                                  dateKey: manageDateKey,
                                  athleteId: athlete.id,
                                  attended: !isAttended,
                                  techniqueId: cls.techniqueId,
                                });
                                const titles = [cls.techniqueTitle, cls.techniqueTitle2].filter(Boolean);
                                setAttendanceFeedback(
                                  !isAttended
                                    ? `Marked ${athlete.name} attended for ${manageDateKey}${
                                        titles.length > 0
                                          ? ` — checked off ${titles.map((t) => `"${t}"`).join(' & ')} on their curriculum.`
                                          : '.'
                                      }`
                                    : `Removed ${athlete.name}'s attendance for ${manageDateKey}.`
                                );
                              } finally {
                                setAttendanceBusyId(null);
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-1.5 shrink-0 ${
                              isAttended
                                ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                                : 'bg-zinc-800 hover:bg-red-600 text-zinc-200 hover:text-white border border-zinc-700'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>{busy ? 'Saving...' : isAttended ? 'Attended' : 'Mark Attended'}</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          );
        })()}

      {/* CURRICULUM CATEGORY POPUP MODAL */}
      {currCategoryModal && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 relative shadow-2xl space-y-4">
            <button
              type="button"
              onClick={() => setCurrCategoryModal(null)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-black uppercase tracking-wide text-white">
              {currCategoryModal.mode === 'add' ? 'Add Curriculum Category' : 'Rename Category'}
            </h3>
            <form onSubmit={handleSaveCurrCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                  Category Name
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Principles"
                  value={currCatName}
                  onChange={(e) => setCurrCatName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCurrCategoryModal(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-xs font-bold text-white uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={currBusy}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white uppercase disabled:opacity-50"
                >
                  {currBusy ? 'Saving...' : 'Save Category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CURRICULUM LESSON POPUP MODAL */}
      {currLessonModal && activeCurriculumProgram && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 relative shadow-2xl space-y-4">
            <button
              type="button"
              onClick={() => setCurrLessonModal(null)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div>
              <div className="text-[11px] font-mono uppercase text-red-400">
                {activeCurriculumProgram.name}
              </div>
              <h3 className="text-lg font-black uppercase tracking-wide text-white mt-0.5">
                {currLessonModal.mode === 'add' ? 'Add Curriculum Lesson' : 'Edit Curriculum Lesson'}
              </h3>
            </div>
            <form onSubmit={handleSaveCurrLesson} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                  Category
                </label>
                <select
                  required
                  value={currLessonCategoryId}
                  onChange={(e) => setCurrLessonCategoryId(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                >
                  {[...activeCurriculumProgram.categories]
                    .sort((a, b) => a.order - b.order)
                    .map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                  Lesson Name
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Lesson 1: Connection"
                  value={currLessonTitle}
                  onChange={(e) => setCurrLessonTitle(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                  Coaching Overview (Optional)
                </label>
                <textarea
                  rows={3}
                  placeholder="Key mechanics and goals for this lesson..."
                  value={currLessonDesc}
                  onChange={(e) => setCurrLessonDesc(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-red-600 resize-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                  Duration Label (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 5:00"
                  value={currLessonDuration}
                  onChange={(e) => setCurrLessonDuration(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCurrLessonModal(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 text-xs font-bold text-white uppercase"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={currBusy}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white uppercase disabled:opacity-50"
                >
                  {currBusy ? 'Saving...' : 'Save Lesson'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CURRICULUM DELETE CONFIRM MODAL */}
      {currDeleteTarget && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-red-600/40 rounded-2xl max-w-md w-full p-6 relative shadow-2xl space-y-4">
            <h3 className="text-lg font-black uppercase tracking-wide text-white">
              Delete {currDeleteTarget.kind === 'category' ? 'Category' : 'Lesson'}?
            </h3>
            <p className="text-xs text-zinc-300">
              Remove <strong>{currDeleteTarget.label}</strong> from {activeCurriculumProgram?.name}?
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCurrDeleteTarget(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 text-xs font-bold text-white uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={currBusy}
                onClick={handleConfirmCurrDelete}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white uppercase disabled:opacity-50"
              >
                {currBusy ? 'Removing...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ATTENDANCE HISTORY MODAL */}
      {attendanceUser && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 relative shadow-2xl space-y-4">
            <button
              onClick={() => setAttendanceUser(null)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div>
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                Attendance Records — {attendanceUser.name}
              </h3>
              <p className="text-xs text-zinc-400">
                Filter by month to view attended classes and curriculum check-ins.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">
                Filter by Month
              </label>
              <input
                type="month"
                value={attendanceMonth}
                onChange={(e) => setAttendanceMonth(e.target.value)}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-red-600"
              />
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pt-2">
              {(() => {
                const classCheckIns: Array<{
                  id: string;
                  title: string;
                  techniqueTitle?: string;
                  dateKey: string;
                }> = [];
                classes.forEach((cls) => {
                  const map = cls.attendanceByDate || {};
                  Object.entries(map).forEach(([dateKey, ids]) => {
                    if (
                      dateKey.startsWith(attendanceMonth) &&
                      Array.isArray(ids) &&
                      ids.includes(attendanceUser.id)
                    ) {
                      classCheckIns.push({
                        id: `${cls.id}-${dateKey}`,
                        title: cls.title,
                        techniqueTitle: cls.techniqueTitle,
                        dateKey,
                      });
                    }
                  });
                });
                classCheckIns.sort((a, b) => b.dateKey.localeCompare(a.dateKey));

                return (
                  <>
                    {classCheckIns.map((rec) => (
                      <div
                        key={rec.id}
                        className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2 text-xs font-mono"
                      >
                        <div className="min-w-0">
                          <div className="text-white font-bold truncate">{rec.title}</div>
                          {rec.techniqueTitle && (
                            <div className="text-[10px] text-blue-400 truncate">
                              {rec.techniqueTitle}
                            </div>
                          )}
                        </div>
                        <span className="text-emerald-400 shrink-0">{rec.dateKey}</span>
                      </div>
                    ))}
                    {classCheckIns.length === 0 && (
                      <div className="text-xs text-zinc-500 text-center py-6 font-mono">
                        No attended classes recorded for {attendanceMonth}.
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
