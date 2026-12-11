export type UserRole = 'member' | 'coach' | 'admin' | 'guardian';

export type BjjBeltRank =
  | 'White'
  | 'Grey'
  | 'Yellow'
  | 'Orange'
  | 'Green'
  | 'Blue'
  | 'Purple'
  | 'Brown'
  | 'Black';

export type MembershipType =
  | 'Administrator'
  | 'None'
  | 'Adult (enforcer) Month-to-Month'
  | 'Adult - Punch Card'
  | 'Adult Punch Card'
  | 'Adult (guardian) - 1 yr Commitment'
  | 'Coach'
  | 'College student'
  | 'OG College Student'
  | 'Day Pass'
  | 'Day Pass Visitor'
  | 'Responder / Military service member'
  | 'Trial Member'
  | 'Youth - Punch card'
  | 'Youth Punch Card'
  | 'Youth (enforcer) Month-to-Month'
  | 'Youth (guardian) - 1 yr Commitment'
  | (string & {});

export type AccountStatus = 'active' | 'pending_approval' | 'suspended';

export interface MemberPermissions {
  videoLibrary: boolean;
  aiCoach: boolean;
  scheduleBooking: boolean;
  trainingJournal: boolean;
  digitalWaivers: boolean;
}

export type PortalMenuId =
  | 'dashboard'
  | 'schedule'
  | 'techniques'
  | 'news'
  | 'belts'
  | 'waivers'
  | 'family'
  | 'messages'
  | 'gear'
  | 'profile'
  | 'membership-store';

export interface UserProfile {
  id: string;
  authUid?: string;
  ziteUserId?: string;
  firstName?: string;
  lastName?: string;
  name: string;
  email: string;
  phone?: string;
  stripeCustomerId?: string;
  trialStartDate?: string;
  trialEndDate?: string;
  accountStatus?: 'Active' | 'Suspended' | 'Deleted';
  externalAccessEnabled?: boolean;
  ziteCreatedAt?: string | null;
  lastLoginAt?: string | null;
  role: UserRole;
  membershipType: MembershipType;
  belt: BjjBeltRank;
  stripes: number;
  academy: string;
  attendanceCount: number;
  joinedDate: string;
  createdAt?: string;
  avatarUrl: string;
  dateOfBirth?: string;
  beltPromotionDate?: string;
  coachNotes?: Array<{
    id: string;
    date: string;
    author: string;
    text: string;
  }>;
  techniqueProgress?: Record<string, number>;
  streetNumber?: string;
  streetName?: string;
  city?: string;
  state?: string;
  zipCode?: string;
  emergencyContact?: {
    name: string;
    phone: string;
    relation?: string;
  };
  hasSignedWaiver?: boolean;
  status: AccountStatus;
  permissions: MemberPermissions;
  allowedMenus?: PortalMenuId[];
  onboarded?: boolean;
  accountType?: 'trial' | 'guardian';
  guardianIds?: string[];
  managedAthleteIds?: string[];
  dependents?: Array<{
    id: string;
    firstName: string;
    lastName: string;
    name: string;
    dateOfBirth: string;
    email: string;
    phone: string;
    streetNumber: string;
    streetName: string;
    city: string;
    state: string;
    zipCode: string;
    photoURL: string;
    belt: string;
    membershipType: string;
  }>;
  customMembershipRate?: number;
  purchasedMembershipRate?: number;
  membershipBillingLabel?: string;
  membershipBillingStartDate?: string;
  customAutoPay?: boolean;
  membershipStripePriceId?: string;
  stripeSubscriptionId?: string;
  lastStripeSessionId?: string;
  completedRequirementIds?: string[];
  kioskCodeHash?: string;
  hasKioskCode?: boolean;
  familySpot?: string;
  familyAgeGroup?: 'adult' | 'youth';
  familyPriceNotice?: string;
  familyPreviousRate?: number;
  familyNextRate?: number;
  familyNoticeUpdatedAt?: string;
  accessExpiresAt?: string;
  linkStatus?: 'verified' | 'pending_review' | 'unlinked';
  linkReviewNotes?: string;
  customSaleAccess?: {
    saleName: string;
    amount: number;
    paymentDate: string;
    expiryDate: string;
    durationLabel: string;
    stripeSessionId?: string;
    coveredMemberIds?: string[];
    coveredMemberNames?: string[];
  };
}

export type TechniqueCategory = 'Submissions' | 'Guard Passes' | 'Sweeps' | 'Takedowns' | 'Escapes' | 'Controls' | 'Defense';
export type CurriculumLevel = 'Fundamentals' | 'Master Class 1' | 'Master Class 2' | 'Master Class 3' | 'Master Class 4';

export interface Technique {
  id: string;
  title: string;
  category: TechniqueCategory;
  beltLevel: BjjBeltRank;
  curriculumLevel: CurriculumLevel;
  description: string;
  keyDetails: string[];
  videoDuration: string;
  isBookmarked?: boolean;
}

export type VideoAccessGroup =
  | 'ADMIN'
  | 'Coaches'
  | 'Guardian'
  | 'Enforcer'
  | 'Punch Card';

