import React, { useEffect, useMemo, useState } from 'react';
import {
  AcademyContactConfig,
  UserProfile,
  Announcement,
  TrainingLog,
  GearCategory,
  GearCartItem,
  GearItem,
  GearVariantOption,
  StripeTransaction,
  WaiverDocument,
  WaiverSignatureRecord,
  ClassSession,
  MembershipPricingOption,
  MembershipStoreCategory,
  MembershipTierConfig,
  MembershipType,
} from '../types';
import { TrainingJournal } from './TrainingJournal';
import { AICoach } from './AICoach';
import { SignedWaiverPdfModal } from './SignedWaiverPdfModal';
import { WaiverSigningModal } from './WaiverSigningModal';
import { hasSignedCurrentWaiverVersion } from './WaiverPortal';
import { downloadSignedWaiverPdf } from '../utils/waiverPdf';
import {
  applyVerifiedCustomSaleInDb,
  applyVerifiedFamilyMembershipInDb,
  checkCustomSaleSessionApi,
  compressProductImageFile,
  createAthleteUnderGuardianInDb,
  createCustomSaleCheckoutApi,
  createFamilyStripeCheckoutSessionApi,
  createStripeCheckoutSessionApi,
  updateUserSelfProfileInDb,
} from '../services/firestoreSheets';
import { ProductThumbnail } from './ProductThumbnail';
import { InlineStripeCheckout } from './StripeCheckoutModal';
import { getEffectiveMembershipCategories } from '../utils/membershipCategories';
import { isNoBeltRankUser } from '../utils/menuPermissions';
import {
  canonicalizeFamilyTierName,
  computeCustomSaleExpiryDate,
  computeFamilyCheckoutSelection,
  computeFamilyPricingForUsers,
  isFamilyDiscountTier,
  previewIncomingFamilyMemberPricing,
  resolveLinkedFamilyCandidates,
} from '../utils/familyPricing';
import {
  Megaphone,
  HeartHandshake,
  ShoppingBag,
  ShoppingCart,
  User,
  Lock,
  Camera,
  Award,
  Flame,
  Shield,
  CheckCircle2,
  CreditCard,
  Plus,
  Upload,
  Minus,
  Trash2,
  Bot,
  BookOpen,
  FileText,
  Download,
  Eye,
  PenTool,
  Clock,
  AlertTriangle,
  Ticket,
  Calendar,
  ArrowRight,
  ChevronLeft,
  X,
  Receipt,
  Copy,
  Check,
  MessageSquare,
  Phone,
  Mail,
  MapPin,
  DollarSign,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react';

export const NewsView: React.FC<{ announcements: Announcement[] }> = ({
  announcements,
}) => (
  <div className="space-y-6 pb-12">
    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
          <Megaphone className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-xl font-black uppercase tracking-wide text-white">
            Academy News & Announcements
          </h1>
          <p className="text-xs text-zinc-400">
            Official updates, seminar schedules, and promotion dates from WTX Combatives coaches.
          </p>
        </div>
      </div>
    </div>

    <div className="space-y-4">
      {announcements.length === 0 ? (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center">
          <p className="text-sm text-zinc-400">
            No new updates right now. Check back later for news updates.
          </p>
        </div>
      ) : (
        announcements.map((ann) => (
          <div
            key={ann.id}
            className={`bg-zinc-900 border rounded-2xl p-6 space-y-3 ${
              ann.priority === 'urgent' ? 'border-red-600/50' : 'border-zinc-800'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <span
                className={`text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                  ann.priority === 'urgent'
                    ? 'bg-red-600 text-white'
                    : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                {ann.priority === 'urgent' ? 'Urgent Notice' : 'Academy Update'}
              </span>
              <span className="text-xs font-mono text-zinc-400">
                {ann.date} · {ann.author}
              </span>
            </div>
            <h2 className="text-lg font-black text-white">{ann.title}</h2>
            <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-wrap">{ann.content}</p>
            {Array.isArray(ann.imageUrls) && ann.imageUrls.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {ann.imageUrls.map((imgUrl, idx) => (
                  <img
                    key={`${ann.id}-news-img-${idx}`}
                    src={imgUrl}
                    alt={`${ann.title} ${idx + 1}`}
                    className="w-full max-h-72 object-cover rounded-xl border border-zinc-800"
                  />
                ))}
              </div>
            )}
          </div>
        ))
      )}
    </div>
  </div>
);

interface FamilyViewProps {
  currentUser: UserProfile;
  managedAthletes?: UserProfile[];
  allUsers?: UserProfile[];
  membershipConfigs?: MembershipTierConfig[];
  onUpdateUser: (patch: Partial<UserProfile>) => Promise<void>;
  onSelectAthleteContext: (dependent: UserProfile | null) => void;
  onRecountFamily?: (scopeUserIds?: string[]) => Promise<void> | void;
  activeContextDependentId?: string | null;
}

export const FamilyView: React.FC<FamilyViewProps> = ({
  currentUser,
  managedAthletes = [],
  allUsers,
  membershipConfigs = [],
  onUpdateUser,
  onSelectAthleteContext,
  onRecountFamily,
  activeContextDependentId,
}) => {
  const [dependents, setDependents] = useState<Array<any>>(currentUser.dependents || []);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [dob, setDob] = useState('');
  const [program, setProgram] = useState('Guardian');
  const [photoURL, setPhotoURL] = useState('');
  const [adding, setAdding] = useState(false);
  const [recounting, setRecounting] = useState(false);

  const familyPricingMap = useMemo(
    () =>
      computeFamilyPricingForUsers(
        allUsers && allUsers.length > 0 ? allUsers : [currentUser, ...managedAthletes],
        membershipConfigs
      ),
    [allUsers, currentUser, managedAthletes, membershipConfigs]
  );

  const incomingPreview = useMemo(() => {
    const mockProfile: UserProfile = {
      id: `preview-new-member`,
      name: `${firstName || 'New'} ${lastName || 'Member'}`.trim(),
      email: currentUser.email,
      role: 'member',
      membershipType: program,
      belt: 'White',
      stripes: 0,
      academy: currentUser.academy,
      attendanceCount: 0,
      joinedDate: new Date().toISOString().slice(0, 10),
      avatarUrl: currentUser.avatarUrl,
      dateOfBirth: dob || undefined,
      guardianIds: [currentUser.id],
      status: 'active',
      permissions: currentUser.permissions,
    };
    return previewIncomingFamilyMemberPricing(
      mockProfile,
      program,
      allUsers && allUsers.length > 0 ? allUsers : [currentUser, ...managedAthletes],
      membershipConfigs
    );
  }, [program, dob, firstName, lastName, currentUser, allUsers, managedAthletes, membershipConfigs]);

  const familyNotices = useMemo(() => {
    const list: Array<{ name: string; notice: string }> = [];
    if (currentUser.familyPriceNotice) {
      list.push({ name: currentUser.name, notice: currentUser.familyPriceNotice });
    }
    managedAthletes.forEach((ath) => {
      if (ath.familyPriceNotice) {
        list.push({ name: ath.name, notice: ath.familyPriceNotice });
      }
    });
    return list;
  }, [currentUser, managedAthletes]);

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProductImageFile(file);
      setPhotoURL(compressed);
    } catch {
      // ignore
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim()) return;
    setAdding(true);
    try {
      const fullName = `${firstName.trim()} ${lastName.trim()}`;
      const newDep = {
        id: `fam-${Date.now()}`,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        name: fullName,
        dateOfBirth: dob.trim(),
        email: currentUser.email,
        phone: currentUser.phone || '',
        streetNumber: currentUser.streetNumber || '',
        streetName: currentUser.streetName || '',
        city: currentUser.city || 'San Angelo',
        state: currentUser.state || 'TX',
        zipCode: currentUser.zipCode || '76904',
        photoURL: photoURL || currentUser.avatarUrl,
        belt: 'White',
        membershipType: program,
      };

      const updatedDeps = [...dependents, newDep];
      setDependents(updatedDeps);
      await onUpdateUser({ dependents: updatedDeps });
      await onRecountFamily?.([currentUser.id]);
      setFirstName('');
      setLastName('');
      setDob('');
      setPhotoURL('');
    } finally {
      setAdding(false);
    }
  };

  const handleSelectDependent = (dep: any) => {
    // Convert dependent record to UserProfile format for context viewing
    const depProfile: UserProfile = {
      id: dep.id,
      firstName: dep.firstName,
      lastName: dep.lastName,
      name: dep.name,
      email: dep.email,
      phone: dep.phone,
      role: 'member',
      membershipType: dep.membershipType,
      belt: dep.belt || 'White',
      stripes: 0,
      academy: currentUser.academy,
      attendanceCount: 0,
      joinedDate: 'Recent',
      avatarUrl: dep.photoURL || currentUser.avatarUrl,
      dateOfBirth: dep.dateOfBirth,
      streetNumber: dep.streetNumber,
      streetName: dep.streetName,
      city: dep.city,
      state: dep.state,
      zipCode: dep.zipCode,
      hasSignedWaiver: true,
      status: 'active',
      permissions: {
        videoLibrary: true,
        aiCoach: true,
        scheduleBooking: true,
        trainingJournal: true,
        digitalWaivers: true,
      },
      allowedMenus: ['dashboard', 'schedule', 'techniques', 'belts', 'waivers', 'profile', 'membership-store', 'gear'],
    };
    onSelectAthleteContext(depProfile);
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="wtx-hero bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 shrink-0">
            <HeartHandshake className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-black uppercase tracking-wide text-white">
              Family &amp; Dependent Profiles
            </h1>
            <p className="text-xs text-zinc-400">
              Manage household members under {currentUser.name}&apos;s guardian account. Click any student to view their portal and menu options.
            </p>
          </div>
        </div>
        {onRecountFamily && (
          <button
            type="button"
            disabled={recounting}
            onClick={async () => {
              setRecounting(true);
              try {
                await onRecountFamily([currentUser.id]);
              } finally {
                setRecounting(false);
              }
            }}
            className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-zinc-100 flex items-center gap-2 shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-purple-400 ${recounting ? 'animate-spin' : ''}`} />
            <span>{recounting ? 'Recounting...' : 'Recount Family Pricing'}</span>
          </button>
        )}
      </div>

      {familyNotices.length > 0 && (
        <div className="space-y-2">
          {familyNotices.map((n, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-black text-white">{n.name}: </span>
                <span>{n.notice}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {managedAthletes.length > 0 && (
        <div className="space-y-3">
          <div className="text-xs font-black uppercase tracking-widest text-emerald-400 font-mono">
            Assigned Athlete Profiles ({managedAthletes.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {managedAthletes.map((ath) => {
              const isActive = activeContextDependentId === ath.id;
              const famAssign = familyPricingMap.get(ath.id);
              const spotBadge = famAssign
                ? `${famAssign.spotLabel} Spot · ${famAssign.ageGroup === 'youth' ? 'Youth' : 'Adult'}`
                : ath.familySpot;
              const famRate = famAssign
                ? famAssign.amount
                : typeof ath.purchasedMembershipRate === 'number'
                ? ath.purchasedMembershipRate
                : null;
              return (
                <div
                  key={ath.id}
                  className={`bg-zinc-900 border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all ${
                    isActive
                      ? 'border-emerald-500 shadow-lg shadow-emerald-500/15'
                      : 'border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 shrink-0">
                      <img
                        src={ath.avatarUrl || currentUser.avatarUrl}
                        alt={ath.name}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="space-y-1 min-w-0">
                      <div className="text-sm font-black text-white truncate">{ath.name}</div>
                      {!isNoBeltRankUser(ath) && (
                        <div className="text-xs font-mono text-amber-400">
                          {ath.belt || 'White'} Belt &middot; {ath.stripes || 0} Stripe(s)
                        </div>
                      )}
                      <div className="text-xs text-zinc-400 truncate">{ath.membershipType}</div>
                      {spotBadge && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                          <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-[10px] font-bold text-purple-300">
                            {spotBadge}
                          </span>
                          {famRate !== null && (
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                                famRate === 0
                                  ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                                  : 'bg-zinc-950 border border-zinc-800 text-zinc-200'
                              }`}
                            >
                              {famRate === 0 ? 'Free ($0.00/mo)' : `$${famRate.toFixed(2)}/mo`}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-zinc-800 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-zinc-500 truncate">
                      {ath.email}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSelectAthleteContext(isActive ? null : ath)}
                      className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-1.5 shrink-0 ${
                        isActive
                          ? 'bg-emerald-600 text-white shadow'
                          : 'bg-red-600 hover:bg-red-500 text-white'
                      }`}
                    >
                      <span>{isActive ? 'Switch Back to Guardian' : 'Open Athlete Portal →'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {dependents.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {dependents.map((dep) => {
          const isActive = activeContextDependentId === dep.id;
          return (
            <div
              key={dep.id}
              className={`bg-zinc-900 border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all ${
                isActive ? 'border-red-600 shadow-lg shadow-red-600/20' : 'border-zinc-800 hover:border-zinc-700'
              }`}
            >
              <div className="flex items-start gap-4">
                <div className="w-16 h-16 rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800 shrink-0">
                  <img
                    src={dep.photoURL || currentUser.avatarUrl}
                    alt={dep.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="space-y-1 min-w-0">
                  <div className="text-sm font-black text-white truncate">{dep.name}</div>
                  <div className="text-xs font-mono text-amber-400">
                    Youth Athlete &middot; {dep.belt || 'White'} Belt
                  </div>
                  <div className="text-xs text-zinc-400 truncate">{dep.membershipType}</div>
                </div>
              </div>

              <div className="pt-3 border-t border-zinc-800 flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-zinc-500">
                  DOB: {dep.dateOfBirth || 'Not specified'}
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectDependent(dep)}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-1.5 ${
                    isActive
                      ? 'bg-red-600 text-white shadow'
                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700'
                  }`}
                >
                  <span>{isActive ? 'Viewing Portal Active' : 'View Portal as Athlete'}</span>
                </button>
              </div>
            </div>
          );
          })}
        </div>
      )}

      {/* Add Family Member Form */}
      <form
        onSubmit={handleAdd}
        className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4"
      >
        <h3 className="text-sm font-black uppercase tracking-wider text-white">
          Add New Family Member / Athlete
        </h3>
        <p className="text-xs text-zinc-400">
          New dependents automatically inherit your contact email, phone number, and physical address.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">First Name *</label>
            <input
              type="text"
              required
              placeholder="First name"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Last Name *</label>
            <input
              type="text"
              required
              placeholder="Last name"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Date of Birth *</label>
            <input
              type="date"
              required
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Program / Membership</label>
            <select
              value={program}
              onChange={(e) => setProgram(e.target.value)}
              className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
            >
              <option value="Guardian">Guardian (Family Ladder)</option>
              <option value="Responder / Military Service Member">Responder / Military Service Member (Family Ladder)</option>
              <option>Youth (enforcer) Month-to-Month</option>
              <option>Youth (guardian) - 1 yr Commitment</option>
              <option>Youth - Punch card</option>
              <option>Adult (enforcer) Month-to-Month</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1">Photograph (Optional)</label>
            <label className="px-4 py-2.5 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl cursor-pointer inline-flex items-center gap-2 border border-zinc-800">
              <Upload className="w-4 h-4 text-emerald-400" />
              <span>{photoURL ? 'Photo Uploaded ✓' : 'Upload Student Photo'}</span>
              <input type="file" accept="image/*" onChange={handlePhotoSelect} className="hidden" />
            </label>
          </div>
        </div>

        {incomingPreview && (
          <div className="p-3.5 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs text-purple-200 flex flex-wrap items-center justify-between gap-2">
            <span>
              Incoming Family Spot Preview (<strong className="text-white">{incomingPreview.tierLabel}</strong>):{' '}
              <strong className="text-purple-300">
                {incomingPreview.spotLabel} Spot ({incomingPreview.ageGroup === 'youth' ? 'Youth' : 'Adult'})
              </strong>
            </span>
            <span className="font-mono font-black text-emerald-400">
              {incomingPreview.amount === 0 ? 'FREE ($0.00/mo)' : `$${incomingPreview.amount.toFixed(2)}/mo`}
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={adding}
          className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl flex items-center gap-2 disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          <span>{adding ? 'Adding...' : 'Link Family Member'}</span>
        </button>
      </form>
    </div>
  );
};

export const MessagesView: React.FC<{
  currentUser: UserProfile;
  logs: TrainingLog[];
  onAddLog: (log: TrainingLog) => void;
  academyContact?: AcademyContactConfig;
  classes?: ClassSession[];
}> = ({ currentUser, logs, onAddLog, academyContact, classes = [] }) => {
  const [subTab, setSubTab] = useState<'ai' | 'journal'>('ai');

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-wrap items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-2xl p-2 w-fit">
        <button
          onClick={() => setSubTab('ai')}
          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-colors ${
            subTab === 'ai'
              ? 'bg-red-600 text-white shadow'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <Bot className="w-4 h-4" />
          <span>Coach AI Messaging</span>
        </button>
        <button
          onClick={() => setSubTab('journal')}
          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-2 transition-colors ${
            subTab === 'journal'
              ? 'bg-red-600 text-white shadow'
              : 'text-zinc-400 hover:text-white'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Training & Sparring Notes</span>
        </button>
      </div>

      {subTab === 'ai' ? (
        <AICoach
          currentUser={currentUser}
          academyContact={academyContact}
          classes={classes}
        />
      ) : (
        <TrainingJournal logs={logs} onAddLog={onAddLog} />
      )}
    </div>
  );
};

const DEFAULT_MEMBERSHIP_DESCRIPTIONS: Record<string, string> = {
  'Adult (enforcer) Month-to-Month':
    'Unlimited Gi, No-Gi, and Wrestling classes. Full video curriculum access.',
  'Adult Punch Card':
    'Authorized for 4 mat sessions per calendar month with interactive punch tracker.',
  'Adult - Punch Card':
    'Authorized for 4 mat sessions per calendar month with interactive punch tracker.',
  'Youth Punch Card':
    'Authorized for 4 youth grappling sessions per calendar month.',
  'Youth - Punch card':
    'Authorized for 4 youth grappling sessions per calendar month.',
  'Day Pass Visitor':
    'Single day drop-in pass for visiting martial artists and guest athletes.',
  'Day Pass':
    'Single day drop-in pass for visiting martial artists and guest athletes.',
  'Adult (guardian) - 1 yr Commitment':
    'Annual training contract with discounted monthly tuition rate.',
  'Youth (enforcer) Month-to-Month':
    'Unlimited youth fundamentals and competition training sessions.',
  'Youth (guardian) - 1 yr Commitment':
    'Annual youth academy membership with locked-in lowest tuition.',
  'College student':
    'Discounted membership tier for active university and college students with valid ID.',
  'Responder / Military service member':
    'Dedicated rate for law enforcement, firefighters, EMS, and military service members.',
};

function formatFrequencyPhrase(interval: string, count = 1): string {
  if (interval === 'one_time') return 'one-time';
  if (count === 1) return `every ${interval}`;
  if (interval === 'week' && count === 2) return 'every 14 days';
  if (interval === 'week' && count === 4) return 'every 28 days';
  return `every ${count} ${interval}s`;
}

type MembershipCategoryKey = MembershipStoreCategory;

const MEMBERSHIP_CATEGORY_META: Record<
  MembershipCategoryKey,
  {
    title: string;
    heading: string;
    bullets: string[];
  }
> = {
  guardian: {
    title: 'GUARDIAN',
    heading: 'GUARDIAN OPTIONS',
    bullets: [
      'Single year commitment',
      'Access to all normal classes',
      'Discounted special events',
      'Access to online training academy.',
    ],
  },
  enforcer: {
    title: 'ENFORCER',
    heading: 'ENFORCER OPTIONS',
    bullets: [
      'No long-term commitment',
      'Access to all normal classes',
      'Access to online training academy',
      '(Requires 30-day notice on cancelation)',
    ],
  },
  punch: {
    title: 'PUNCH CARD',
    heading: 'PUNCH CARD OPTIONS',
    bullets: [
      '4 Sessions per calendar month',
      '(Requires 30-day notice on cancelation)',
    ],
  },
  college: {
    title: 'COLLEGE STUDENTS',
    heading: 'COLLEGE STUDENT OPTIONS',
    bullets: [
      'Discounted active student tuition',
      'Access to all normal classes',
      'Access to online training academy',
    ],
  },
  responder: {
    title: 'RESPONDER / MILITARY',
    heading: 'RESPONDER & MILITARY OPTIONS',
    bullets: [
      'Law enforcement, Fire, EMS & Military',
      'Access to all normal classes',
      'Dedicated service rate',
    ],
  },
  other: {
    title: 'OTHER PLANS',
    heading: 'OTHER MEMBERSHIP OPTIONS',
    bullets: [
      'Specialty & Academy Training Plans',
      'View available billing options below',
    ],
  },
};

function getDisplayTierRowLabel(cfg: MembershipTierConfig): string {
  const lower = cfg.type.toLowerCase();
  if (lower.includes('adult') && (lower.includes('guardian') || lower.includes('enforcer') || lower.includes('punch'))) {
    return 'Adult';
  }
  if (lower.includes('youth')) return 'Youth (15 and Under)';
  if (lower.includes('og college')) return 'OG College';
  if (lower.includes('college')) return 'College Student';
  if (lower.includes('responder') || lower.includes('military')) return 'Responder / Military';
  return cfg.type;
}

function getTierRowSortOrder(cfg: MembershipTierConfig): number {
  const lower = cfg.type.toLowerCase();
  if (lower.includes('adult')) return 1;
  if (lower.includes('youth')) return 2;
  if (lower.includes('college')) return 3;
  if (lower.includes('responder') || lower.includes('military')) return 4;
  return 5;
}

function resolveMembershipPricingOptions(cfg: MembershipTierConfig): MembershipPricingOption[] {
  const isPunchCard = cfg.type.toLowerCase().includes('punch');
  const isDayPass = cfg.type.toLowerCase().includes('day pass');
  if (cfg.pricingOptions && cfg.pricingOptions.length > 0) {
    return cfg.pricingOptions;
  }
  return [
    {
      id: 'default',
      label: isDayPass
        ? 'Single Day Pass'
        : isPunchCard
        ? '4 Sessions / Month'
        : 'Monthly Tuition',
      amount: cfg.monthlyTuition,
      interval: isDayPass ? 'one_time' : 'month',
      intervalCount: 1,
      stripePriceId: cfg.stripePriceId,
    },
  ];
}

function normalizePurchasedMembershipType(rawType: MembershipType): MembershipType {
  const lower = rawType.trim().toLowerCase();
  if (rawType === 'Day Pass' || lower === 'day pass') return 'Day Pass Visitor';
  if (rawType === 'Adult - Punch Card' || (lower.includes('adult') && lower.includes('punch'))) {
    return 'Adult Punch Card';
  }
  if (rawType === 'Youth - Punch card' || (lower.includes('youth') && lower.includes('punch'))) {
    return 'Youth Punch Card';
  }
  return rawType;
}

const FamilyCheckoutBuilder: React.FC<{
  currentUser: UserProfile;
  allUsers?: UserProfile[];
  membershipConfigs: MembershipTierConfig[];
  initialTier?: 'Guardian' | 'Responder / Military Service Member';
  stripePublishableKey?: string;
  onBack: () => void;
  onCompleted: (message: string) => void;
}> = ({
  currentUser,
  allUsers = [],
  membershipConfigs,
  initialTier = 'Guardian',
  stripePublishableKey,
  onBack,
  onCompleted,
}) => {
  const [familyTier, setFamilyTier] = useState<'Guardian' | 'Responder / Military Service Member'>(
    canonicalizeFamilyTierName(initialTier)
  );
  useEffect(() => {
    setFamilyTier(canonicalizeFamilyTierName(initialTier));
  }, [initialTier]);
  const [additionalSpotIds, setAdditionalSpotIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checkoutState, setCheckoutState] = useState<{
    sessionId?: string | null;
    clientSecret?: string | null;
    stripeConfigured: boolean;
    canonicalTier: 'Guardian' | 'Responder / Military Service Member';
    assignments: Array<{
      userId: string;
      name: string;
      spotNumber: number;
      spotLabel: string;
      ageGroup: 'adult' | 'youth';
      amount: number;
      stripePriceId?: string;
    }>;
    totalMonthlyAmount: number;
  } | null>(null);

  const linkedCandidates = useMemo(
    () => resolveLinkedFamilyCandidates(currentUser, allUsers),
    [currentUser, allUsers]
  );

  const accountHolderCandidate = useMemo(
    () =>
      linkedCandidates.find((c) => c.isAccountHolder) || {
        userId: currentUser.id,
        user: currentUser,
        name: currentUser.name,
        ageGroup: 'adult' as const,
        joinTimestampMs: 0,
        joinedDateLabel: currentUser.joinedDate || 'Recent',
        isAccountHolder: true,
        hasLogin: true,
        needsFirestoreDoc: false,
      },
    [linkedCandidates, currentUser]
  );

  const selectableDependentCandidates = useMemo(
    () => linkedCandidates.filter((c) => !c.isAccountHolder && c.userId !== accountHolderCandidate.userId),
    [linkedCandidates, accountHolderCandidate.userId]
  );

  const selectedUsers = useMemo(() => {
    const picked: UserProfile[] = [accountHolderCandidate.user];
    additionalSpotIds.forEach((sid) => {
      if (!sid) return;
      const found = selectableDependentCandidates.find((c) => c.userId === sid);
      if (found && !picked.some((p) => p.id === found.user.id)) {
        picked.push(found.user);
      }
    });
    return picked;
  }, [accountHolderCandidate, additionalSpotIds, selectableDependentCandidates]);

  const needsDocIds = useMemo(
    () =>
      new Set(
        linkedCandidates.filter((c) => c.needsFirestoreDoc).map((c) => c.userId)
      ),
    [linkedCandidates]
  );

  const liveSelection = useMemo(
    () =>
      computeFamilyCheckoutSelection(
        selectedUsers,
        familyTier,
        membershipConfigs,
        needsDocIds
      ),
    [selectedUsers, familyTier, membershipConfigs, needsDocIds]
  );

  const handleAddFamilySpot = () => {
    const alreadyUsed = new Set(additionalSpotIds.filter(Boolean));
    const nextUnpicked = selectableDependentCandidates.find(
      (c) => !alreadyUsed.has(c.userId)
    );
    setAdditionalSpotIds((prev) => [...prev, nextUnpicked ? nextUnpicked.userId : '']);
  };

  const handleChangeSpotMember = (rowIdx: number, nextUserId: string) => {
    setAdditionalSpotIds((prev) =>
      prev.map((val, idx) => (idx === rowIdx ? nextUserId : val))
    );
  };

  const handleRemoveSpotRow = (rowIdx: number) => {
    setAdditionalSpotIds((prev) => prev.filter((_, idx) => idx !== rowIdx));
  };

  const handleStartFamilyCheckout = async () => {
    setError(null);
    if (liveSelection.sortedAssignments.length === 0) {
      setError('Select at least one family member.');
      return;
    }

    setBusy(true);
    try {
      const resolvedAssignments: Array<{
        userId: string;
        name: string;
        spotNumber: number;
        spotLabel: string;
        ageGroup: 'adult' | 'youth';
        amount: number;
        stripePriceId?: string;
      }> = [];

      for (const a of liveSelection.sortedAssignments) {
        let finalUserId = a.userId;
        if (a.needsFirestoreDoc) {
          const nameParts = a.userName.trim().split(/\s+/);
          const firstName = a.firstName || nameParts[0] || a.userName;
          const lastName = a.lastName || nameParts.slice(1).join(' ') || 'Member';
          const created = await createAthleteUnderGuardianInDb({
            guardian: currentUser,
            firstName,
            lastName,
            dateOfBirth: a.dateOfBirth,
            membershipType: liveSelection.canonicalTier,
            membershipConfigs,
          });
          finalUserId = created.id;
        }
        resolvedAssignments.push({
          userId: finalUserId,
          name: a.userName,
          spotNumber: a.spotNumber,
          spotLabel: a.spotLabel,
          ageGroup: a.ageGroup,
          amount: a.amount,
          ...(a.stripePriceId ? { stripePriceId: a.stripePriceId } : {}),
        });
      }

      const checkout = await createFamilyStripeCheckoutSessionApi({
        membershipType: liveSelection.canonicalTier,
        uiMode: 'embedded',
        stripeCustomerId: currentUser.stripeCustomerId,
        payerUserId: currentUser.id,
        familyAssignments: resolvedAssignments,
      });

      if (checkout.error) {
        setError(checkout.error);
        return;
      }

      if (checkout.stripeConfigured && !checkout.clientSecret && checkout.checkoutUrl) {
        window.location.assign(checkout.checkoutUrl);
        return;
      }

      setCheckoutState({
        sessionId: checkout.sessionId || null,
        clientSecret: checkout.clientSecret || null,
        stripeConfigured: checkout.stripeConfigured,
        canonicalTier: liveSelection.canonicalTier,
        assignments: resolvedAssignments,
        totalMonthlyAmount: liveSelection.totalMonthlyAmount,
      });
    } catch (err: any) {
      setError(err?.message || 'Unable to start family Stripe checkout.');
    } finally {
      setBusy(false);
    }
  };

  if (checkoutState) {
    return (
      <InlineStripeCheckout
        onBack={() => setCheckoutState(null)}
        backLabel="Back to Family Builder"
        title={`Family ${checkoutState.canonicalTier}`}
        subtitle={`Monthly Family Plan (${checkoutState.assignments.length} member${checkoutState.assignments.length === 1 ? '' : 's'}) · Total $${checkoutState.totalMonthlyAmount.toFixed(2)}/mo`}
        totalAmount={checkoutState.totalMonthlyAmount}
        lineSummary={checkoutState.assignments.map(
          (a) =>
            `${a.spotLabel} Spot (${a.ageGroup === 'youth' ? 'Youth' : 'Adult'}) · ${a.name} — $${a.amount.toFixed(2)}/mo`
        )}
        sessionId={checkoutState.sessionId}
        clientSecret={checkoutState.clientSecret}
        publishableKey={stripePublishableKey}
        stripeConfigured={checkoutState.stripeConfigured}
        onPaymentComplete={async (verified) => {
          const finalAssignments =
            verified?.verifiedFamilyAssignments && verified.verifiedFamilyAssignments.length > 0
              ? verified.verifiedFamilyAssignments
              : checkoutState.assignments;
          const res = await applyVerifiedFamilyMembershipInDb({
            payer: {
              id: currentUser.id,
              authUid: currentUser.authUid,
              name: currentUser.name,
              email: currentUser.email,
              stripeCustomerId: verified?.verifiedCustomerId || currentUser.stripeCustomerId,
            },
            membershipType: checkoutState.canonicalTier,
            familyAssignments: finalAssignments,
            membershipConfigs,
            stripeSessionId: verified?.sessionId || checkoutState.sessionId || undefined,
            stripeSubscriptionId: verified?.verifiedSubscriptionId,
            stripeCustomerId: verified?.verifiedCustomerId,
            allUsers,
          });
          setCheckoutState(null);
          onCompleted(
            `Family ${checkoutState.canonicalTier} (${res.updatedCount || finalAssignments.length} member${finalAssignments.length === 1 ? '' : 's'} · $${res.totalMonthlyAmount.toFixed(2)}/mo)`
          );
        }}
      />
    );
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
      >
        <ChevronLeft className="w-4 h-4" />
        <span>Back to Memberships</span>
      </button>

      <div className="bg-zinc-900 border border-purple-500/35 rounded-2xl p-6 space-y-6 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800 pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-purple-600/20 border border-purple-500/30 text-[10px] font-black uppercase tracking-wider text-purple-300">
              <Users className="w-3 h-3" />
              <span>One Purchase · Multiple Family Members</span>
            </div>
            <h2 className="text-xl font-black uppercase tracking-wide text-white">
              Family Membership Checkout
            </h2>
            <p className="text-xs text-zinc-400">
              Pick one family tier below, add linked family members from your Family page (including youth dependents with no standalone login), and confirm a single monthly charge. Spots order oldest join date first.
            </p>
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-600/15 border border-red-600/40 text-xs font-bold text-red-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Step 1: Choose ONE Family Tier */}
        <div className="space-y-2">
          <label className="block text-[11px] font-black uppercase tracking-wider text-zinc-300">
            1. Choose Family Membership Tier
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(
              [
                {
                  tier: 'Guardian' as const,
                  title: 'Family Guardian',
                  desc: 'Adult $180 → $120 → $50 → $0 · Youth $150 → $100 → $20 → $0',
                },
                {
                  tier: 'Responder / Military Service Member' as const,
                  title: 'Family Responder / Military Service Member',
                  desc: 'Adult $160 → $110 → $50 → $0 · Youth $80 (Spot 2) → $50 → $0',
                },
              ] as const
            ).map((opt) => {
              const active = familyTier === opt.tier;
              return (
                <button
                  key={opt.tier}
                  type="button"
                  onClick={() => setFamilyTier(opt.tier)}
                  className={`p-4 rounded-xl border text-left transition-all ${
                    active
                      ? 'bg-purple-600/20 border-purple-500 text-white shadow-lg shadow-purple-600/10'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-black uppercase tracking-wide">
                      {opt.title}
                    </span>
                    {active && <CheckCircle2 className="w-4 h-4 text-purple-400 shrink-0" />}
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400 mt-1">{opt.desc}</div>
                  <div className="text-[10px] text-purple-300/90 mt-1">
                    Saves exact tier &ldquo;{opt.tier}&rdquo; on every member
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 2: Select Household Members */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-[11px] font-black uppercase tracking-wider text-zinc-300">
              2. Family Members Included ({selectedUsers.length})
            </label>
            <button
              type="button"
              onClick={handleAddFamilySpot}
              disabled={selectableDependentCandidates.length === 0}
              className="px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Add family member</span>
            </button>
          </div>

          {/* Spot 1: Account Holder */}
          <div className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-[10px] font-mono uppercase text-purple-400 font-bold">
                Account Holder (Auto-Included)
              </div>
              <div className="text-sm font-black text-white">
                {accountHolderCandidate.name}{' '}
                <span className="text-xs font-mono font-normal text-zinc-400">
                  · {accountHolderCandidate.ageGroup === 'youth' ? 'Youth' : 'Adult'} · Joined{' '}
                  {accountHolderCandidate.joinedDateLabel}
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-300">
              Primary Payer
            </span>
          </div>

          {/* Additional Linked Member Dropdown Rows */}
          {additionalSpotIds.map((selectedId, idx) => {
            const usedElsewhere = new Set(
              additionalSpotIds.filter((id, i) => i !== idx && Boolean(id))
            );
            return (
              <div
                key={`fam-row-${idx}`}
                className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center gap-3"
              >
                <div className="flex-1 space-y-1">
                  <div className="text-[10px] font-mono uppercase text-zinc-400 font-bold">
                    Additional Member #{idx + 1}
                  </div>
                  <select
                    value={selectedId}
                    onChange={(e) => handleChangeSpotMember(idx, e.target.value)}
                    aria-label={`Select linked family member ${idx + 2}`}
                    className="w-full bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-purple-500"
                  >
                    <option value="">-- Choose linked family member --</option>
                    {selectableDependentCandidates.map((cand) => {
                      const disabled = usedElsewhere.has(cand.userId);
                      return (
                        <option key={cand.userId} value={cand.userId} disabled={disabled}>
                          {cand.name} · {cand.ageGroup === 'youth' ? 'Youth' : 'Adult'} (Joined{' '}
                          {cand.joinedDateLabel}
                          {!cand.hasLogin ? ' · Guardian-Managed' : ''})
                          {disabled ? ' [Already added]' : ''}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemoveSpotRow(idx)}
                  className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-red-600/20 border border-zinc-800 hover:border-red-500/40 text-zinc-400 hover:text-red-300 text-xs font-bold inline-flex items-center gap-1 self-end sm:self-center"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              </div>
            );
          })}

          {selectableDependentCandidates.length === 0 && (
            <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 text-xs text-zinc-400">
              No linked family members found on your account yet. Add children or household members under the <strong className="text-white">Family</strong> page (no separate email or login needed) and they will appear in this dropdown immediately.
            </div>
          )}
        </div>

        {/* Step 3: Live Calculated Spots (Sorted Oldest Join Date First) + Total */}
        <div className="space-y-3 pt-2 border-t border-zinc-800">
          <div className="flex items-center justify-between text-[11px] font-black uppercase tracking-wider text-zinc-300">
            <span>3. Live Family Ladder Calculation (Oldest Join Date = Spot 1)</span>
            <span className="font-mono text-purple-300">Tier: {liveSelection.canonicalTier}</span>
          </div>

          <div className="space-y-2">
            {liveSelection.sortedAssignments.map((item) => (
              <div
                key={item.userId}
                className="p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="px-2.5 py-1 rounded-lg bg-purple-600/20 border border-purple-500/40 text-[11px] font-mono font-black text-purple-200 shrink-0">
                    Spot {item.spotNumber >= 4 ? '4+' : item.spotNumber}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-black text-white truncate">{item.userName}</div>
                    <div className="text-[11px] font-mono text-zinc-400">
                      {item.ageGroup === 'youth' ? 'Youth' : 'Adult'} · Joined {item.joinedDateLabel} ·{' '}
                      <span className="text-zinc-300">{liveSelection.canonicalTier}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div
                    className={`text-base font-black font-mono tabular-nums ${
                      item.isFree ? 'text-emerald-400' : 'text-white'
                    }`}
                  >
                    {item.isFree ? '$0.00 / month' : `$${item.amount.toFixed(2)} / month`}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-emerald-300">
                Total Monthly Charge
              </div>
              <div className="text-[11px] text-zinc-300">
                {liveSelection.sortedAssignments.length} family member
                {liveSelection.sortedAssignments.length === 1 ? '' : 's'} covered under one recurring monthly Stripe checkout
              </div>
            </div>
            <div className="text-2xl font-black font-mono tabular-nums text-white">
              ${liveSelection.totalMonthlyAmount.toFixed(2)}{' '}
              <span className="text-xs font-normal text-zinc-400">/ month</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleStartFamilyCheckout}
            className="px-6 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-purple-600/25 disabled:opacity-50"
          >
            <CreditCard className="w-4 h-4" />
            <span>
              {busy
                ? 'Creating Stripe Checkout...'
                : `Confirm & Pay $${liveSelection.totalMonthlyAmount.toFixed(2)}/mo`}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const MembershipStoreView: React.FC<{
  currentUser: UserProfile;
  familyAccountHolder?: UserProfile;
  allUsers?: UserProfile[];
  membershipConfigs: MembershipTierConfig[];
  stripePublishableKey?: string;
  onPurchaseMembership: (
    type: MembershipType,
    amount: number,
    frequencyLabel?: string,
    tierConfig?: MembershipTierConfig,
    stripeSessionId?: string,
    stripePriceId?: string
  ) => Promise<void> | void;
}> = ({
  currentUser,
  familyAccountHolder,
  allUsers,
  membershipConfigs,
  stripePublishableKey,
  onPurchaseMembership,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<MembershipCategoryKey | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<MembershipTierConfig | null>(null);
  const [familyBuilderTier, setFamilyBuilderTier] = useState<
    'Guardian' | 'Responder / Military Service Member' | null
  >(null);
  const [busyOptionId, setBusyOptionId] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [purchasedMemBanner, setPurchasedMemBanner] = useState<string | null>(null);

  const [checkoutModalState, setCheckoutModalState] = useState<{
    isOpen: boolean;
    title: string;
    subtitle: string;
    totalAmount: number;
    lineSummary: string[];
    sessionId?: string | null;
    clientSecret?: string | null;
    checkoutUrl?: string | null;
    stripeConfigured: boolean;
    finalType: MembershipType;
    option: MembershipPricingOption;
    plan: MembershipTierConfig;
  } | null>(null);

  // Exclude internal system tiers (Administrator, Trial Member & None), legacy un-synced duplicates, and hidden plans
  const visibleTiers = useMemo(
    () =>
      membershipConfigs.filter((cfg) => {
        const lower = cfg.type.trim().toLowerCase();
        if (lower === 'administrator' || lower === 'trial member' || lower === 'none') {
          return false;
        }
        if (lower === 'coach' && !cfg.syncedFromStripe) return false;
        if (
          !cfg.syncedFromStripe &&
          (cfg.type === 'Adult - Punch Card' ||
            cfg.type === 'Youth - Punch card' ||
            cfg.type === 'Day Pass')
        ) {
          return false;
        }
        return cfg.isAvailableInStore !== false;
      }),
    [membershipConfigs]
  );

  const dayPassTier = useMemo(
    () => visibleTiers.find((cfg) => cfg.type.toLowerCase().includes('day pass')) || null,
    [visibleTiers]
  );

  const dayPassOption = useMemo(
    () => (dayPassTier ? resolveMembershipPricingOptions(dayPassTier)[0] : null),
    [dayPassTier]
  );

  const getTiersForCategory = (cat: MembershipCategoryKey): MembershipTierConfig[] => {
    const matched = visibleTiers.filter((cfg) => {
      // Keep the primary Day Pass strictly in the dedicated Day Pass bar unless admin explicitly moved it into another category
      const isPrimaryDayPass =
        dayPassTier && (cfg.id || cfg.type) === (dayPassTier.id || dayPassTier.type);
      const effectiveCats = getEffectiveMembershipCategories(cfg);
      if (isPrimaryDayPass && cat === 'other' && effectiveCats.includes('other')) {
        return false;
      }
      return effectiveCats.includes(cat);
    });

    return [...matched].sort((a, b) => {
      const orderDiff = getTierRowSortOrder(a) - getTierRowSortOrder(b);
      if (orderDiff !== 0) return orderDiff;
      return a.type.localeCompare(b.type);
    });
  };

  const startMembershipCheckout = async (
    cfg: MembershipTierConfig,
    chosenOpt: MembershipPricingOption
  ) => {
    const finalType = normalizePurchasedMembershipType(cfg.type);
    const busyKey = `${cfg.id || cfg.type}-${chosenOpt.id}`;
    setBusyOptionId(busyKey);
    setCheckoutError(null);

    try {
      const checkout = await createStripeCheckoutSessionApi({
        kind: 'membership',
        uiMode: 'embedded',
        itemName: `${finalType} — ${chosenOpt.label}`,
        membershipType: finalType,
        frequencyLabel: chosenOpt.label,
        membershipAmount: Number(chosenOpt.amount) || 0,
        stripePriceId: chosenOpt.stripePriceId || cfg.stripePriceId,
        amount: chosenOpt.amount,
        interval: chosenOpt.interval,
        intervalCount: chosenOpt.intervalCount,
        imageUrl: cfg.imageUrl,
        stripeCustomerId: currentUser.stripeCustomerId,
        targetUserId: currentUser.id,
      });

      if (checkout.error) {
        setCheckoutError(checkout.error);
        return;
      }

      setCheckoutModalState({
        isOpen: true,
        title: cfg.type,
        subtitle: `${chosenOpt.label} · ${formatFrequencyPhrase(
          chosenOpt.interval,
          chosenOpt.intervalCount
        )}`,
        totalAmount: Number(chosenOpt.amount) || 0,
        lineSummary: [
          finalType,
          `$${Number(chosenOpt.amount).toFixed(2)} ${formatFrequencyPhrase(
            chosenOpt.interval,
            chosenOpt.intervalCount
          )}`,
        ],
        sessionId: checkout.sessionId || null,
        clientSecret: checkout.clientSecret,
        checkoutUrl: checkout.checkoutUrl,
        stripeConfigured: checkout.stripeConfigured,
        finalType,
        option: chosenOpt,
        plan: cfg,
      });
    } catch (err: any) {
      setCheckoutError(err?.message || 'Unable to start Stripe checkout.');
    } finally {
      setBusyOptionId(null);
    }
  };

  const activeCategoryTiers = selectedCategory ? getTiersForCategory(selectedCategory) : [];

  return (
    <div className="space-y-6 pb-12">
      {purchasedMemBanner && (
        <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 flex items-center gap-3 text-xs font-bold">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>
            Payment confirmed for <strong className="text-white">{purchasedMemBanner}</strong>. Your athlete profile membership has been updated.
          </span>
        </div>
      )}

      {checkoutError && (
        <div className="p-4 rounded-xl bg-red-600/15 border border-red-600/40 text-red-300 flex items-center justify-between gap-3 text-xs font-bold">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{checkoutError}</span>
          </div>
          <button
            type="button"
            onClick={() => setCheckoutError(null)}
            className="text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STEP 1: MEMBERSHIP CATEGORIES OVERVIEW */}
      {!checkoutModalState && !familyBuilderTier && !selectedCategory && !selectedPlan && (
        <>
          <div className="relative overflow-hidden bg-gradient-to-br from-zinc-950 via-zinc-900 to-blue-950/50 border border-zinc-800 rounded-2xl p-7 sm:p-10 text-center space-y-2 shadow-xl">
            <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wider text-white">
              MEMBERSHIP OPTIONS
            </h1>
            <p className="text-sm text-zinc-200 font-semibold">
              Choose how you want to train at West Texas Combatives.
            </p>
            <p className="text-xs text-zinc-400">
              For eligible subscriptions, membership access updates after Stripe confirms your payment.
            </p>
          </div>

          <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <span className="text-zinc-400">
              Select a category below to view eligible plans and Stripe billing options for your profile.
            </span>
            <span className="font-mono text-zinc-400 shrink-0">
              Current Plan:{' '}
              <strong className="text-white">{currentUser.membershipType}</strong>
            </span>
          </div>

          {/* Family Checkout Entry Banner */}
          <div className="bg-gradient-to-br from-purple-950/40 via-zinc-900 to-zinc-900 border border-purple-500/35 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-lg">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-purple-600/20 border border-purple-500/30 text-[10px] font-black uppercase tracking-wider text-purple-300">
                <Users className="w-3 h-3" />
                <span>One Purchase · Multiple Family Members</span>
              </div>
              <h2 className="text-base sm:text-lg font-black uppercase tracking-wide text-white">
                Family Membership Checkout
              </h2>
              <p className="text-xs text-zinc-300">
                Sign up multiple household members under one monthly checkout for <strong className="text-white">Family Guardian</strong> or <strong className="text-white">Family Responder / Military Service Member</strong>.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory(null);
                  setSelectedPlan(null);
                  setFamilyBuilderTier('Guardian');
                }}
                className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-purple-600/25 transition-colors"
              >
                Family Guardian
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory(null);
                  setSelectedPlan(null);
                  setFamilyBuilderTier('Responder / Military Service Member');
                }}
                className="px-4 py-2.5 rounded-xl bg-zinc-950 hover:bg-purple-600/25 border border-purple-500/40 text-purple-200 hover:text-white text-xs font-black uppercase tracking-wider transition-colors"
              >
                Family Responder / Military Service Member
              </button>
            </div>
          </div>

          {visibleTiers.length === 0 ? (
            <div className="p-8 text-center bg-zinc-900 border border-zinc-800 rounded-2xl text-xs text-zinc-400">
              No memberships are currently listed in the store. Please check with Academy Admin.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {(['guardian', 'enforcer', 'punch'] as MembershipCategoryKey[]).map((catKey) => {
                  const meta = MEMBERSHIP_CATEGORY_META[catKey];
                  const matchingPlans = getTiersForCategory(catKey);
                  const hasPlans = matchingPlans.length > 0;

                  return (
                    <div
                      key={catKey}
                      className="bg-zinc-900 border border-zinc-800 hover:border-blue-500/40 rounded-2xl p-6 flex flex-col justify-between gap-6 transition-all shadow-lg"
                    >
                      <div className="space-y-4 text-center">
                        <h2 className="text-xl font-black uppercase tracking-wider text-white">
                          {meta.title}
                        </h2>
                        <div className="space-y-1.5 text-xs text-zinc-300 leading-relaxed">
                          {meta.bullets.map((b, i) => (
                            <p key={i}>{b}</p>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2">
                        <button
                          type="button"
                          disabled={!hasPlans}
                          onClick={() => setSelectedCategory(catKey)}
                          className="w-full py-2.5 px-4 rounded-full border border-blue-500/50 bg-blue-600/10 hover:bg-blue-600 hover:border-blue-500 text-white text-xs font-bold tracking-wide flex items-center justify-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <span>View options</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        {!hasPlans && (
                          <div className="text-[10px] font-mono text-center text-zinc-500">
                            No visible plans in this category
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Bottom DAY PASS Bar (Image 3) */}
              {dayPassTier && dayPassOption && (
                <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
                  <div className="flex items-center gap-4">
                    {dayPassTier.imageUrl && (
                      <ProductThumbnail
                        imageUrl={dayPassTier.imageUrl}
                        name={dayPassTier.type}
                        category="Membership"
                        accentColor={dayPassTier.color}
                        className="w-14 h-14 rounded-xl shrink-0"
                      />
                    )}
                    <div>
                      <h3 className="text-lg font-black uppercase tracking-wider text-white">
                        DAY PASS
                      </h3>
                      <p className="text-xs text-zinc-400">
                        {dayPassTier.description || 'Single day of training'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={busyOptionId === `${dayPassTier.id || dayPassTier.type}-${dayPassOption.id}`}
                    onClick={() => startMembershipCheckout(dayPassTier, dayPassOption)}
                    className="px-6 py-2.5 rounded-full bg-blue-600 hover:bg-blue-500 text-white text-xs font-black tracking-wide shadow-lg shadow-blue-600/20 disabled:opacity-50 shrink-0"
                  >
                    {busyOptionId === `${dayPassTier.id || dayPassTier.type}-${dayPassOption.id}`
                      ? 'Opening Checkout...'
                      : `Buy Day Pass · $${Number(dayPassOption.amount).toFixed(2)}`}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* STEP 2: CATEGORY TIER OPTIONS LIST (Image 4) */}
      {!checkoutModalState && !familyBuilderTier && selectedCategory && !selectedPlan && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedCategory(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Back to Categories</span>
          </button>

          {(selectedCategory === 'guardian' || selectedCategory === 'responder') && (
            <div className="p-4 rounded-2xl bg-purple-600/15 border border-purple-500/40 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-black uppercase tracking-wider text-purple-200">
                  Registering Multiple Family Members?
                </div>
                <div className="text-xs text-zinc-300">
                  Use Family Checkout to combine multiple household members in one purchase with family ladder pricing.
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setFamilyBuilderTier(
                    selectedCategory === 'responder'
                      ? 'Responder / Military Service Member'
                      : 'Guardian'
                  )
                }
                className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {selectedCategory === 'responder'
                    ? 'Family Responder Checkout'
                    : 'Family Guardian Checkout'}
                </span>
              </button>
            </div>
          )}

          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg sm:text-xl font-black uppercase tracking-wider text-white">
                {MEMBERSHIP_CATEGORY_META[selectedCategory].heading}
              </h2>
              <span className="text-xs font-mono text-zinc-400">
                {activeCategoryTiers.length} plan{activeCategoryTiers.length === 1 ? '' : 's'}
              </span>
            </div>

            {activeCategoryTiers.length === 0 ? (
              <div className="py-8 text-center text-xs text-zinc-400">
                No plans are currently available under {MEMBERSHIP_CATEGORY_META[selectedCategory].title}.
              </div>
            ) : (
              <div className="divide-y divide-zinc-800 border-t border-zinc-800">
                {activeCategoryTiers.map((cfg) => {
                  const rowLabel = getDisplayTierRowLabel(cfg);
                  const opts = resolveMembershipPricingOptions(cfg);
                  const lowestPrice = Math.min(...opts.map((o) => Number(o.amount) || 0));
                  const isCurrentPlan =
                    normalizePurchasedMembershipType(currentUser.membershipType) ===
                    normalizePurchasedMembershipType(cfg.type);

                  return (
                    <button
                      key={cfg.id || cfg.type}
                      type="button"
                      onClick={() => setSelectedPlan(cfg)}
                      className="w-full py-4 px-2 flex items-center justify-between gap-4 text-left hover:bg-zinc-800/40 rounded-lg transition-colors group"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        {cfg.imageUrl && (
                          <ProductThumbnail
                            imageUrl={cfg.imageUrl}
                            name={cfg.type}
                            category="Membership"
                            accentColor={cfg.color}
                            className="w-11 h-11 rounded-lg shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm sm:text-base font-bold text-white group-hover:text-blue-300 transition-colors">
                              {rowLabel}
                            </span>
                            {isCurrentPlan && (
                              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-black uppercase">
                                Current Plan
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-zinc-400 truncate mt-0.5">
                            {rowLabel.toLowerCase() !== cfg.type.toLowerCase()
                              ? `${cfg.type} · From $${lowestPrice.toFixed(2)}`
                              : `From $${lowestPrice.toFixed(2)}`}
                          </div>
                        </div>
                      </div>

                      <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 3: PLAN BILLING FREQUENCY OPTIONS (Image 5) */}
      {!checkoutModalState && !familyBuilderTier && selectedPlan && (
        <div className="space-y-4 max-w-2xl">
          <button
            type="button"
            onClick={() => setSelectedPlan(null)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>
              Back to{' '}
              {selectedCategory ? MEMBERSHIP_CATEGORY_META[selectedCategory].heading : 'Options'}
            </span>
          </button>

          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5 shadow-xl">
            <div className="flex items-start gap-4">
              {selectedPlan.imageUrl && (
                <ProductThumbnail
                  imageUrl={selectedPlan.imageUrl}
                  name={selectedPlan.type}
                  category="Membership"
                  accentColor={selectedPlan.color}
                  className="w-16 h-16 rounded-xl shrink-0"
                />
              )}
              <div className="space-y-1">
                <h2 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">
                  {selectedPlan.type}
                </h2>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  {selectedPlan.description ||
                    DEFAULT_MEMBERSHIP_DESCRIPTIONS[selectedPlan.type] ||
                    'Select your preferred billing frequency below to open Stripe checkout.'}
                </p>
              </div>
            </div>

            <div className="space-y-3">
              {(() => {
                const eligibleFamTier = isFamilyDiscountTier(selectedPlan.type)
                  ? canonicalizeFamilyTierName(selectedPlan.type)
                  : null;
                const opts = resolveMembershipPricingOptions(selectedPlan);
                return (
                  <>
                    {eligibleFamTier && (
                      <div className="p-3.5 rounded-2xl bg-purple-600/15 border border-purple-500/35 flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-purple-200">
                          <strong className="font-black uppercase tracking-wider">Buying for multiple family members?</strong>{' '}
                          <span className="text-zinc-300">Single-member checkouts use standard pricing. Use Family Checkout for household ladder pricing.</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setFamilyBuilderTier(eligibleFamTier)}
                          className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5"
                        >
                          <Users className="w-3.5 h-3.5" />
                          <span>Open Family Checkout</span>
                        </button>
                      </div>
                    )}

                    {opts.map((opt) => {
                      const busyKey = `${selectedPlan.id || selectedPlan.type}-${opt.id}`;
                      const isBusy = busyOptionId === busyKey;
                      return (
                        <div
                          key={opt.id}
                          className="bg-zinc-950 border border-zinc-800 rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-white">
                              ${Number(opt.amount).toFixed(2)}
                            </span>
                            <span className="text-sm text-zinc-300">
                              {opt.label ? `${opt.label} · ` : ''}
                              {formatFrequencyPhrase(opt.interval, opt.intervalCount)}
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => startMembershipCheckout(selectedPlan, opt)}
                            className="px-4 py-2 rounded-full bg-zinc-900 hover:bg-blue-600 border border-zinc-700 hover:border-blue-500 text-zinc-200 hover:text-white text-xs font-bold inline-flex items-center gap-2 transition-all disabled:opacity-50"
                          >
                            <CreditCard className="w-3.5 h-3.5" />
                            <span>{isBusy ? 'Opening...' : 'Checkout'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* FAMILY MEMBERSHIP CHECKOUT BUILDER */}
      {!checkoutModalState && familyBuilderTier && (
        <FamilyCheckoutBuilder
          currentUser={familyAccountHolder || currentUser}
          allUsers={allUsers}
          membershipConfigs={membershipConfigs}
          initialTier={familyBuilderTier}
          stripePublishableKey={stripePublishableKey}
          onBack={() => setFamilyBuilderTier(null)}
          onCompleted={(msg) => {
            setFamilyBuilderTier(null);
            setSelectedCategory(null);
            setSelectedPlan(null);
            setPurchasedMemBanner(msg);
            setTimeout(() => setPurchasedMemBanner(null), 9000);
          }}
        />
      )}

      {/* STEP 4: INLINE EMBEDDED STRIPE CHECKOUT INSIDE PAGE FRAME */}
      {checkoutModalState && (
        <InlineStripeCheckout
          onBack={() => setCheckoutModalState(null)}
          backLabel={selectedPlan ? 'Back to Plan Options' : 'Back to Memberships'}
          title={checkoutModalState.title}
          subtitle={checkoutModalState.subtitle}
          totalAmount={checkoutModalState.totalAmount}
          lineSummary={checkoutModalState.lineSummary}
          sessionId={checkoutModalState.sessionId}
          clientSecret={checkoutModalState.clientSecret}
          publishableKey={stripePublishableKey}
          stripeConfigured={checkoutModalState.stripeConfigured}
          onPaymentComplete={async (verified) => {
            const verifiedAmt =
              typeof verified?.verifiedMembershipAmount === 'number'
                ? verified.verifiedMembershipAmount
                : checkoutModalState.option.amount;
            const verifiedFreq =
              verified?.verifiedFrequencyLabel || checkoutModalState.option.label;
            const verifiedPriceId =
              verified?.verifiedStripePriceId ||
              checkoutModalState.option.stripePriceId ||
              checkoutModalState.plan.stripePriceId;
            await onPurchaseMembership(
              checkoutModalState.finalType,
              verifiedAmt,
              verifiedFreq,
              checkoutModalState.plan,
              verified?.sessionId || checkoutModalState.sessionId || undefined,
              verifiedPriceId
            );
            setPurchasedMemBanner(
              `${checkoutModalState.finalType} (${verifiedFreq} · $${Number(verifiedAmt).toFixed(2)})`
            );
            setTimeout(() => setPurchasedMemBanner(null), 9000);
          }}
        />
      )}
    </div>
  );
};

const GEAR_STORE_TABS: Array<{ id: 'All' | GearCategory; label: string }> = [
  { id: 'All', label: 'All Items' },
  { id: 'Gi / Kimono', label: 'Gis' },
  { id: 'Rashguard', label: 'Rash Guards' },
  { id: 'Shorts', label: 'Fight Shorts' },
  { id: 'Spats', label: 'Spats' },
  { id: 'Accessories', label: 'Accessories' },
];

function resolveGearItemOptions(item: GearItem): {
  colors: string[];
  sizes: string[];
  variantOptions: GearVariantOption[];
} {
  const variantOptions = Array.isArray(item.variantOptions) ? item.variantOptions : [];
  const colorSet = new Map<string, string>();
  const sizeSet = new Map<string, string>();

  const pushColor = (val?: string) => {
    const clean = String(val || '').trim();
    if (clean && !colorSet.has(clean.toLowerCase())) {
      colorSet.set(clean.toLowerCase(), clean);
    }
  };
  const pushSize = (val?: string) => {
    const clean = String(val || '').trim();
    if (clean && !sizeSet.has(clean.toLowerCase())) {
      sizeSet.set(clean.toLowerCase(), clean);
    }
  };

  if (Array.isArray(item.colors)) item.colors.forEach(pushColor);
  if (Array.isArray(item.sizes)) item.sizes.forEach(pushSize);
  for (const v of variantOptions) {
    if (v.color) pushColor(v.color);
    if (v.size) pushSize(v.size);
  }

  if (sizeSet.size === 0) {
    const text = `${item.name} ${item.description || ''}`.toLowerCase();
    const isYouth = /\b(youth|kid|kids|child|children|junior|jr)\b/.test(text);
    if (item.category === 'Gi / Kimono') {
      (isYouth
        ? ['M0', 'M1', 'M2', 'M3', 'M4']
        : ['A0', 'A1', 'A1L', 'A2', 'A2L', 'A3', 'A4']
      ).forEach(pushSize);
    } else if (
      item.category === 'Rashguard' ||
      item.category === 'Shorts' ||
      item.category === 'Spats'
    ) {
      (isYouth
        ? ['YXS', 'YS', 'YM', 'YL', 'YXL']
        : ['XS', 'S', 'M', 'L', 'XL', 'XXL']
      ).forEach(pushSize);
    } else if (item.category === 'Accessories' && /\bbelt\b/.test(text)) {
      (isYouth ? ['M0', 'M1', 'M2', 'M3', 'M4'] : ['A0', 'A1', 'A2', 'A3', 'A4']).forEach(
        pushSize
      );
    }
  }

  return {
    colors: Array.from(colorSet.values()),
    sizes: Array.from(sizeSet.values()),
    variantOptions,
  };
}

export const GearStoreView: React.FC<{
  currentUser: UserProfile;
  familyAccountHolder?: UserProfile;
  allUsers?: UserProfile[];
  gearItems: GearItem[];
  membershipConfigs?: MembershipTierConfig[];
  initialTab?: 'All' | GearCategory | 'Memberships';
  stripePublishableKey?: string;
  onPurchaseGear: (txn: StripeTransaction) => void;
  onPurchaseMembership?: (
    type: MembershipType,
    amount: number,
    frequencyLabel?: string,
    tierConfig?: MembershipTierConfig,
    stripeSessionId?: string,
    stripePriceId?: string
  ) => Promise<void> | void;
  onRecountFamily?: (scopeUserIds?: string[]) => Promise<void> | void;
  onNavigateTab?: (tab: string) => void;
}> = ({
  currentUser,
  familyAccountHolder,
  allUsers = [],
  gearItems,
  membershipConfigs = [],
  initialTab = 'All',
  stripePublishableKey,
  onPurchaseGear,
  onPurchaseMembership,
}) => {
  const isStoreAdmin = currentUser.role === 'admin';
  const [activeCategory, setActiveCategory] = useState<'All' | GearCategory | 'Memberships'>(
    initialTab
  );
  useEffect(() => {
    setActiveCategory(initialTab);
  }, [initialTab]);

  // Admin-only Point of Sale (Custom One-Time Sale) modal & checkout state
  const [posModalOpen, setPosModalOpen] = useState(false);
  const [posSaleName, setPosSaleName] = useState('');
  const [posAmount, setPosAmount] = useState('1650');
  const [posMonths, setPosMonths] = useState(6);
  const [posDays, setPosDays] = useState(0);
  const [posMemberSearch, setPosMemberSearch] = useState('');
  const [posSelectedIds, setPosSelectedIds] = useState<string[]>([]);
  const [posBusy, setPosBusy] = useState(false);
  const [posError, setPosError] = useState<string | null>(null);
  const [posCheckoutState, setPosCheckoutState] = useState<{
    saleName: string;
    amount: number;
    startDate: string;
    expiryDate: string;
    durationLabel: string;
    coveredUsers: Array<{
      id: string;
      authUid?: string;
      name: string;
      email?: string;
      status?: string;
    }>;
    sessionId?: string | null;
    clientSecret?: string | null;
    stripeConfigured: boolean;
  } | null>(null);

  const posStartDate = useMemo(() => new Date().toISOString().slice(0, 10), [posModalOpen]);
  const posCalculatedExpiry = useMemo(
    () => computeCustomSaleExpiryDate(posStartDate, Math.max(0, posMonths), Math.max(0, posDays)),
    [posStartDate, posMonths, posDays]
  );
  const posDurationLabel = useMemo(() => {
    const parts: string[] = [];
    if (posMonths > 0) parts.push(`${posMonths} Month${posMonths === 1 ? '' : 's'}`);
    if (posDays > 0) parts.push(`${posDays} Day${posDays === 1 ? '' : 's'}`);
    return parts.join(', ') || '1 Day';
  }, [posMonths, posDays]);

  const posSelectableMembers = useMemo(() => {
    const q = posMemberSearch.trim().toLowerCase();
    return allUsers
      .filter((u) => (u.email || '').trim().toLowerCase() !== 'wtxcombatives@gmail.com')
      .filter((u) => {
        if (!q) return true;
        return (
          u.name.toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          String(u.membershipType || '').toLowerCase().includes(q)
        );
      });
  }, [allUsers, posMemberSearch]);

  const handleStartCustomPosCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isStoreAdmin) return;
    setPosError(null);

    const cleanName = posSaleName.trim();
    const numericAmount = Number(posAmount);
    if (!cleanName) {
      setPosError('Please enter a sale name (e.g. 6 Month Family Rate).');
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount < 0.5) {
      setPosError('Please enter a valid custom dollar amount ($0.50 or more).');
      return;
    }
    if (posMonths <= 0 && posDays <= 0) {
      setPosError('Please enter at least 1 month or 1 day of coverage.');
      return;
    }
    if (posSelectedIds.length === 0) {
      setPosError('Select at least one customer / covered member.');
      return;
    }

    const coveredUsers = allUsers
      .filter((u) => posSelectedIds.includes(u.id))
      .filter((u) => (u.email || '').trim().toLowerCase() !== 'wtxcombatives@gmail.com')
      .map((u) => ({
        id: u.id,
        authUid: u.authUid,
        name: u.name,
        email: u.email,
        status: u.status,
      }));

    if (coveredUsers.length === 0) {
      setPosError('Select at least one eligible member.');
      return;
    }

    const primaryCustomer = coveredUsers[0];
    setPosBusy(true);
    try {
      const res = await createCustomSaleCheckoutApi({
        saleName: cleanName,
        exactAmount: Number(numericAmount.toFixed(2)),
        primaryUserId: primaryCustomer.id,
        customerEmail: primaryCustomer.email || undefined,
        customerName: coveredUsers.map((u) => u.name).join(', ').slice(0, 120),
        durationLabel: posDurationLabel,
        expiryDate: posCalculatedExpiry,
        coveredUserIds: coveredUsers.map((u) => u.id),
        coveredMemberNames: coveredUsers.map((u) => u.name),
        uiMode: 'embedded',
      });

      if (res.error && res.stripeConfigured) {
        setPosError(res.error);
        return;
      }

      if (res.stripeConfigured && !res.clientSecret && res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
        return;
      }

      setPosModalOpen(false);
      setPosCheckoutState({
        saleName: cleanName,
        amount: Number(numericAmount.toFixed(2)),
        startDate: res.startDate || posStartDate,
        expiryDate: res.expiryDate || posCalculatedExpiry,
        durationLabel: posDurationLabel,
        coveredUsers,
        sessionId: res.sessionId || null,
        clientSecret: res.clientSecret || null,
        stripeConfigured: res.stripeConfigured,
      });
    } catch (err: any) {
      setPosError(err?.message || 'Unable to start Point of Sale checkout.');
    } finally {
      setPosBusy(false);
    }
  };

  // Gear item options modal state
  const [selectedGearForModal, setSelectedGearForModal] = useState<GearItem | null>(null);
  const [modalColor, setModalColor] = useState('');
  const [modalSize, setModalSize] = useState('');
  const [modalVariantId, setModalVariantId] = useState('');
  const [modalQty, setModalQty] = useState(1);

  // Membership tab browse state
  const [selectedMemCategory, setSelectedMemCategory] = useState<MembershipCategoryKey | null>(null);
  const [selectedMemPlan, setSelectedMemPlan] = useState<MembershipTierConfig | null>(null);
  const [familyMemBuilderTier, setFamilyMemBuilderTier] = useState<
    'Guardian' | 'Responder / Military Service Member' | null
  >(null);
  const [busyMemOptionId, setBusyMemOptionId] = useState<string | null>(null);

  // Unified Online Store cart & checkout state
  const [cart, setCart] = useState<GearCartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [cartAddedToast, setCartAddedToast] = useState<string | null>(null);
  const [orderCompletedBanner, setOrderCompletedBanner] = useState<string | null>(null);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  const [storeCheckoutState, setStoreCheckoutState] = useState<{
    isOpen: boolean;
    itemsSnapshot: GearCartItem[];
    totalAmount: number;
    sessionId?: string | null;
    clientSecret?: string | null;
    checkoutUrl?: string | null;
    stripeConfigured: boolean;
    clearCartOnComplete: boolean;
  } | null>(null);

  // Gear catalog (Strictly Gear & Accessories — memberships are NEVER listed on All Items)
  const visibleGear = useMemo(
    () => gearItems.filter((g) => g.isActive !== false),
    [gearItems]
  );

  const filteredGear = useMemo(() => {
    if (activeCategory === 'Memberships') return [];
    if (activeCategory === 'All') return visibleGear;
    return visibleGear.filter((g) => g.category === activeCategory);
  }, [visibleGear, activeCategory]);

  // Membership catalog (Shown ONLY under the top Memberships tab)
  const visibleMembershipTiers = useMemo(
    () =>
      membershipConfigs.filter((cfg) => {
        const lower = cfg.type.trim().toLowerCase();
        if (lower === 'administrator' || lower === 'trial member' || lower === 'none') {
          return false;
        }
        if (lower === 'coach' && !cfg.syncedFromStripe) return false;
        if (
          !cfg.syncedFromStripe &&
          (cfg.type === 'Adult - Punch Card' ||
            cfg.type === 'Youth - Punch card' ||
            cfg.type === 'Day Pass')
        ) {
          return false;
        }
        return cfg.isAvailableInStore !== false;
      }),
    [membershipConfigs]
  );

  const dayPassTier = useMemo(
    () => visibleMembershipTiers.find((cfg) => cfg.type.toLowerCase().includes('day pass')) || null,
    [visibleMembershipTiers]
  );

  const dayPassOption = useMemo(
    () => (dayPassTier ? resolveMembershipPricingOptions(dayPassTier)[0] : null),
    [dayPassTier]
  );

  const getMembershipTiersForCategory = (cat: MembershipCategoryKey): MembershipTierConfig[] => {
    const matched = visibleMembershipTiers.filter((cfg) => {
      const isPrimaryDayPass =
        dayPassTier && (cfg.id || cfg.type) === (dayPassTier.id || dayPassTier.type);
      const effectiveCats = getEffectiveMembershipCategories(cfg);
      if (isPrimaryDayPass && cat === 'other' && effectiveCats.includes('other')) {
        return false;
      }
      return effectiveCats.includes(cat);
    });

    return [...matched].sort((a, b) => {
      const orderDiff = getTierRowSortOrder(a) - getTierRowSortOrder(b);
      if (orderDiff !== 0) return orderDiff;
      return a.type.localeCompare(b.type);
    });
  };

  const activeMemCategoryTiers = selectedMemCategory
    ? getMembershipTiersForCategory(selectedMemCategory)
    : [];

  const modalOptions = useMemo(
    () => (selectedGearForModal ? resolveGearItemOptions(selectedGearForModal) : null),
    [selectedGearForModal]
  );

  const activeModalVariant = useMemo(() => {
    if (!modalOptions || modalOptions.variantOptions.length === 0) return null;
    return (
      modalOptions.variantOptions.find((v) => v.id === modalVariantId) ||
      modalOptions.variantOptions.find(
        (v) =>
          (!v.size || v.size.toLowerCase() === modalSize.toLowerCase()) &&
          (!v.color || v.color.toLowerCase() === modalColor.toLowerCase())
      ) ||
      null
    );
  }, [modalOptions, modalVariantId, modalSize, modalColor]);

  const activeModalUnitPrice = activeModalVariant
    ? Number(activeModalVariant.price) || 0
    : Number(selectedGearForModal?.price) || 0;

  const cartItemCount = useMemo(
    () => cart.reduce((sum, line) => sum + line.quantity, 0),
    [cart]
  );

  const cartSubtotal = useMemo(
    () => cart.reduce((sum, line) => sum + line.price * line.quantity, 0),
    [cart]
  );

  const openItemPopup = (item: GearItem) => {
    const opts = resolveGearItemOptions(item);
    const firstVar = opts.variantOptions[0] || null;
    setSelectedGearForModal(item);
    setModalVariantId(firstVar?.id || '');
    setModalColor(firstVar?.color || opts.colors[0] || '');
    setModalSize(firstVar?.size || opts.sizes[0] || '');
    setModalQty(1);
  };

  const showCartToast = (message: string) => {
    setCartAddedToast(message);
    setTimeout(() => setCartAddedToast(null), 5000);
  };

  const handleAddGearToCart = () => {
    if (!selectedGearForModal) return;
    const chosenVariant = activeModalVariant;
    const chosenPrice = activeModalUnitPrice;
    const chosenStripePriceId = chosenVariant?.stripePriceId || selectedGearForModal.stripePriceId;
    const variantTag = chosenVariant && !modalSize && !modalColor ? chosenVariant.label : '';
    const effectiveSize = modalSize || chosenVariant?.size || variantTag;
    const effectiveColor = modalColor || chosenVariant?.color || '';
    const cartKey = `gear__${selectedGearForModal.id}__${effectiveColor}__${effectiveSize}__${chosenStripePriceId}`;

    setCart((prev) => {
      const existing = prev.find((c) => c.cartKey === cartKey);
      if (existing) {
        return prev.map((c) =>
          c.cartKey === cartKey
            ? { ...c, quantity: Math.min(99, c.quantity + modalQty) }
            : c
        );
      }
      return [
        ...prev,
        {
          cartKey,
          kind: 'gear',
          gearItemId: selectedGearForModal.id,
          name: selectedGearForModal.name,
          category: selectedGearForModal.category,
          price: chosenPrice,
          quantity: modalQty,
          selectedColor: effectiveColor,
          selectedSize: effectiveSize,
          imageUrl: selectedGearForModal.imageUrl,
          stripePriceId: chosenStripePriceId,
          stripeProductId: selectedGearForModal.stripeProductId,
        },
      ];
    });

    const variantLabel = [effectiveColor, effectiveSize].filter(Boolean).join(' · ');
    showCartToast(
      `Added ${modalQty}× ${selectedGearForModal.name}${variantLabel ? ` (${variantLabel})` : ''} to cart.`
    );
    setSelectedGearForModal(null);
  };

  const buildMembershipCartLine = (
    cfg: MembershipTierConfig,
    chosenOpt: MembershipPricingOption
  ): GearCartItem => {
    const finalType = normalizePurchasedMembershipType(cfg.type);
    const freqPhrase = formatFrequencyPhrase(chosenOpt.interval, chosenOpt.intervalCount);
    const freqSummary =
      chosenOpt.label && !chosenOpt.label.toLowerCase().includes(freqPhrase.toLowerCase())
        ? `${chosenOpt.label} (${freqPhrase})`
        : freqPhrase;

    return {
      cartKey: `membership__${cfg.id || cfg.type}__${chosenOpt.id}`,
      kind: 'membership',
      gearItemId: cfg.id || cfg.type,
      name: finalType,
      category: 'Membership',
      price: Number(chosenOpt.amount) || 0,
      quantity: 1,
      selectedColor: '',
      selectedSize: '',
      imageUrl: cfg.imageUrl || '',
      stripePriceId: chosenOpt.stripePriceId || cfg.stripePriceId || '',
      stripeProductId: cfg.stripeProductId || '',
      membershipType: finalType,
      frequencyLabel: freqSummary,
      billingInterval: chosenOpt.interval,
      intervalCount: chosenOpt.intervalCount || 1,
      tierConfig: cfg,
    };
  };

  const handleAddMembershipToCart = (
    cfg: MembershipTierConfig,
    chosenOpt: MembershipPricingOption
  ) => {
    const memLine = buildMembershipCartLine(cfg, chosenOpt);
    const hadMembership = cart.some((line) => line.kind === 'membership');
    setCart((prev) => [...prev.filter((line) => line.kind !== 'membership'), memLine]);
    showCartToast(
      hadMembership
        ? `Updated membership in cart to ${memLine.name} (${memLine.frequencyLabel}).`
        : `Added ${memLine.name} (${memLine.frequencyLabel}) to cart.`
    );
  };

  const updateCartQuantity = (cartKey: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) =>
          line.cartKey === cartKey
            ? { ...line, quantity: Math.max(0, Math.min(99, line.quantity + delta)) }
            : line
        )
        .filter((line) => line.quantity > 0)
    );
  };

  const launchStripeCheckoutForLines = async (
    snapshot: GearCartItem[],
    clearCartOnComplete: boolean
  ) => {
    if (snapshot.length === 0) return;
    setCheckoutError(null);

    const memLine = snapshot.find((line) => line.kind === 'membership');
    const gearLines = snapshot.filter((line) => line.kind !== 'membership');
    const checkoutKind: 'gear' | 'membership' | 'combined' =
      memLine && gearLines.length > 0
        ? 'combined'
        : memLine
        ? 'membership'
        : 'gear';
    const total = snapshot.reduce((sum, line) => sum + line.price * line.quantity, 0);

    const checkout = await createStripeCheckoutSessionApi({
      kind: checkoutKind,
      uiMode: 'embedded',
      stripeCustomerId: currentUser.stripeCustomerId,
      targetUserId: currentUser.id,
      ...(memLine
        ? {
            itemName: `${memLine.name}${memLine.frequencyLabel ? ` — ${memLine.frequencyLabel}` : ''}`,
            membershipType: memLine.membershipType || (memLine.name as MembershipType),
            frequencyLabel: memLine.frequencyLabel,
            membershipAmount: Number((memLine.price * memLine.quantity).toFixed(2)),
          }
        : {}),
      items: snapshot.map((line) => ({
        itemKind: line.kind === 'membership' ? 'membership' : 'gear',
        itemName:
          line.kind === 'membership'
            ? `${line.name}${line.frequencyLabel ? ` — ${line.frequencyLabel}` : ''}`
            : line.name,
        stripePriceId: line.stripePriceId,
        amount: line.price,
        quantity: line.quantity,
        interval: line.billingInterval || 'one_time',
        intervalCount: line.intervalCount || 1,
        selectedColor: line.selectedColor || undefined,
        selectedSize: line.selectedSize || undefined,
        imageUrl: line.imageUrl,
      })),
    });

    if (checkout.error) {
      setCheckoutError(checkout.error);
      return;
    }

    setIsCartOpen(false);
    setStoreCheckoutState({
      isOpen: true,
      itemsSnapshot: snapshot,
      totalAmount: total,
      sessionId: checkout.sessionId || null,
      clientSecret: checkout.clientSecret,
      checkoutUrl: checkout.checkoutUrl,
      stripeConfigured: checkout.stripeConfigured,
      clearCartOnComplete,
    });
  };

  const handleCompleteCartPurchase = async () => {
    if (cart.length === 0 || isCheckingOut) return;
    setIsCheckingOut(true);
    try {
      await launchStripeCheckoutForLines([...cart], true);
    } catch (err: any) {
      setCheckoutError(err?.message || 'Unable to start Stripe checkout.');
    } finally {
      setIsCheckingOut(false);
    }
  };

  const handleDirectMembershipCheckout = async (
    cfg: MembershipTierConfig,
    chosenOpt: MembershipPricingOption
  ) => {
    const busyKey = `${cfg.id || cfg.type}-${chosenOpt.id}`;
    setBusyMemOptionId(busyKey);
    try {
      const memLine = buildMembershipCartLine(cfg, chosenOpt);
      await launchStripeCheckoutForLines([memLine], false);
    } catch (err: any) {
      setCheckoutError(err?.message || 'Unable to start Stripe checkout.');
    } finally {
      setBusyMemOptionId(null);
    }
  };

  const checkoutMemLine = storeCheckoutState?.itemsSnapshot.find((l) => l.kind === 'membership');
  const checkoutGearLines =
    storeCheckoutState?.itemsSnapshot.filter((l) => l.kind !== 'membership') || [];

  return (
    <div className="space-y-6 pb-12">
      {!storeCheckoutState && !posCheckoutState && (
        <>
          {/* Header + Admin Point of Sale + Unified Cart Button */}
          <div className="wtx-hero bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 shrink-0">
                <ShoppingBag className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl font-black uppercase tracking-wide text-white">
                  WTX Combatives Online Store
                </h1>
                <p className="text-xs text-zinc-400">
                  Shop gear and accessories, or switch to the Memberships tab to combine a membership and gear in one Stripe checkout.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isStoreAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setPosError(null);
                    setPosModalOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-blue-600/20 transition-colors"
                >
                  <DollarSign className="w-4 h-4" />
                  <span>Point of Sale</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsCartOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-red-600/20 transition-colors"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>Cart ({cartItemCount})</span>
                {cartItemCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-black/30 font-mono tabular-nums">
                    ${cartSubtotal.toFixed(2)}
                  </span>
                )}
              </button>
            </div>
          </div>

          <div className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-200/90 text-xs flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>
              Some items are not held in stock and will require shipping. Customers will be notified of estimated delivery, and all items are shipped to the gym.
            </span>
          </div>

          {/* Top Category Tabs (Gear Categories + Memberships Tab) */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {GEAR_STORE_TABS.map((tab) => {
              const count =
                tab.id === 'All'
                  ? visibleGear.length
                  : visibleGear.filter((g) => g.category === tab.id).length;
              const active = activeCategory === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveCategory(tab.id);
                    setSelectedMemCategory(null);
                    setSelectedMemPlan(null);
                    setFamilyMemBuilderTier(null);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border whitespace-nowrap flex items-center gap-2 transition-colors ${
                    active
                      ? 'bg-red-600 text-white border-red-500 shadow'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                      active ? 'bg-black/25 text-white' : 'bg-zinc-950 text-zinc-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => {
                setActiveCategory('Memberships');
                setSelectedMemCategory(null);
                setSelectedMemPlan(null);
                setFamilyMemBuilderTier(null);
              }}
              className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider border whitespace-nowrap flex items-center gap-2 transition-colors ${
                activeCategory === 'Memberships'
                  ? 'bg-red-600 text-white border-red-500 shadow'
                  : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white'
              }`}
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Memberships</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-mono ${
                  activeCategory === 'Memberships'
                    ? 'bg-black/25 text-white'
                    : 'bg-zinc-950 text-zinc-400'
                }`}
              >
                {visibleMembershipTiers.length}
              </span>
            </button>
          </div>
        </>
      )}

      {cartAddedToast && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{cartAddedToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black uppercase tracking-wider text-[11px]"
          >
            View Cart ({cartItemCount}) →
          </button>
        </div>
      )}

      {orderCompletedBanner && (
        <div className="p-4 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 flex items-center gap-3 text-xs font-bold">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          <span>{orderCompletedBanner}</span>
        </div>
      )}

      {checkoutError && (
        <div className="p-4 rounded-xl bg-red-600/15 border border-red-600/40 text-red-300 flex items-center justify-between gap-3 text-xs font-bold">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{checkoutError}</span>
          </div>
          <button
            type="button"
            onClick={() => setCheckoutError(null)}
            className="text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* STOREFRONT: GEAR & ACCESSORIES ONLY */}
      {!storeCheckoutState && !posCheckoutState && activeCategory !== 'Memberships' && (
        filteredGear.length === 0 ? (
          <div className="p-10 text-center bg-zinc-900 border border-zinc-800 rounded-2xl text-xs text-zinc-400">
            No gear items are currently listed in this category.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-5">
            {filteredGear.map((item) => {
              const opts = resolveGearItemOptions(item);
              return (
                <div
                  key={item.id}
                  onClick={() => openItemPopup(item)}
                  className="group bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-2xl p-3.5 flex flex-col justify-between gap-3 transition-all cursor-pointer"
                >
                  <div className="space-y-2.5">
                    <div className="relative">
                      <ProductThumbnail
                        imageUrl={item.imageUrl}
                        name={item.name}
                        category={item.category}
                        className="w-full aspect-square rounded-xl"
                      />
                    </div>

                    <div>
                      <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400">
                        {GEAR_STORE_TABS.find((t) => t.id === item.category)?.label || item.category}
                      </div>
                      <h3 className="text-sm font-black text-white leading-snug line-clamp-2 mt-0.5">
                        {item.name}
                      </h3>
                      {(opts.sizes.length > 0 || opts.colors.length > 0) && (
                        <div className="text-[10px] font-mono text-zinc-400 mt-1 truncate">
                          {opts.sizes.length > 0
                            ? `Sizes: ${opts.sizes.slice(0, 4).join(', ')}${opts.sizes.length > 4 ? '…' : ''}`
                            : ''}
                          {opts.sizes.length > 0 && opts.colors.length > 0 ? ' · ' : ''}
                          {opts.colors.length > 0 ? `${opts.colors.length} color${opts.colors.length === 1 ? '' : 's'}` : ''}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Price + Purchase button at the bottom */}
                  <div className="pt-2.5 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                    <span className="text-base sm:text-lg font-black font-mono tabular-nums text-white">
                      ${Number(item.price).toFixed(2)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openItemPopup(item);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-black uppercase tracking-wider transition-colors"
                    >
                      Purchase
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* MEMBERSHIPS TAB (ACCESSED STRICTLY FROM THE TOP TAB) */}
      {!storeCheckoutState && !posCheckoutState && activeCategory === 'Memberships' && (
        <div className="space-y-6">
          {/* FAMILY MEMBERSHIP CHECKOUT FLOW */}
          {familyMemBuilderTier && (
            <FamilyCheckoutBuilder
              currentUser={familyAccountHolder || currentUser}
              allUsers={allUsers}
              membershipConfigs={membershipConfigs}
              initialTier={familyMemBuilderTier}
              stripePublishableKey={stripePublishableKey}
              onBack={() => setFamilyMemBuilderTier(null)}
              onCompleted={(msg) => {
                setFamilyMemBuilderTier(null);
                setSelectedMemCategory(null);
                setSelectedMemPlan(null);
                setOrderCompletedBanner(
                  `Family membership confirmed: ${msg}. All selected member profiles have been updated.`
                );
                setTimeout(() => setOrderCompletedBanner(null), 10000);
              }}
            />
          )}

          {/* STEP 1: MEMBERSHIP CATEGORIES OVERVIEW */}
          {!familyMemBuilderTier && !selectedMemCategory && !selectedMemPlan && (
            <>
              <div className="relative overflow-hidden bg-gradient-to-br from-zinc-950 via-zinc-900 to-blue-950/50 border border-zinc-800 rounded-2xl p-7 sm:p-10 text-center space-y-2 shadow-xl">
                <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-wider text-white">
                  MEMBERSHIP OPTIONS
                </h2>
                <p className="text-sm text-zinc-200 font-semibold">
                  Choose how you want to train at West Texas Combatives.
                </p>
                <p className="text-xs text-zinc-400">
                  Add a membership to your cart to purchase alongside gear, or check out directly.
                </p>
              </div>

              <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <span className="text-zinc-400">
                  Select a category below to view eligible plans and Stripe billing options for your profile.
                </span>
                <span className="font-mono text-zinc-400 shrink-0">
                  Current Plan:{' '}
                  <strong className="text-white">{currentUser.membershipType}</strong>
                </span>
              </div>

              {/* Family Checkout Entry Banner */}
              <div className="bg-gradient-to-br from-purple-950/40 via-zinc-900 to-zinc-900 border border-purple-500/35 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 shadow-lg">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-purple-600/20 border border-purple-500/30 text-[10px] font-black uppercase tracking-wider text-purple-300">
                    <Users className="w-3 h-3" />
                    <span>One Purchase · Multiple Family Members</span>
                  </div>
                  <h3 className="text-base sm:text-lg font-black uppercase tracking-wide text-white">
                    Family Membership Checkout
                  </h3>
                  <p className="text-xs text-zinc-300">
                    Sign up your household under one monthly Stripe subscription for <strong className="text-white">Family Guardian</strong> or <strong className="text-white">Family Responder / Military Service Member</strong>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMemCategory(null);
                      setSelectedMemPlan(null);
                      setFamilyMemBuilderTier('Guardian');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-purple-600/25 transition-colors"
                  >
                    Family Guardian
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMemCategory(null);
                      setSelectedMemPlan(null);
                      setFamilyMemBuilderTier('Responder / Military Service Member');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-zinc-950 hover:bg-purple-600/25 border border-purple-500/40 text-purple-200 hover:text-white text-xs font-black uppercase tracking-wider transition-colors"
                  >
                    Family Responder / Military Service Member
                  </button>
                </div>
              </div>

              {visibleMembershipTiers.length === 0 ? (
                <div className="p-8 text-center bg-zinc-900 border border-zinc-800 rounded-2xl text-xs text-zinc-400">
                  No memberships are currently listed in the store. Please check with Academy Admin.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                    {(['guardian', 'enforcer', 'punch'] as MembershipCategoryKey[]).map(
                      (catKey) => {
                        const meta = MEMBERSHIP_CATEGORY_META[catKey];
                        const matchingPlans = getMembershipTiersForCategory(catKey);
                        const hasPlans = matchingPlans.length > 0;

                        return (
                          <div
                            key={catKey}
                            className="bg-zinc-900 border border-zinc-800 hover:border-blue-500/40 rounded-2xl p-6 flex flex-col justify-between gap-6 transition-all shadow-lg"
                          >
                            <div className="space-y-4 text-center">
                              <h3 className="text-xl font-black uppercase tracking-wider text-white">
                                {meta.title}
                              </h3>
                              <div className="space-y-1.5 text-xs text-zinc-300 leading-relaxed">
                                {meta.bullets.map((b, i) => (
                                  <p key={i}>{b}</p>
                                ))}
                              </div>
                            </div>

                            <div className="space-y-2">
                              <button
                                type="button"
                                disabled={!hasPlans}
                                onClick={() => setSelectedMemCategory(catKey)}
                                className="w-full py-2.5 px-4 rounded-full border border-blue-500/50 bg-blue-600/10 hover:bg-blue-600 hover:border-blue-500 text-white text-xs font-bold tracking-wide flex items-center justify-center gap-2 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                              >
                                <span>View options</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                              {!hasPlans && (
                                <div className="text-[10px] font-mono text-center text-zinc-500">
                                  No visible plans in this category
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      }
                    )}
                  </div>

                  {/* Bottom DAY PASS Bar */}
                  {dayPassTier && dayPassOption && (
                    <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-lg">
                      <div className="flex items-center gap-4">
                        {dayPassTier.imageUrl && (
                          <ProductThumbnail
                            imageUrl={dayPassTier.imageUrl}
                            name={dayPassTier.type}
                            category="Membership"
                            accentColor={dayPassTier.color}
                            className="w-14 h-14 rounded-xl shrink-0"
                          />
                        )}
                        <div>
                          <h3 className="text-lg font-black uppercase tracking-wider text-white">
                            DAY PASS
                          </h3>
                          <p className="text-xs text-zinc-400">
                            {dayPassTier.description || 'Single day of training'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAddMembershipToCart(dayPassTier, dayPassOption)}
                          className="px-4 py-2.5 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-black tracking-wide inline-flex items-center gap-1.5 shadow-lg shadow-red-600/20"
                        >
                          <ShoppingCart className="w-3.5 h-3.5" />
                          <span>Add to Cart · ${Number(dayPassOption.amount).toFixed(2)}</span>
                        </button>
                        <button
                          type="button"
                          disabled={
                            busyMemOptionId ===
                            `${dayPassTier.id || dayPassTier.type}-${dayPassOption.id}`
                          }
                          onClick={() => handleDirectMembershipCheckout(dayPassTier, dayPassOption)}
                          className="px-5 py-2.5 rounded-full bg-zinc-950 hover:bg-blue-600 border border-zinc-700 hover:border-blue-500 text-zinc-200 hover:text-white text-xs font-bold tracking-wide disabled:opacity-50 transition-colors"
                        >
                          {busyMemOptionId ===
                          `${dayPassTier.id || dayPassTier.type}-${dayPassOption.id}`
                            ? 'Opening Checkout...'
                            : 'Buy Now'}
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* STEP 2: CATEGORY TIER OPTIONS LIST */}
          {!familyMemBuilderTier && selectedMemCategory && !selectedMemPlan && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={() => setSelectedMemCategory(null)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Back to Categories</span>
              </button>

              {(selectedMemCategory === 'guardian' || selectedMemCategory === 'responder') && (
                <div className="p-4 rounded-2xl bg-purple-600/15 border border-purple-500/40 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs font-black uppercase tracking-wider text-purple-200">
                      Registering Multiple Family Members?
                    </div>
                    <div className="text-xs text-zinc-300">
                      Use Family Checkout to combine multiple household members in one purchase with family ladder pricing.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFamilyMemBuilderTier(
                        selectedMemCategory === 'responder'
                          ? 'Responder / Military Service Member'
                          : 'Guardian'
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-2"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>
                      {selectedMemCategory === 'responder'
                        ? 'Family Responder Checkout'
                        : 'Family Guardian Checkout'}
                    </span>
                  </button>
                </div>
              )}

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg sm:text-xl font-black uppercase tracking-wider text-white">
                    {MEMBERSHIP_CATEGORY_META[selectedMemCategory].heading}
                  </h2>
                  <span className="text-xs font-mono text-zinc-400">
                    {activeMemCategoryTiers.length} plan
                    {activeMemCategoryTiers.length === 1 ? '' : 's'}
                  </span>
                </div>

                {activeMemCategoryTiers.length === 0 ? (
                  <div className="py-8 text-center text-xs text-zinc-400">
                    No plans are currently available under{' '}
                    {MEMBERSHIP_CATEGORY_META[selectedMemCategory].title}.
                  </div>
                ) : (
                  <div className="divide-y divide-zinc-800 border-t border-zinc-800">
                    {activeMemCategoryTiers.map((cfg) => {
                      const rowLabel = getDisplayTierRowLabel(cfg);
                      const opts = resolveMembershipPricingOptions(cfg);
                      const lowestPrice = Math.min(...opts.map((o) => Number(o.amount) || 0));
                      const isCurrentPlan =
                        normalizePurchasedMembershipType(currentUser.membershipType) ===
                        normalizePurchasedMembershipType(cfg.type);

                      return (
                        <button
                          key={cfg.id || cfg.type}
                          type="button"
                          onClick={() => setSelectedMemPlan(cfg)}
                          className="w-full py-4 px-2 flex items-center justify-between gap-4 text-left hover:bg-zinc-800/40 rounded-lg transition-colors group"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            {cfg.imageUrl && (
                              <ProductThumbnail
                                imageUrl={cfg.imageUrl}
                                name={cfg.type}
                                category="Membership"
                                accentColor={cfg.color}
                                className="w-11 h-11 rounded-lg shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm sm:text-base font-bold text-white group-hover:text-blue-300 transition-colors">
                                  {rowLabel}
                                </span>
                                {isCurrentPlan && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-black uppercase">
                                    Current Plan
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-zinc-400 truncate mt-0.5">
                                {rowLabel.toLowerCase() !== cfg.type.toLowerCase()
                                  ? `${cfg.type} · From $${lowestPrice.toFixed(2)}`
                                  : `From $${lowestPrice.toFixed(2)}`}
                              </div>
                            </div>
                          </div>

                          <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: PLAN BILLING FREQUENCY OPTIONS (Add to Cart or Checkout Now) */}
          {!familyMemBuilderTier && selectedMemPlan && (
            <div className="space-y-4 max-w-2xl">
              <button
                type="button"
                onClick={() => setSelectedMemPlan(null)}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>
                  Back to{' '}
                  {selectedMemCategory
                    ? MEMBERSHIP_CATEGORY_META[selectedMemCategory].heading
                    : 'Options'}
                </span>
              </button>

              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5 shadow-xl">
                <div className="flex items-start gap-4">
                  {selectedMemPlan.imageUrl && (
                    <ProductThumbnail
                      imageUrl={selectedMemPlan.imageUrl}
                      name={selectedMemPlan.type}
                      category="Membership"
                      accentColor={selectedMemPlan.color}
                      className="w-16 h-16 rounded-xl shrink-0"
                    />
                  )}
                  <div className="space-y-1">
                    <h2 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">
                      {selectedMemPlan.type}
                    </h2>
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                      {selectedMemPlan.description ||
                        DEFAULT_MEMBERSHIP_DESCRIPTIONS[selectedMemPlan.type] ||
                        'Add this plan to your cart to purchase alongside gear, or check out directly.'}
                    </p>
                  </div>
                </div>

                <div className="space-y-3">
                  {(() => {
                    const eligibleFamTier = isFamilyDiscountTier(selectedMemPlan.type)
                      ? canonicalizeFamilyTierName(selectedMemPlan.type)
                      : null;
                    const opts = resolveMembershipPricingOptions(selectedMemPlan);
                    return (
                      <>
                        {eligibleFamTier && (
                          <div className="p-3.5 rounded-2xl bg-purple-600/15 border border-purple-500/35 flex flex-wrap items-center justify-between gap-3">
                            <div className="text-xs text-purple-200">
                              <strong className="font-black uppercase tracking-wider">Buying for multiple family members?</strong>{' '}
                              <span className="text-zinc-300">Single-member checkouts use standard pricing. Use Family Checkout for household ladder pricing.</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setFamilyMemBuilderTier(eligibleFamTier)}
                              className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5"
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>Open Family Checkout</span>
                            </button>
                          </div>
                        )}

                        {opts.map((opt) => {
                          const busyKey = `${selectedMemPlan.id || selectedMemPlan.type}-${opt.id}`;
                          const isBusy = busyMemOptionId === busyKey;
                          const inCart = cart.some(
                            (line) =>
                              line.cartKey ===
                              `membership__${selectedMemPlan.id || selectedMemPlan.type}__${opt.id}`
                          );
                          return (
                            <div
                              key={opt.id}
                              className="bg-zinc-950 border border-zinc-800 rounded-2xl px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div className="flex flex-wrap items-baseline gap-2">
                                <span className="text-lg sm:text-xl font-black font-mono tabular-nums text-white">
                                  ${Number(opt.amount).toFixed(2)}
                                </span>
                                <span className="text-sm text-zinc-300">
                                  {opt.label ? `${opt.label} · ` : ''}
                                  {formatFrequencyPhrase(opt.interval, opt.intervalCount)}
                                </span>
                              </div>

                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleAddMembershipToCart(selectedMemPlan, opt)}
                                  className={`px-4 py-2 rounded-full text-xs font-black inline-flex items-center gap-1.5 transition-all ${
                                    inCart
                                      ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-300'
                                      : 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/20'
                                  }`}
                                >
                                  <ShoppingCart className="w-3.5 h-3.5" />
                                  <span>{inCart ? 'In Cart' : 'Add to Cart'}</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleDirectMembershipCheckout(selectedMemPlan, opt)}
                                  className="px-4 py-2 rounded-full bg-zinc-900 hover:bg-blue-600 border border-zinc-700 hover:border-blue-500 text-zinc-200 hover:text-white text-xs font-bold inline-flex items-center gap-2 transition-all disabled:opacity-50"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>{isBusy ? 'Opening...' : 'Checkout'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ITEM OPTIONS POPUP MODAL (Size, Color, Stripe Variant Options, Quantity -> Add to Cart) */}
      {selectedGearForModal && modalOptions && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-5 sm:p-6 relative shadow-2xl space-y-5 my-6 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setSelectedGearForModal(null)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
              aria-label="Close item options"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex flex-col sm:flex-row gap-4 pr-8">
              <ProductThumbnail
                imageUrl={selectedGearForModal.imageUrl}
                name={selectedGearForModal.name}
                category={selectedGearForModal.category}
                className="w-28 h-28 sm:w-32 sm:h-32 rounded-xl shrink-0"
              />
              <div className="space-y-1.5">
                <span className="inline-block px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[10px] font-mono uppercase text-amber-400">
                  {GEAR_STORE_TABS.find((t) => t.id === selectedGearForModal.category)?.label ||
                    selectedGearForModal.category}
                </span>
                <h2 className="text-lg font-black text-white leading-snug">
                  {selectedGearForModal.name}
                </h2>
                <div className="flex items-baseline gap-3">
                  <span className="text-xl font-black font-mono tabular-nums text-emerald-400">
                    ${activeModalUnitPrice.toFixed(2)}
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400">
                    {selectedGearForModal.stock > 0
                      ? `${selectedGearForModal.stock} in stock`
                      : 'Ordered & shipped to gym'}
                  </span>
                </div>
                {selectedGearForModal.description && (
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {selectedGearForModal.description}
                  </p>
                )}
              </div>
            </div>

            {/* Stripe Multi-Price Variant Selector */}
            {modalOptions.variantOptions.length > 1 && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase text-zinc-400">
                  Select Option:{' '}
                  <strong className="text-white">
                    {activeModalVariant?.label || modalOptions.variantOptions[0].label}
                  </strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  {modalOptions.variantOptions.map((v) => {
                    const active = activeModalVariant?.id === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setModalVariantId(v.id);
                          if (v.size) setModalSize(v.size);
                          if (v.color) setModalColor(v.color);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-red-600 text-white border-red-500 shadow'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {v.label} · ${Number(v.price).toFixed(2)}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Color Selector */}
            {modalOptions.colors.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase text-zinc-400">
                  Select Color: <strong className="text-white">{modalColor}</strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  {modalOptions.colors.map((c) => {
                    const active = modalColor === c;
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          setModalColor(c);
                          const matchedVar = modalOptions.variantOptions.find(
                            (v) =>
                              v.color?.toLowerCase() === c.toLowerCase() &&
                              (!v.size || !modalSize || v.size.toLowerCase() === modalSize.toLowerCase())
                          );
                          if (matchedVar) setModalVariantId(matchedVar.id);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-red-600 text-white border-red-500 shadow'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {c}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Size Selector */}
            {modalOptions.sizes.length > 0 && (
              <div className="space-y-2">
                <div className="text-[11px] font-mono uppercase text-zinc-400">
                  Select Size: <strong className="text-white">{modalSize}</strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  {modalOptions.sizes.map((s) => {
                    const active = modalSize === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        onClick={() => {
                          setModalSize(s);
                          const matchedVar = modalOptions.variantOptions.find(
                            (v) =>
                              v.size?.toLowerCase() === s.toLowerCase() &&
                              (!v.color || !modalColor || v.color.toLowerCase() === modalColor.toLowerCase())
                          );
                          if (matchedVar) setModalVariantId(matchedVar.id);
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-colors ${
                          active
                            ? 'bg-white text-zinc-950 border-white shadow'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {s}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quantity Stepper & Add to Cart */}
            <div className="pt-4 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono uppercase text-zinc-400 mr-1">Qty:</span>
                <button
                  type="button"
                  onClick={() => setModalQty((q) => Math.max(1, q - 1))}
                  className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white"
                  aria-label="Decrease quantity"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-black font-mono text-white">
                  {modalQty}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setModalQty((q) => Math.min(99, q + 1))
                  }
                  className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white"
                  aria-label="Increase quantity"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAddGearToCart}
                className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-red-600/20"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>
                  Add to Cart · ${(activeModalUnitPrice * modalQty).toFixed(2)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNIFIED ONLINE STORE SHOPPING CART DRAWER / MODAL */}
      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-xl w-full p-5 sm:p-6 relative shadow-2xl space-y-5 my-6 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-2.5">
                <ShoppingCart className="w-5 h-5 text-red-500" />
                <h2 className="text-lg font-black uppercase tracking-wide text-white">
                  Your Online Store Cart ({cartItemCount})
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
                aria-label="Close cart"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {cart.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <ShoppingBag className="w-10 h-10 text-zinc-600 mx-auto" />
                <p className="text-sm font-bold text-zinc-300">Your cart is empty.</p>
                <p className="text-xs text-zinc-500">
                  Add gear from the storefront or choose a plan under the Memberships tab.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-3 overflow-y-auto pr-1 flex-1">
                  {cart.map((line) => {
                    const isMembership = line.kind === 'membership';
                    return (
                      <div
                        key={line.cartKey}
                        className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 flex items-center gap-3.5"
                      >
                        <ProductThumbnail
                          imageUrl={line.imageUrl}
                          name={line.name}
                          category={line.category}
                          className="w-16 h-16 rounded-lg shrink-0"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="text-sm font-black text-white truncate">{line.name}</div>
                          <div className="flex flex-wrap gap-1.5 text-[10px] font-mono">
                            {isMembership && (
                              <span className="px-2 py-0.5 rounded bg-blue-600/20 border border-blue-500/30 text-blue-300 uppercase">
                                Membership
                              </span>
                            )}
                            {isMembership && line.frequencyLabel && (
                              <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                                {line.frequencyLabel}
                              </span>
                            )}
                            {!isMembership && line.selectedColor && (
                              <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                                {line.selectedColor}
                              </span>
                            )}
                            {!isMembership && line.selectedSize && (
                              <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-zinc-300">
                                Size {line.selectedSize}
                              </span>
                            )}
                            {!isMembership && (
                              <span className="text-zinc-400 py-0.5">
                                ${line.price.toFixed(2)} each
                              </span>
                            )}
                          </div>
                        </div>

                        {!isMembership ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(line.cartKey, -1)}
                              className="p-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white"
                              aria-label="Decrease quantity"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center text-xs font-mono font-bold text-white">
                              {line.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQuantity(line.cartKey, 1)}
                              className="p-1 rounded bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white"
                              aria-label="Increase quantity"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-[10px] font-mono uppercase text-zinc-500 shrink-0 px-1">
                            Qty 1
                          </span>
                        )}

                        <div className="text-right shrink-0 space-y-1">
                          <div className="text-sm font-black font-mono tabular-nums text-white">
                            ${(line.price * line.quantity).toFixed(2)}
                          </div>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(line.cartKey, -line.quantity)}
                            className="text-zinc-500 hover:text-red-400 p-1"
                            aria-label="Remove item"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="pt-4 border-t border-zinc-800 space-y-3">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-bold text-zinc-300">
                      Subtotal ({cartItemCount} item{cartItemCount === 1 ? '' : 's'})
                    </span>
                    <span className="text-xl font-black font-mono tabular-nums text-white">
                      ${cartSubtotal.toFixed(2)}
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={isCheckingOut}
                    onClick={handleCompleteCartPurchase}
                    className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg shadow-red-600/25 disabled:opacity-50"
                  >
                    <CreditCard className="w-4 h-4" />
                    <span>
                      {isCheckingOut ? 'Opening Stripe Checkout...' : 'Complete Purchase'}
                    </span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* INLINE EMBEDDED STRIPE CHECKOUT FOR GEAR, MEMBERSHIP, OR COMBINED ORDER */}
      {storeCheckoutState && (
        <InlineStripeCheckout
          onBack={() => setStoreCheckoutState(null)}
          backLabel="Back to Online Store"
          title={
            checkoutMemLine && checkoutGearLines.length > 0
              ? 'WTX Online Store Checkout'
              : checkoutMemLine
              ? checkoutMemLine.name
              : 'WTX Gear Order Checkout'
          }
          subtitle={
            checkoutMemLine && checkoutGearLines.length > 0
              ? `${checkoutMemLine.name} + ${checkoutGearLines.reduce((s, i) => s + i.quantity, 0)} gear item(s) · Pay securely with Stripe`
              : checkoutMemLine
              ? checkoutMemLine.frequencyLabel || 'Membership Payment'
              : `${checkoutGearLines.reduce((s, i) => s + i.quantity, 0)} item(s) · Pay securely with Stripe`
          }
          totalAmount={storeCheckoutState.totalAmount}
          lineSummary={storeCheckoutState.itemsSnapshot.map((line) => {
            if (line.kind === 'membership') {
              return `${line.name}${line.frequencyLabel ? ` (${line.frequencyLabel})` : ''} · $${line.price.toFixed(2)}`;
            }
            const parts = [line.selectedColor, line.selectedSize].filter(Boolean);
            return `${line.quantity}× ${line.name}${parts.length ? ` (${parts.join(' · ')})` : ''}`;
          })}
          sessionId={storeCheckoutState.sessionId}
          clientSecret={storeCheckoutState.clientSecret}
          publishableKey={stripePublishableKey}
          stripeConfigured={storeCheckoutState.stripeConfigured}
          onPaymentComplete={async (verified) => {
            const snapshot = storeCheckoutState.itemsSnapshot;
            const dateStr = new Date().toISOString().slice(0, 10);
            const verifiedSessionId =
              verified?.sessionId || storeCheckoutState.sessionId || undefined;

            const memLine = snapshot.find((l) => l.kind === 'membership');
            const gearLines = snapshot.filter((l) => l.kind !== 'membership');

            if (memLine && onPurchaseMembership) {
              const verifiedAmt =
                typeof verified?.verifiedMembershipAmount === 'number'
                  ? verified.verifiedMembershipAmount
                  : memLine.price;
              const verifiedFreq =
                verified?.verifiedFrequencyLabel || memLine.frequencyLabel;
              const verifiedPriceId =
                verified?.verifiedStripePriceId || memLine.stripePriceId;
              await onPurchaseMembership(
                memLine.membershipType || (memLine.name as MembershipType),
                verifiedAmt,
                verifiedFreq,
                memLine.tierConfig,
                verifiedSessionId,
                verifiedPriceId
              );
            }

            for (let i = 0; i < gearLines.length; i++) {
              const line = gearLines[i];
              const variantParts = [line.selectedColor, line.selectedSize].filter(Boolean);
              const qtyPrefix = line.quantity > 1 ? `${line.quantity}× ` : '';
              const detailsText =
                variantParts.length > 0
                  ? `${qtyPrefix}${line.name} (${variantParts.join(' / ')})`
                  : `${qtyPrefix}${line.name}`;

              onPurchaseGear({
                id: verifiedSessionId
                  ? `txn-${verifiedSessionId}-${i}`
                  : `txn-${Date.now()}-${i}`,
                type: 'Gear Sale',
                amount: Number((line.price * line.quantity).toFixed(2)),
                customerName: currentUser.name,
                date: dateStr,
                status: 'Succeeded',
                itemDetails: detailsText,
                ...(line.selectedColor ? { selectedColor: line.selectedColor } : {}),
                ...(line.selectedSize ? { selectedSize: line.selectedSize } : {}),
                ...(verifiedSessionId ? { stripeSessionId: verifiedSessionId } : {}),
              });
            }

            if (storeCheckoutState.clearCartOnComplete) {
              setCart([]);
            }

            const gearCount = gearLines.reduce((s, l) => s + l.quantity, 0);
            const summaryMessage =
              memLine && gearCount > 0
                ? `Order completed for ${memLine.name} and ${gearCount} gear item(s) ($${storeCheckoutState.totalAmount.toFixed(2)}). Your membership and receipts are updated.`
                : memLine
                ? `Payment confirmed for ${memLine.name}${memLine.frequencyLabel ? ` (${memLine.frequencyLabel})` : ''}. Your athlete profile membership has been updated.`
                : `Purchase completed for ${gearCount} gear item(s) ($${storeCheckoutState.totalAmount.toFixed(2)}). Recorded on your profile.`;

            setOrderCompletedBanner(summaryMessage);
            setTimeout(() => setOrderCompletedBanner(null), 9000);
          }}
        />
      )}

      {/* ADMIN-ONLY POINT OF SALE (CUSTOM ONE-TIME SALE) MODAL */}
      {isStoreAdmin && posModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-xl w-full p-6 relative shadow-2xl my-8 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setPosModalOpen(false)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
              aria-label="Close Point of Sale modal"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-5 pr-8">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-blue-600/20 border border-blue-500/30 text-[10px] font-black uppercase tracking-wider text-blue-300 mb-2">
                <DollarSign className="w-3 h-3" />
                <span>Admin Point of Sale</span>
              </div>
              <h3 className="text-xl font-black uppercase tracking-wide text-white">
                Custom One-Time Sale
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Charge an exact custom one-time dollar amount for any set duration and activate access across selected customer profiles. No family tier discounts apply to custom sales.
              </p>
            </div>

            {posError && (
              <div className="mb-4 p-3 rounded-xl bg-red-600/15 border border-red-500/40 text-xs font-bold text-red-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{posError}</span>
              </div>
            )}

            <form onSubmit={handleStartCustomPosCheckout} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                  Sale Name *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. 6 Month Family Rate"
                  value={posSaleName}
                  onChange={(e) => setPosSaleName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Custom Amount (USD) *
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-500">
                      $
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      min="0.50"
                      required
                      value={posAmount}
                      onChange={(e) => setPosAmount(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-7 pr-3 py-2.5 text-sm font-mono font-bold text-emerald-400 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Months
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="60"
                    value={posMonths}
                    onChange={(e) => setPosMonths(Math.max(0, parseInt(e.target.value || '0', 10) || 0))}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Days
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="365"
                    value={posDays}
                    onChange={(e) => setPosDays(Math.max(0, parseInt(e.target.value || '0', 10) || 0))}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm font-mono text-white focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <div className="text-[10px] font-mono uppercase text-zinc-500">Start Date</div>
                  <div className="font-mono font-bold text-white mt-0.5">{posStartDate}</div>
                </div>
                <div>
                  <div className="text-[10px] font-mono uppercase text-zinc-500">Calculated Expiry</div>
                  <div className="font-mono font-bold text-emerald-400 mt-0.5">
                    {posCalculatedExpiry} ({posDurationLabel})
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-blue-400" />
                    <span>Covered Customers ({posSelectedIds.length} selected) *</span>
                  </label>
                  {posSelectedIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPosSelectedIds([])}
                      className="text-[11px] font-bold text-zinc-400 hover:text-red-300"
                    >
                      Clear Selection
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search customers by name, email, or tier..."
                    value={posMemberSearch}
                    onChange={(e) => setPosMemberSearch(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-8 pr-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="max-h-48 overflow-y-auto space-y-1 bg-zinc-950 border border-zinc-800 rounded-xl p-2">
                  {posSelectableMembers.length === 0 ? (
                    <div className="py-4 text-center text-xs text-zinc-500">
                      No matching customers found.
                    </div>
                  ) : (
                    posSelectableMembers.map((u) => {
                      const selected = posSelectedIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() =>
                            setPosSelectedIds((prev) =>
                              prev.includes(u.id) ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                            )
                          }
                          className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 border transition-colors ${
                            selected
                              ? 'bg-blue-600/20 text-blue-200 border-blue-500/40 font-bold'
                              : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate">{u.name}</div>
                            <div className="text-[10px] text-zinc-400 truncate">
                              {u.email || 'No email'} · {u.membershipType}
                            </div>
                          </div>
                          <span className="font-mono shrink-0 text-[11px]">
                            {selected ? '✓ Selected' : '+ Select'}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setPosModalOpen(false)}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={posBusy}
                  className="px-6 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-blue-600/30 disabled:opacity-50"
                >
                  {posBusy ? 'Creating Checkout...' : 'Continue to Stripe Checkout'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* INLINE STRIPE CHECKOUT FOR POINT OF SALE (CUSTOM ONE-TIME SALE) */}
      {isStoreAdmin && posCheckoutState && (
        <InlineStripeCheckout
          onBack={() => setPosCheckoutState(null)}
          backLabel="Back to Online Store"
          title={posCheckoutState.saleName}
          subtitle={`Custom One-Time Sale · ${posCheckoutState.durationLabel} (Expires ${posCheckoutState.expiryDate})`}
          totalAmount={posCheckoutState.amount}
          lineSummary={[
            `Exact Amount: $${posCheckoutState.amount.toFixed(2)} (One-Time)`,
            `Duration: ${posCheckoutState.durationLabel}`,
            `Expires: ${posCheckoutState.expiryDate}`,
            ...posCheckoutState.coveredUsers.map((u) => `Covered: ${u.name}`),
          ]}
          sessionId={posCheckoutState.sessionId}
          clientSecret={posCheckoutState.clientSecret}
          publishableKey={stripePublishableKey}
          stripeConfigured={posCheckoutState.stripeConfigured}
          onPaymentComplete={async (verified) => {
            const sessionId =
              verified?.sessionId || posCheckoutState.sessionId || `cs_test_${Date.now()}`;

            let finalSaleName = posCheckoutState.saleName;
            let finalAmount = posCheckoutState.amount;
            let finalPaymentDate = posCheckoutState.startDate;
            let finalExpiryDate = posCheckoutState.expiryDate;
            let finalDurationLabel = posCheckoutState.durationLabel;

            if (posCheckoutState.stripeConfigured && sessionId && !sessionId.startsWith('cs_test_')) {
              const check = await checkCustomSaleSessionApi(sessionId);
              if (check.approved) {
                finalSaleName = check.saleName || finalSaleName;
                finalAmount =
                  typeof check.amountTotal === 'number' ? check.amountTotal : finalAmount;
                finalPaymentDate = check.paymentDate || finalPaymentDate;
                finalExpiryDate = check.expiryDate || finalExpiryDate;
                finalDurationLabel = check.durationLabel || finalDurationLabel;
              }
            }

            await applyVerifiedCustomSaleInDb({
              sessionId,
              saleName: finalSaleName,
              amount: finalAmount,
              paymentDate: finalPaymentDate,
              expiryDate: finalExpiryDate,
              durationLabel: finalDurationLabel,
              coveredUsers: posCheckoutState.coveredUsers,
            });

            setOrderCompletedBanner(
              `Custom sale "${finalSaleName}" ($${finalAmount.toFixed(2)}) completed for ${posCheckoutState.coveredUsers
                .map((u) => u.name)
                .join(', ')} · Access active through ${finalExpiryDate}.`
            );
            setTimeout(() => setOrderCompletedBanner(null), 10000);
          }}
        />
      )}
    </div>
  );
};
export { ProfileView } from './ProfileView';