export type VideoSkillLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'All Levels';

export type VideoBeltSection =
  | 'All belts'
  | 'White belt'
  | 'Blue belt'
  | 'Purple belt'
  | 'Brown belt'
  | 'Black belt';

export interface VideoProgram {
  id: string;
  name: string;
  description?: string;
  order: number;
}

export interface VideoCategoryItem {
  id: string;
  programId: string;
  name: string;
  order: number;
}

export interface VideoTechniqueItem {
  id: string;
  programId: string;
  categoryId: string;
  name: string;
  order: number;
}

export interface VideoEntry {
  id: string;
  programId: string;
  categoryId: string;
  techniqueId: string;
  techniqueName: string;
  title: string;
  videoUrl: string;
  level: VideoSkillLevel;
  beltSection: VideoBeltSection;
  description?: string;
  allowedMemberships?: VideoAccessGroup[];
  order: number;
}

export interface CurriculumLesson {
  id: string;
  title: string;
  order: number;
  description?: string;
  videoDuration?: string;
  keyDetails?: string[];
}

export interface CurriculumCategory {
  id: string;
  name: string;
  order: number;
  lessons: CurriculumLesson[];
}

export interface CurriculumProgram {
  id: string;
  name: string;
  beltLevel: BjjBeltRank;
  description?: string;
  order: number;
  categories: CurriculumCategory[];
}

export interface ClassSession {
  id: string;
  title: string;
  type: 'Gi' | 'No-Gi' | 'Mixed' | 'Private Session';
  time: string;
  day: string;
  instructor: string;
  mats: string;
  capacity: number;
  bookedCount: number;
  isBooked?: boolean;
  curriculumProgramId?: string;
  techniqueId?: string;
  techniqueTitle?: string;
  curriculumProgramId2?: string;
  techniqueId2?: string;
  techniqueTitle2?: string;
  classDate?: string;
  price?: number;
  googleEventId?: string;
  bookedUserIds?: string[];
  attendanceByDate?: Record<string, string[]>;
}

export interface AttendanceRecord {
  id: string;
  memberId: string;
  classId: string;
  date: string;
  memberName?: string;
  classTitle?: string;
  source?: 'kiosk' | 'checkin' | 'staff';
}

export interface BeltRequirementItem {
  id: string;
  belt: BjjBeltRank;
  requirement: string;
  category: 'Technique' | 'Sparring' | 'Attendance' | 'Mindset';
  completed: boolean;
  stripe?: number | string;
  targetClasses?: number;
}

export interface TrainingLog {
  id: string;
  date: string;
  partner: string;
  roundCount: number;
  submissionsGot: number;
  submissionsGiven: number;
  notes: string;
  focusArea: string;
}

export interface Announcement {
  id: string;
  title: string;
  date: string;
  author: string;
  content: string;
  priority: 'normal' | 'urgent';
  imageUrls?: string[];
  createdAtMs?: number;
}

export type WaiverBlockType = 'text' | 'checklist' | 'bullets' | 'form';

export interface WaiverFormField {
  id: string;
  label: string;
  fieldType: 'text' | 'email' | 'tel' | 'date' | 'textarea' | 'radio';
  required: boolean;
  options?: string[];
  defaultValue?: string;
  placeholder?: string;
  halfWidth?: boolean;
}

export interface WaiverBlock {
  id: string;
  type: WaiverBlockType;
  title: string;
  body?: string;
  requireInitials?: boolean;
  requireCheckbox?: boolean;
  checkboxLabel?: string;
  items?: { id: string; text: string; required?: boolean }[];
  fields?: WaiverFormField[];
}

export interface WaiverDocument {
  id: string;
  title: string;
  version: string;
  effectiveDate: string;
  content: string;
  targetAudience: 'All Members' | 'New Students' | 'Tournament Competitors';
  createdBy: string;
  order?: number;
  logoUrl?: string;
  intro?: string;
  isActive?: boolean;
  isArchived?: boolean;
  requiredOnLogin?: boolean;
  requireGuardianIfMinor?: boolean;
  blocks?: WaiverBlock[];
}

export interface WaiverSignatureRecord {
  id: string;
  waiverId: string;
  waiverTitle?: string;
  waiverVersion?: string;
  userId: string;
  userName: string;
  userEmail: string;
  signedDate: string;
  signedAtIso?: string;
  signatureText: string;
  signatureImageDataUrl?: string;
  guardianSignatureText?: string;
  formValues?: Record<string, string>;
  checkedItemIds?: string[];
  initialsByBlockId?: Record<string, string>;
  signerFor?: 'Myself' | 'My Child/Children';
  signedByUid?: string;
  guardianIds?: string[];
  ipAddress: string;
}

export interface FamilyAssignmentBreakdown {
  userId: string;
  name: string;
  spotNumber: number;
  spotLabel: string;
  ageGroup: 'adult' | 'youth';
  amount: number;
  stripePriceId?: string;
}

export interface StripeTransaction {
  id: string;
  type: 'Membership' | 'Gear Sale' | 'Day Pass' | 'Uncategorized' | 'Refund';
  amount: number;
  customerName: string;
  date: string;
  status: 'Succeeded' | 'Pending' | 'Refunded';
  itemDetails?: string;
  selectedColor?: string;
  selectedSize?: string;
  frequencyLabel?: string;
  stripeSessionId?: string;
  coveredUserIds?: string[];
  coveredMemberNames?: string[];
  isFamilyPurchase?: boolean;
  familyAssignments?: FamilyAssignmentBreakdown[];
  customSaleDuration?: string;
  customSaleExpiryDate?: string;
  isCustomSale?: boolean;
}

export type BroadcastRecipientDeliveryStatus = 'sent' | 'failed';

export interface BroadcastRecipientOutcome {
  userId: string;
  name: string;
  membershipType: string;
  routedViaGuardian?: string;
  status: BroadcastRecipientDeliveryStatus;
  error?: string;
}

export interface BroadcastEmailRecord {
  id: string;
  subject: string;
  body: string;
  bodyHtml?: string;
  imageUrl?: string;
  filterSummary: string;
  membershipFilter: string;
  statusFilter: string;
  roleFilter: string;
  recipientCount: number;
  sentCount: number;
  failedCount: number;
  recipients: BroadcastRecipientOutcome[];
  sentByUid?: string;
  sentAtIso: string;
  createdAtMs?: number;
}

export type BillingFrequency = 'one_time' | 'week' | 'month' | 'year';

export type MembershipStoreCategory =
  | 'guardian'
  | 'enforcer'
  | 'punch'
  | 'college'
  | 'responder'
  | 'other';

export interface MembershipPricingOption {
  id: string;
  label: string;
  amount: number;
  interval: BillingFrequency;
  intervalCount: number;
  stripePriceId?: string;
  ageGroup?: 'adult' | 'youth' | 'all';
}

export interface MembershipTierConfig {
  id?: string;
  type: MembershipType;
  description?: string;
  imageUrl?: string;
  monthlyTuition: number;
  color: string;
  defaultPermissions: MemberPermissions;
  allowedMenus?: PortalMenuId[];
  pricingOptions?: MembershipPricingOption[];
  storeCategories?: MembershipStoreCategory[];
  stripeProductId?: string;
  stripePriceId?: string;
  isAvailableInStore?: boolean;
  syncedFromStripe?: boolean;
}

export type GearCategory = 'Gi / Kimono' | 'Rashguard' | 'Shorts' | 'Spats' | 'Accessories';

export interface GearVariantOption {
  id: string;
  label: string;
  price: number;
  stripePriceId: string;
  size?: string;
  color?: string;
}

export interface GearItem {
  id: string;
  name: string;
  category: GearCategory;
  description?: string;
  imageUrl?: string;
  price: number;
  stock: number;
  colors?: string[];
  sizes?: string[];
  variantOptions?: GearVariantOption[];
  stripeProductId?: string;
  stripePriceId: string;
  isActive?: boolean;
}

export interface GearCartItem {
  cartKey: string;
  kind?: 'gear' | 'membership';
  gearItemId: string;
  name: string;
  category: GearCategory | 'Membership';
  price: number;
  quantity: number;
  selectedColor: string;
  selectedSize: string;
  imageUrl?: string;
  stripePriceId: string;
  stripeProductId?: string;
  membershipType?: MembershipType;
  frequencyLabel?: string;
  billingInterval?: BillingFrequency;
  intervalCount?: number;
  tierConfig?: MembershipTierConfig;
}

export interface MenuNavConfigItem {
  id: string;
  label: string;
  visible: boolean;
  isCustom?: boolean;
  url?: string;
}

export interface DashboardBannerConfig {
  imageUrl: string;
  opacity: number;
  scale: number;
  posX: number;
  posY: number;
}

export interface LoginScreenConfig {
  logoUrl: string;
  title: string;
  subtitle: string;
  googleButtonText: string;
  dividerText: string;
  emailButtonText: string;
  signupButtonText: string;
  noticeText: string;
  footerText: string;
}

export interface AcademyContactConfig {
  academyName: string;
  shortName: string;
  ownerName: string;
  streetAddress: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  email: string;
  facebookHandle: string;
}

export interface KioskConfig {
  logoUrl: string;
  title: string;
  leftTitle: string;
  leftSubtitle: string;
  rightTitle: string;
  rightSubtitle: string;
  noClassesWarning: string;
}

export interface PortalConfig {
  menuLogoUrl: string;
  dashboardBanner: DashboardBannerConfig;
  menuConfig: {
    mainMenu: MenuNavConfigItem[];
    staffMenu: MenuNavConfigItem[];
  };
  loginScreen: LoginScreenConfig;
  academyContact?: AcademyContactConfig;
  kioskConfig?: KioskConfig;
}

export interface PortalIntegrationsConfig {
  stripePublishableKey: string;
  gmailAddress: string;
  googleCalendarId?: string;
  googleCalendarSummary?: string;
  visibleToAthletes: {
    videoLibrary: boolean;
    aiCoach: boolean;
    trainingLog: boolean;
    schedule: boolean;
  };
}
