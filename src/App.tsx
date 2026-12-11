import React, { useState, useEffect, useMemo, useRef } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, testConnection, sanitizeFriendlyErrorMessage } from './firebase';
import {
  UserProfile,
  Technique,
  ClassSession,
  BeltRequirementItem,
  TrainingLog,
  Announcement,
  WaiverDocument,
  WaiverSignatureRecord,
  StripeTransaction,
  MembershipTierConfig,
  GearItem,
  MembershipType,
  MemberPermissions,
  PortalConfig,
  PortalIntegrationsConfig,
  PortalMenuId,
  VideoProgram,
  VideoCategoryItem,
  VideoTechniqueItem,
  VideoEntry,
  CurriculumProgram,
  BroadcastEmailRecord,
} from './types';
import { Lock, CheckCircle2, AlertTriangle, X } from 'lucide-react';
import {
  INITIAL_MEMBERSHIP_CONFIGS,
  INITIAL_REQUIREMENTS,
  INITIAL_WAIVERS,
  INITIAL_GEAR_ITEMS,
  INITIAL_TECHNIQUES,
} from './data/mockData';
import {
  applyVerifiedCustomSaleInDb,
  applyVerifiedFamilyMembershipInDb,
  checkCustomSaleSessionApi,
  checkStripeCheckoutSessionApi,
  clearLegacyClassesOnceForAdmin,
  createAnnouncementInDb,
  createClassSessionInDb,
  createCurriculumRequirementInDb,
  createGearItemInDb,
  createTechniqueInDb,
  createTrainingLogInDb,
  createTransactionInDb,
  createVideoCategoryInDb,
  createVideoEntryInDb,
  createVideoProgramInDb,
  createVideoTechniqueInDb,
  createWaiverInDb,
  DEFAULT_PORTAL_CONFIG,
  DEFAULT_PORTAL_INTEGRATIONS,
  deleteAllAnnouncementsInDb,
  deleteAllClassesInDb,
  deleteAnnouncementInDb,
  deleteClassSessionInDb,
  deleteCurriculumRequirementInDb,
  deleteGearItemInDb,
  deleteMemberInDb,
  deleteMembershipConfigInDb,
  deleteTechniqueInDb,
  deleteTransactionInDb,
  deleteVideoCategoryCascadeInDb,
  deleteVideoEntryInDb,
  deleteVideoProgramCascadeInDb,
  deleteVideoTechniqueCascadeInDb,
  deleteWaiverInDb,
  ensureStripeCustomerApi,
  ensureUserProfileOnLogin,
  isRealStripeCustomerId,
  markAthleteClassAttendanceInDb,
  purchaseMembershipInDb,
  recordKioskAttendanceInDb,
  recountAndPersistFamilyGroupsInDb,
  reloadCurrentAuthUser,
  sanitizeSafeImageUrl,
  saveCurriculumProgramInDb,
  savePortalConfigInDb,
  savePortalIntegrationsInDb,
  seedInitialAcademySheetsIfEmpty,
  setAthletesClassBookingsInDb,
  signOutAccount,
  signWaiverInDb,
  subscribeAllUsersForAdmin,
  subscribeBroadcastEmails,
  subscribeCollectionSheet,
  subscribeCurrentUser,
  subscribeGuardianAthletes,
  subscribeMemberAndGuardianWaiverSignatures,
  subscribePortalConfig,
  subscribePortalIntegrations,
  subscribeUserBeltProgress,
  subscribeUserBookings,
  syncRosterEmailsForAdminSession,
  toggleClassBookingInDb,
  toggleMemberBeltProgressInDb,
  updateAnnouncementInDb,
  updateClassSessionInDb,
  updateCurriculumRequirementInDb,
  updateGearItemInDb,
  updateMemberPrivatePhoneInDb,
  updateMemberProfileAdminInDb,
  updateMembershipConfigInDb,
  updateTechniqueInDb,
  updateUserSelfProfileInDb,
  updateVideoCategoryInDb,
  updateVideoEntryInDb,
  updateVideoProgramInDb,
  updateVideoTechniqueInDb,
  updateWaiverInDb,
} from './services/firestoreSheets';
import {
  approveSupabaseAthlete,
  deleteSupabaseAthlete,
  ensureSupabaseAthleteProfileOnLogin,
  fetchSupabaseAthletes,
  getSupabaseClient,
  isSupabaseConfigured,
  subscribeSupabaseAthletes,
  SupabaseUser,
  syncFirestoreRosterToSupabase,
  updateSupabaseAthlete,
} from './services/supabaseClient';
import { buildInitialVideoLibrarySeed } from './data/videoSeed';
import {
  buildInitialCurriculumPrograms,
  mergeCurriculumProgramsWithDefaults,
} from './data/curriculumSeed';
import { sanitizeVideoAccessGroups } from './utils/videoAccess';
import { sanitizeMembershipCategories } from './utils/membershipCategories';
import { isUserMenuAllowed, sanitizeAllowedMenus } from './utils/menuPermissions';
import { normalizeFamilyTier } from './utils/familyPricing';
import { LoginGateway } from './components/LoginGateway';
import { Sidebar } from './components/Sidebar';
import { Navbar } from './components/Navbar';
import { AcademyDashboard } from './components/AcademyDashboard';
import { TechniqueLibrary } from './components/TechniqueLibrary';
import { ScheduleView } from './components/ScheduleView';
import { BeltTracker } from './components/BeltTracker';
import { CurriculumView } from './components/CurriculumView';
import { AdminPanel, AdminMenuTab } from './components/AdminPanel';
import { BackendDataSheets } from './components/BackendDataSheets';
import { WaiverPortal, hasSignedCurrentWaiverVersion } from './components/WaiverPortal';
import {
  NewsView,
  FamilyView,
  MessagesView,
  GearStoreView,
  ProfileView,
} from './components/MemberExtras';
import { FirstTimeOnboardingModal } from './components/FirstTimeOnboardingModal';
import { CheckInLandingView } from './components/CheckInLandingView';
import { KioskView } from './components/KioskView';
import { OfflineIndicator } from './components/PWAInstallButton';

export default function App() {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [canShowOnboardingForUid, setCanShowOnboardingForUid] = useState<string | null>(null);
  const [previewUser, setPreviewUser] = useState<UserProfile | null>(null);
  const [activeDependentAthlete, setActiveDependentAthlete] = useState<UserProfile | null>(null);
  const [guardianAthletesState, setGuardianAthletesState] = useState<UserProfile[]>([]);
  const [authChecking, setAuthChecking] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [authReloadNonce, setAuthReloadNonce] = useState(0);
  const [authEngineActive, setAuthEngineActive] = useState<'firebase' | 'supabase'>('firebase');
  const [rosterSource, setRosterSource] = useState<'firebase' | 'supabase'>('firebase');
  const lastSupabaseUidRef = useRef<string | null>(null);
  const supabaseLoginInFlightRef = useRef<Promise<void> | null>(null);

  const [activeTab, setActiveTab] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      if (window.location.pathname === '/checkin') return 'checkin';
      if (window.location.pathname === '/kiosk') return 'kiosk';
    }
    return 'profile';
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isAddMemberOpen, setIsAddMemberOpen] = useState(false);

  const initialVideoSeed = useMemo(() => buildInitialVideoLibrarySeed(), []);
  const initialCurriculumSeed = useMemo(() => buildInitialCurriculumPrograms(), []);
  const [curriculumPrograms, setCurriculumPrograms] = useState<CurriculumProgram[]>(
    initialCurriculumSeed
  );
  const [techniques, setTechniques] = useState<Technique[]>(INITIAL_TECHNIQUES);
  const [bookmarkedTechIds, setBookmarkedTechIds] = useState<Record<string, boolean>>({});
  const [videoPrograms, setVideoPrograms] = useState<VideoProgram[]>(initialVideoSeed.programs);
  const [videoCategories, setVideoCategories] = useState<VideoCategoryItem[]>(
    initialVideoSeed.categories
  );
  const [videoTechniques, setVideoTechniques] = useState<VideoTechniqueItem[]>(
    initialVideoSeed.techniques
  );
  const [videoEntries, setVideoEntries] = useState<VideoEntry[]>(initialVideoSeed.videos);
  const [classes, setClasses] = useState<ClassSession[]>([]);
  const [bookedClassMap, setBookedClassMap] = useState<Record<string, boolean>>({});
  const [requirements, setRequirements] = useState<BeltRequirementItem[]>(INITIAL_REQUIREMENTS);
  const [beltProgressMap, setBeltProgressMap] = useState<Record<string, boolean>>({});
  const [logs, setLogs] = useState<TrainingLog[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [waivers, setWaivers] = useState<WaiverDocument[]>(INITIAL_WAIVERS);
  const [waiversLoaded, setWaiversLoaded] = useState(false);
  const [signatures, setSignatures] = useState<WaiverSignatureRecord[]>([]);
  const [signaturesLoaded, setSignaturesLoaded] = useState(false);
  const [autoOpenWaiver, setAutoOpenWaiver] = useState<WaiverDocument | null>(null);
  const hasTriggeredLoginWaiverRef = useRef(false);
  const [transactions, setTransactions] = useState<StripeTransaction[]>([]);
  const [broadcastEmails, setBroadcastEmails] = useState<BroadcastEmailRecord[]>([]);
  const [membershipConfigs, setMembershipConfigs] = useState<MembershipTierConfig[]>(
    INITIAL_MEMBERSHIP_CONFIGS
  );
  const [membershipConfigsLoaded, setMembershipConfigsLoaded] = useState(false);
  const [gearItems, setGearItems] = useState<GearItem[]>(INITIAL_GEAR_ITEMS);
  const [portalConfig, setPortalConfig] = useState<PortalConfig>(DEFAULT_PORTAL_CONFIG);
  const [portalIntegrations, setPortalIntegrations] = useState<PortalIntegrationsConfig>(
    DEFAULT_PORTAL_INTEGRATIONS
  );
  const [pendingStripeReturn, setPendingStripeReturn] = useState<{
    status: 'success' | 'cancelled';
    kind: string;
    sessionId?: string;
  } | null>(null);
  const [stripeReturnBanner, setStripeReturnBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const usersRef = useRef<UserProfile[]>([]);
  const membershipConfigsRef = useRef<MembershipTierConfig[]>(INITIAL_MEMBERSHIP_CONFIGS);

  useEffect(() => {
    usersRef.current = users;
  }, [users]);

  useEffect(() => {
    membershipConfigsRef.current = membershipConfigs;
  }, [membershipConfigs]);

  useEffect(() => {
    const unsubPortalCfg = subscribePortalConfig((cfg) => {
      setPortalConfig(cfg);
    });
    return () => unsubPortalCfg();
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const shortName =
      (portalConfig.academyContact?.shortName || 'WTXC').trim().slice(0, 12) || 'WTXC';

    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', shortName);

    const appName = document.querySelector('meta[name="application-name"]');
    if (appName) appName.setAttribute('content', shortName);

    const safeLogo = sanitizeSafeImageUrl(portalConfig.menuLogoUrl);
    if (safeLogo) {
      const versionTag = `${safeLogo.length}-${safeLogo.slice(-12).replace(/[^a-zA-Z0-9]/g, '')}`;
      const dynamicAppleIconUrl = `/api/pwa/icon-180.png?v=${encodeURIComponent(versionTag)}`;
      const appleIcon = document.querySelector('link[rel="apple-touch-icon"]');
      if (appleIcon) appleIcon.setAttribute('href', dynamicAppleIconUrl);
      const applePre = document.querySelector('link[rel="apple-touch-icon-precomposed"]');
      if (applePre) applePre.setAttribute('href', dynamicAppleIconUrl);
      const favicon = document.querySelector('link[rel="icon"][type="image/png"]');
      if (favicon) favicon.setAttribute('href', safeLogo);
    }
  }, [portalConfig.menuLogoUrl, portalConfig.academyContact?.shortName]);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const checkoutFlag = params.get('stripe_checkout');
      const kind = params.get('kind') || '';
      const sessionId = params.get('session_id') || '';
      if (checkoutFlag === 'success' || checkoutFlag === 'cancelled') {
        if (kind === 'membership' || kind === 'family_membership') {
          setActiveTab('membership-store');
        } else if (kind === 'gear' || kind === 'combined' || kind === 'custom_sale') {
          setActiveTab('gear');
        }
        setPendingStripeReturn({
          status: checkoutFlag,
          kind,
          sessionId: sessionId || undefined,
        });
        const cleanUrl = `${window.location.pathname}${window.location.hash || ''}`;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch {
      // ignore URL parsing errors
    }

    try {
      if (typeof window !== 'undefined' && window.location.pathname === '/auth/callback') {
        const cleanUrl = `/${window.location.search || ''}${window.location.hash || ''}`;
        window.history.replaceState({}, document.title, cleanUrl);
      }
    } catch {
      // ignore URL parsing errors
    }
  }, []);

  useEffect(() => {
    let unsubData: (() => void) | null = null;
    let unsubSupabaseAthletes: (() => void) | null = null;
    let isMounted = true;

    const cleanupSubs = () => {
      if (unsubData) {
        unsubData();
        unsubData = null;
      }
      if (unsubSupabaseAthletes) {
        unsubSupabaseAthletes();
        unsubSupabaseAthletes = null;
      }
    };

    let unsubSupabase: (() => void) | null = null;

    const applySupabaseUserSession = async (user: SupabaseUser) => {
      if (lastSupabaseUidRef.current === user.id && supabaseLoginInFlightRef.current) {
        return supabaseLoginInFlightRef.current;
      }
      lastSupabaseUidRef.current = user.id;

      const task = (async () => {
        try {
          const profile = await ensureSupabaseAthleteProfileOnLogin(user);
          if (!isMounted) return;

          setAuthEngineActive('supabase');
          setRosterSource('supabase');
          setCurrentUser(profile);
          setAuthChecking(false);
          setAuthError(null);

          if (profile.role === 'admin') {
            setActiveTab((prev) => (prev === 'profile' ? 'dashboard' : prev));
          } else {
            setActiveTab((prev) => (prev === 'dashboard' ? 'profile' : prev));
          }

          if (unsubSupabaseAthletes) {
            unsubSupabaseAthletes();
            unsubSupabaseAthletes = null;
          }

          if (profile.role === 'admin' || profile.role === 'coach') {
            const initialAthletes = await fetchSupabaseAthletes();
            if (isMounted) {
              setUsers(initialAthletes.length > 0 ? initialAthletes : [profile]);
            }
            unsubSupabaseAthletes = subscribeSupabaseAthletes((athletes) => {
              if (!isMounted) return;
              if (athletes.length > 0) {
                setUsers(athletes);
                const freshSelf = athletes.find(
                  (a) => a.id === profile.id || a.authUid === user.id
                );
                if (freshSelf) setCurrentUser(freshSelf);
              }
            });
          } else {
            setUsers([profile]);
            unsubSupabaseAthletes = subscribeSupabaseAthletes((athletes) => {
              if (!isMounted) return;
              const freshSelf = athletes.find(
                (a) => a.id === profile.id || a.authUid === user.id
              );
              if (freshSelf) {
                setCurrentUser(freshSelf);
                setUsers([freshSelf]);
              }
            });
          }
        } catch (err: any) {
          console.error('[Supabase Session] Failed resolving athlete profile:', err);
          if (isMounted) {
            setAuthError(
              "Couldn't load your Supabase athlete profile. Verify the database migration has been applied."
            );
            setAuthChecking(false);
          }
        }
      })();

      supabaseLoginInFlightRef.current = task.finally(() => {
        supabaseLoginInFlightRef.current = null;
      });
      return supabaseLoginInFlightRef.current;
    };

    if (isSupabaseConfigured()) {
      const client = getSupabaseClient();
      if (client) {
        const { data: { subscription } } = client.auth.onAuthStateChange(async (event, session) => {
          if (session?.user && isMounted) {
            await applySupabaseUserSession(session.user);
          } else if (event === 'SIGNED_OUT' && isMounted) {
            lastSupabaseUidRef.current = null;
            if (unsubSupabaseAthletes) {
              unsubSupabaseAthletes();
              unsubSupabaseAthletes = null;
            }
            if (!auth.currentUser) {
              setAuthEngineActive('firebase');
              setRosterSource('firebase');
              setCurrentUser(null);
              setPreviewUser(null);
              setUsers([]);
              setAuthChecking(false);
            }
          }
        });
        unsubSupabase = () => subscription.unsubscribe();
      }
    }

    const unsubAuth = onAuthStateChanged(auth, async (firebaseUser) => {
      cleanupSubs();

      if (!firebaseUser) {
        if (isSupabaseConfigured()) {
          const client = getSupabaseClient();
          if (client) {
            try {
              const { data } = await client.auth.getSession();
              if (data?.session?.user && isMounted) {
                await applySupabaseUserSession(data.session.user);
                return;
              }
            } catch {
              // ignore
            }
          }
        }

        if (isMounted) {
          setAuthEngineActive('firebase');
          setRosterSource('firebase');
          setCurrentUser(null);
          setPreviewUser(null);
          setActiveDependentAthlete(null);
          setGuardianAthletesState([]);
          setCanShowOnboardingForUid(null);
          setPendingVerificationEmail(null);
          setUsers([]);
          setLogs([]);
          setSignatures([]);
          setWaiversLoaded(false);
          setSignaturesLoaded(false);
          setAutoOpenWaiver(null);
          hasTriggeredLoginWaiverRef.current = false;
          setTransactions([]);
          setBroadcastEmails([]);
          setBookedClassMap({});
          setBeltProgressMap({});
          setAuthChecking(false);
        }
        return;
      }
      setAuthEngineActive('firebase');
      setRosterSource('firebase');

      if (!firebaseUser.emailVerified) {
        if (isMounted) {
          setCurrentUser(null);
          setCanShowOnboardingForUid(null);
          setPendingVerificationEmail(firebaseUser.email || 'your email');
          setWaiversLoaded(false);
          setSignaturesLoaded(false);
          setAutoOpenWaiver(null);
          hasTriggeredLoginWaiverRef.current = false;
          setAuthChecking(false);
        }
        return;
      }

      setPendingVerificationEmail(null);
      testConnection();
      if (isMounted) {
        setCanShowOnboardingForUid(null);
        setWaiversLoaded(false);
        setSignaturesLoaded(false);
        setAutoOpenWaiver(null);
        hasTriggeredLoginWaiverRef.current = false;
      }

      try {
        setAuthError(null);
        const profile = await ensureUserProfileOnLogin(firebaseUser);
        if (!isMounted) return;

        const isBrandNewAccountPendingSetup =
          profile.role === 'member' &&
          profile.onboarded === false &&
          !profile.accountType;
        setCanShowOnboardingForUid(isBrandNewAccountPendingSetup ? profile.id : null);
        setCurrentUser(profile);
        setUsers([profile]);
        setAuthChecking(false);

        if (profile.role === 'admin') {
          if (
            activeTab === 'profile' &&
            (typeof window === 'undefined' || !window.location.search.includes('stripe_checkout='))
          ) {
            setActiveTab('dashboard');
          }
        } else {
          setActiveTab((prev) => (prev === 'dashboard' ? 'profile' : prev));
        }

        const isAdminUser = profile.role === 'admin';
        const isCoachOrAdminUser = profile.role === 'admin' || profile.role === 'coach';

        if (isCoachOrAdminUser) {
          seedInitialAcademySheetsIfEmpty().catch((err) =>
            console.warn('Seed sheets check notice:', err)
          );
        }
        if (isAdminUser) {
          clearLegacyClassesOnceForAdmin().catch((err) =>
            console.warn('Legacy schedule cleanup notice:', err)
          );
          syncRosterEmailsForAdminSession().catch((err) =>
            console.warn('Roster email sync notice:', err)
          );
        }

        const unsubs: (() => void)[] = [];

        unsubs.push(
          subscribeCurrentUser(profile.id, (updatedProfile) => {
            if (updatedProfile && isMounted) {
              if (
                updatedProfile.onboarded === true ||
                Boolean(updatedProfile.accountType) ||
                updatedProfile.role !== 'member'
              ) {
                setCanShowOnboardingForUid(null);
              }
              setCurrentUser(updatedProfile);
              if (!isCoachOrAdminUser) {
                setUsers([updatedProfile]);
              }
            }
          })
        );

        if (isCoachOrAdminUser) {
          unsubs.push(
            subscribeAllUsersForAdmin((allUsers) => {
              if (isMounted) setUsers(allUsers);
            })
          );
        }

        if (isAdminUser) {
          unsubs.push(
            subscribePortalIntegrations((cfg) => {
              if (isMounted) setPortalIntegrations(cfg);
            })
          );
          unsubs.push(
            subscribeBroadcastEmails((items) => {
              if (isMounted) setBroadcastEmails(items);
            })
          );
        }

        unsubs.push(
          subscribeCollectionSheet<CurriculumProgram>(
            'curriculumPrograms',
            (id, data) => ({
              id,
              name: String(data.name || ''),
              beltLevel: data.beltLevel || 'White',
              description: typeof data.description === 'string' ? data.description : undefined,
              order: Number(data.order ?? 0),
              categories: Array.isArray(data.categories) ? data.categories : [],
            }),
            (items) => {
              if (isMounted) {
                setCurriculumPrograms(mergeCurriculumProgramsWithDefaults(items));
              }
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<BeltRequirementItem>(
            'curriculumRequirements',
            (id, data) => ({
              id,
              belt: data.belt || 'White',
              requirement: String(data.requirement || ''),
              category: data.category || 'Technique',
              completed: Boolean(data.completed),
              stripe: data.stripe ? String(data.stripe) : undefined,
              targetClasses: data.targetClasses ? Number(data.targetClasses) : undefined,
            }),
            (items) => {
              if (isMounted && items.length > 0) setRequirements(items);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<Technique>(
            'techniques',
            (id, data) => ({
              id,
              title: String(data.title || ''),
              category: data.category || 'Submissions',
              beltLevel: data.beltLevel || 'White',
              curriculumLevel: data.curriculumLevel || 'Fundamentals',
              description: String(data.description || ''),
              keyDetails: Array.isArray(data.keyDetails) ? data.keyDetails : [],
              videoDuration: String(data.videoDuration || '5:00'),
              isBookmarked: false,
            }),
            (items) => {
              if (isMounted && items.length > 0) setTechniques(items);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<VideoProgram>(
            'videoPrograms',
            (id, data) => ({
              id,
              name: String(data.name || ''),
              description: typeof data.description === 'string' ? data.description : undefined,
              order: Number(data.order ?? 0),
            }),
            (items) => {
              if (isMounted && items.length > 0) setVideoPrograms(items);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<VideoCategoryItem>(
            'videoCategories',
            (id, data) => ({
              id,
              programId: String(data.programId || ''),
              name: String(data.name || ''),
              order: Number(data.order ?? 0),
            }),
            (items) => {
              if (isMounted && items.length > 0) setVideoCategories(items);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<VideoTechniqueItem>(
            'videoTechniques',
            (id, data) => ({
              id,
              programId: String(data.programId || ''),
              categoryId: String(data.categoryId || ''),
              name: String(data.name || ''),
              order: Number(data.order ?? 0),
            }),
            (items) => {
              if (isMounted && items.length > 0) setVideoTechniques(items);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<VideoEntry>(
            'videoItems',
            (id, data) => ({
              id,
              programId: String(data.programId || ''),
              categoryId: String(data.categoryId || ''),
              techniqueId: String(data.techniqueId || ''),
              techniqueName: String(data.techniqueName || ''),
              title: String(data.title || ''),
              videoUrl: String(data.videoUrl || ''),
              level: data.level || 'Beginner',
              beltSection: data.beltSection || 'All belts',
              description: typeof data.description === 'string' ? data.description : '',
              allowedMemberships: sanitizeVideoAccessGroups(data.allowedMemberships),
              order: Number(data.order ?? 0),
            }),
            (items) => {
              if (isMounted) setVideoEntries(items);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<ClassSession>(
            'classes',
            (id, data) => ({
              id,
              title: String(data.title || ''),
              type: data.type || 'Gi',
              time: String(data.time || ''),
              day: String(data.day || 'Monday'),
              instructor: String(data.instructor || ''),
              mats: String(data.mats || 'Mat 1'),
              capacity: Number(data.capacity || 30),
              bookedCount: Number(data.bookedCount || 0),
              isBooked: false,
              curriculumProgramId:
                typeof data.curriculumProgramId === 'string'
                  ? data.curriculumProgramId
                  : undefined,
              techniqueId:
                typeof data.techniqueId === 'string' ? data.techniqueId : undefined,
              techniqueTitle:
                typeof data.techniqueTitle === 'string' ? data.techniqueTitle : undefined,
              curriculumProgramId2:
                typeof data.curriculumProgramId2 === 'string'
                  ? data.curriculumProgramId2
                  : undefined,
              techniqueId2:
                typeof data.techniqueId2 === 'string' ? data.techniqueId2 : undefined,
              techniqueTitle2:
                typeof data.techniqueTitle2 === 'string' ? data.techniqueTitle2 : undefined,
              classDate: typeof data.classDate === 'string' ? data.classDate : undefined,
              bookedUserIds: Array.isArray(data.bookedUserIds) ? data.bookedUserIds : [],
              attendanceByDate:
                data.attendanceByDate && typeof data.attendanceByDate === 'object'
                  ? data.attendanceByDate
                  : {},
              price: typeof data.price === 'number' ? data.price : undefined,
              googleEventId:
                typeof data.googleEventId === 'string' && data.googleEventId
                  ? data.googleEventId
                  : undefined,
            }),
            (items) => {
              if (isMounted) setClasses(items);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<Announcement>(
            'announcements',
            (id, data) => ({
              id,
              title: String(data.title || ''),
              date: String(data.date || ''),
              author: String(data.author || ''),
              content: String(data.content || ''),
              priority: data.priority === 'urgent' ? 'urgent' : 'normal',
              imageUrls: Array.isArray(data.imageUrls)
                ? data.imageUrls.map(String).filter(Boolean)
                : undefined,
              createdAtMs:
                typeof data.createdAt?.toMillis === 'function'
                  ? data.createdAt.toMillis()
                  : undefined,
            }),
            (items) => {
              if (!isMounted) return;
              const sorted = [...items].sort((a, b) => {
                const timeA = a.createdAtMs || Date.parse(a.date) || 0;
                const timeB = b.createdAtMs || Date.parse(b.date) || 0;
                if (timeB !== timeA) return timeB - timeA;
                return b.id.localeCompare(a.id);
              });
              setAnnouncements(sorted);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<WaiverDocument>(
            'waivers',
            (id, data) => ({
              id,
              title: String(data.title || ''),
              version: String(data.version || '1.0'),
              effectiveDate: String(data.effectiveDate || ''),
              content: String(data.content || ''),
              targetAudience: data.targetAudience || 'All Members',
              createdBy: String(data.createdBy || 'Academy Admin'),
              order: data.order !== undefined ? Number(data.order) : 1,
              logoUrl: typeof data.logoUrl === 'string' ? data.logoUrl : '',
              intro: typeof data.intro === 'string' ? data.intro : '',
              isActive: data.isActive === undefined ? true : Boolean(data.isActive),
              isArchived: Boolean(data.isArchived),
              requiredOnLogin:
                data.requiredOnLogin === undefined ? true : Boolean(data.requiredOnLogin),
              requireGuardianIfMinor: Boolean(data.requireGuardianIfMinor),
              blocks: Array.isArray(data.blocks) ? data.blocks : undefined,
            }),
            (items) => {
              if (!isMounted) return;
              setWaivers(items);
              setWaiversLoaded(true);
            }
          )
        );

        const mapWaiverSignature = (
          id: string,
          data: Record<string, any>
        ): WaiverSignatureRecord => ({
          id,
          waiverId: String(data.waiverId || ''),
          waiverTitle: data.waiverTitle ? String(data.waiverTitle) : undefined,
          waiverVersion: data.waiverVersion ? String(data.waiverVersion) : undefined,
          userId: String(data.userId || ''),
          userName: String(data.userName || ''),
          userEmail: String(data.userEmail || ''),
          signedDate: String(data.signedDate || ''),
          signedAtIso: data.signedAtIso ? String(data.signedAtIso) : undefined,
          signatureText: String(data.signatureText || ''),
          signatureImageDataUrl: data.signatureImageDataUrl
            ? String(data.signatureImageDataUrl)
            : undefined,
          guardianSignatureText: data.guardianSignatureText
            ? String(data.guardianSignatureText)
            : undefined,
          formValues:
            data.formValues && typeof data.formValues === 'object'
              ? data.formValues
              : undefined,
          checkedItemIds: Array.isArray(data.checkedItemIds)
            ? data.checkedItemIds
            : undefined,
          initialsByBlockId:
            data.initialsByBlockId && typeof data.initialsByBlockId === 'object'
              ? data.initialsByBlockId
              : undefined,
          signerFor:
            data.signerFor === 'Myself' || data.signerFor === 'My Child/Children'
              ? data.signerFor
              : undefined,
          signedByUid:
            typeof data.signedByUid === 'string' ? data.signedByUid : undefined,
          guardianIds: Array.isArray(data.guardianIds)
            ? data.guardianIds.map(String)
            : undefined,
          ipAddress: 'Verified Portal Auth',
        });

        unsubs.push(
          isCoachOrAdminUser
            ? subscribeCollectionSheet<WaiverSignatureRecord>(
                'waiverSignatures',
                mapWaiverSignature,
                (items) => {
                  if (!isMounted) return;
                  setSignatures(items);
                  setSignaturesLoaded(true);
                }
              )
            : subscribeMemberAndGuardianWaiverSignatures(
                profile.id,
                mapWaiverSignature,
                (items) => {
                  if (!isMounted) return;
                  setSignatures(items);
                  setSignaturesLoaded(true);
                }
              )
        );

        unsubs.push(
          subscribeCollectionSheet<MembershipTierConfig>(
            'membershipConfigs',
            (id, data) => ({
              id,
              type: (data.type || 'Trial Member') as MembershipType,
              description: typeof data.description === 'string' ? data.description : undefined,
              imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
              monthlyTuition: Number(data.monthlyTuition ?? 0),
              pricingOptions: Array.isArray(data.pricingOptions) ? data.pricingOptions : undefined,
              storeCategories: sanitizeMembershipCategories(data.storeCategories),
              stripeProductId:
                typeof data.stripeProductId === 'string' ? data.stripeProductId : undefined,
              stripePriceId:
                typeof data.stripePriceId === 'string' ? data.stripePriceId : undefined,
              isAvailableInStore:
                data.isAvailableInStore === undefined ? true : Boolean(data.isAvailableInStore),
              syncedFromStripe: Boolean(data.syncedFromStripe),
              color: String(data.color || '#64748b'),
              defaultPermissions: data.defaultPermissions || {
                videoLibrary: false,
                aiCoach: false,
                scheduleBooking: true,
                trainingJournal: false,
                digitalWaivers: true,
              },
              allowedMenus: sanitizeAllowedMenus(data.allowedMenus),
            }),
            (items) => {
              if (!isMounted) return;
              setMembershipConfigs(items.length > 0 ? items : INITIAL_MEMBERSHIP_CONFIGS);
              setMembershipConfigsLoaded(true);
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<GearItem>(
            'gearItems',
            (id, data) => ({
              id,
              name: String(data.name || ''),
              category: data.category || 'Rashguard',
              description: typeof data.description === 'string' ? data.description : '',
              imageUrl: typeof data.imageUrl === 'string' ? data.imageUrl : '',
              price: Number(data.price ?? 0),
              stock: Number(data.stock ?? 0),
              colors: Array.isArray(data.colors) ? data.colors : [],
              sizes: Array.isArray(data.sizes) ? data.sizes : [],
              variantOptions: Array.isArray(data.variantOptions) ? data.variantOptions : [],
              stripeProductId:
                typeof data.stripeProductId === 'string' ? data.stripeProductId : '',
              stripePriceId: String(data.stripePriceId || ''),
              isActive: data.isActive === undefined ? true : Boolean(data.isActive),
            }),
            (items) => {
              if (isMounted) {
                setGearItems(items.length > 0 ? items : INITIAL_GEAR_ITEMS);
              }
            }
          )
        );

        unsubs.push(
          subscribeCollectionSheet<TrainingLog>(
            'trainingLogs',
            (id, data) => ({
              id,
              date: String(data.date || ''),
              partner: String(data.partner || ''),
              roundCount: Number(data.roundCount ?? 0),
              submissionsGot: Number(data.submissionsGot ?? 0),
              submissionsGiven: Number(data.submissionsGiven ?? 0),
              notes: String(data.notes || ''),
              focusArea: String(data.focusArea || ''),
            }),
            (items) => {
              if (isMounted) setLogs(items);
            },
            isCoachOrAdminUser ? undefined : profile.id
          )
        );

        unsubs.push(
          subscribeCollectionSheet<StripeTransaction>(
            'transactions',
            (id, data) => ({
              id,
              type: data.type || 'Membership',
              amount: Number(data.amount ?? 0),
              customerName: String(data.customerName || ''),
              date: String(data.date || ''),
              status: data.status || 'Succeeded',
              itemDetails: typeof data.itemDetails === 'string' ? data.itemDetails : undefined,
              selectedColor: typeof data.selectedColor === 'string' ? data.selectedColor : undefined,
              selectedSize: typeof data.selectedSize === 'string' ? data.selectedSize : undefined,
              frequencyLabel:
                typeof data.frequencyLabel === 'string' ? data.frequencyLabel : undefined,
              stripeSessionId:
                typeof data.stripeSessionId === 'string' ? data.stripeSessionId : undefined,
              isCustomSale: Boolean(data.isCustomSale),
              isFamilyPurchase: Boolean(data.isFamilyPurchase),
              familyAssignments: Array.isArray(data.familyAssignments)
                ? data.familyAssignments.map((a: any) => ({
                    userId: String(a?.userId || ''),
                    name: String(a?.name || ''),
                    spotNumber: Number(a?.spotNumber ?? 1),
                    spotLabel: String(a?.spotLabel || '1st'),
                    ageGroup: a?.ageGroup === 'youth' ? 'youth' : 'adult',
                    amount: Number(a?.amount ?? 0),
                    ...(typeof a?.stripePriceId === 'string' && a.stripePriceId
                      ? { stripePriceId: a.stripePriceId }
                      : {}),
                  }))
                : undefined,
              coveredUserIds: Array.isArray(data.coveredUserIds)
                ? data.coveredUserIds.map(String)
                : undefined,
              coveredMemberNames: Array.isArray(data.coveredMemberNames)
                ? data.coveredMemberNames.map(String)
                : undefined,
              customSaleDuration:
                typeof data.customSaleDuration === 'string' ? data.customSaleDuration : undefined,
              customSaleExpiryDate:
                typeof data.customSaleExpiryDate === 'string'
                  ? data.customSaleExpiryDate
                  : undefined,
            }),
            (items) => {
              if (isMounted) setTransactions(items);
            },
            isAdminUser ? undefined : profile.id
          )
        );

        unsubData = () => {
          unsubs.forEach((fn) => fn());
        };
      } catch (err: any) {
        console.error('[Auth] Member sign-in / profile load failed:', err);
        if (isMounted) {
          setAuthError("Couldn't sign you in — please contact the coach");
          setCurrentUser(null);
        }
        signOutAccount().catch(() => {});
      } finally {
        if (isMounted) {
          setAuthChecking(false);
        }
      }
    });

    return () => {
      isMounted = false;
      cleanupSubs();
      unsubAuth();
      if (unsubSupabase) unsubSupabase();
    };
  }, [authReloadNonce]);

  const resolvedPreviewUser = useMemo(() => {
    if (!previewUser) return null;
    return users.find((u) => u.id === previewUser.id) || previewUser;
  }, [previewUser, users]);

  const activeGuardianSubject = resolvedPreviewUser || currentUser;

  useEffect(() => {
    const subjectId = activeGuardianSubject?.id || '';
    const isGuardianOrHasManaged =
      activeGuardianSubject?.role === 'guardian' ||
      (Array.isArray(activeGuardianSubject?.managedAthleteIds) &&
        activeGuardianSubject.managedAthleteIds.length > 0);
    if (!subjectId || !isGuardianOrHasManaged) {
      setGuardianAthletesState([]);
      return;
    }
    const guardianQueryId =
      !resolvedPreviewUser && activeGuardianSubject?.authUid
        ? activeGuardianSubject.authUid
        : subjectId;
    const unsub = subscribeGuardianAthletes(guardianQueryId, (athletes) => {
      setGuardianAthletesState(athletes);
    });
    return () => unsub();
  }, [
    activeGuardianSubject?.id,
    activeGuardianSubject?.authUid,
    activeGuardianSubject?.role,
    activeGuardianSubject?.managedAthleteIds,
    resolvedPreviewUser,
  ]);

  const effectiveManagedAthletes = useMemo(() => {
    if (!activeGuardianSubject) return [];
    const byId = new Map<string, UserProfile>();
    guardianAthletesState.forEach((a) => {
      if (a && a.id && a.id !== activeGuardianSubject.id) byId.set(a.id, a);
    });
    users.forEach((u) => {
      if (
        u &&
        u.id &&
        u.id !== activeGuardianSubject.id &&
        (u.guardianIds?.includes(activeGuardianSubject.id) ||
          activeGuardianSubject.managedAthleteIds?.includes(u.id))
      ) {
        if (!byId.has(u.id)) byId.set(u.id, u);
      }
    });
    return Array.from(byId.values());
  }, [guardianAthletesState, users, activeGuardianSubject]);

  const resolvedDependentAthlete = useMemo(() => {
    if (!activeDependentAthlete) return null;
    return (
      effectiveManagedAthletes.find((a) => a.id === activeDependentAthlete.id) ||
      users.find((u) => u.id === activeDependentAthlete.id) ||
      activeDependentAthlete
    );
  }, [activeDependentAthlete, effectiveManagedAthletes, users]);

  const activeSessionSubjectId =
    resolvedDependentAthlete?.id || resolvedPreviewUser?.id || currentUser?.id || '';

  useEffect(() => {
    if (
      !activeSessionSubjectId ||
      activeSessionSubjectId.startsWith('dep-') ||
      activeSessionSubjectId.startsWith('fam-')
    ) {
      setBookedClassMap({});
      setBeltProgressMap({});
      return;
    }
    let mounted = true;
    const unsubBookings = subscribeUserBookings(activeSessionSubjectId, (map) => {
      if (mounted) setBookedClassMap(map);
    });
    const unsubBelt = subscribeUserBeltProgress(activeSessionSubjectId, (map) => {
      if (mounted) setBeltProgressMap(map);
    });
    return () => {
      mounted = false;
      unsubBookings();
      unsubBelt();
    };
  }, [activeSessionSubjectId]);

  useEffect(() => {
    if (!pendingStripeReturn || !currentUser || !membershipConfigsLoaded) return;
    const returnInfo = pendingStripeReturn;
    setPendingStripeReturn(null);

    if (returnInfo.status === 'cancelled') {
      setStripeReturnBanner({
        type: 'error',
        message: 'Stripe checkout was cancelled. No membership or section access was granted.',
      });
      return;
    }

    if (!returnInfo.sessionId) {
      setStripeReturnBanner({
        type: 'error',
        message:
          'Missing Stripe checkout session reference. Payment could not be verified, so access was not granted.',
      });
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        if (returnInfo.kind === 'custom_sale') {
          const csCheck = await checkCustomSaleSessionApi(returnInfo.sessionId!);
          if (cancelled) return;
          if (csCheck.error || !csCheck.stripeConfigured || !csCheck.approved) {
            setStripeReturnBanner({
              type: 'error',
              message:
                csCheck.error ||
                'Custom one-time sale payment was not approved in Stripe.',
            });
            return;
          }
          const coveredIds = Array.isArray(csCheck.coveredUserIds)
            ? csCheck.coveredUserIds
            : [];
          const coveredNames = Array.isArray(csCheck.coveredMemberNames)
            ? csCheck.coveredMemberNames
            : [];
          const resolvedCoveredUsers = coveredIds.map((cid, idx) => {
            const found = usersRef.current.find((u) => u.id === cid);
            return {
              id: cid,
              authUid: found?.authUid,
              name: found?.name || coveredNames[idx] || 'WTX Member',
              email: found?.email,
              status: found?.status,
            };
          });
          if (resolvedCoveredUsers.length > 0) {
            await applyVerifiedCustomSaleInDb({
              sessionId: returnInfo.sessionId!,
              saleName: csCheck.saleName || 'Custom Sale',
              amount: Number(csCheck.amountTotal ?? 0),
              paymentDate: csCheck.paymentDate || new Date().toISOString().slice(0, 10),
              expiryDate: csCheck.expiryDate || '',
              durationLabel: csCheck.durationLabel || 'Custom Duration',
              coveredUsers: resolvedCoveredUsers,
            });
          }
          if (!cancelled) {
            setStripeReturnBanner({
              type: 'success',
              message: `Custom sale "${csCheck.saleName || 'Custom Sale'}" ($${Number(
                csCheck.amountTotal ?? 0
              ).toFixed(2)}) completed for ${coveredNames.join(', ') || 'selected members'}.`,
            });
          }
          return;
        }

        const check = await checkStripeCheckoutSessionApi(returnInfo.sessionId!);
        if (cancelled) return;
        if (check.error || !check.stripeConfigured || !check.approved) {
          setStripeReturnBanner({
            type: 'error',
            message:
              check.reason ||
              check.error ||
              'Payment was declined or not completed in Stripe. Restricted access has not been granted.',
          });
          return;
        }

        const verifiedSessionId = check.sessionId || returnInfo.sessionId!;

        if (returnInfo.kind === 'family_membership') {
          const famAssignments = Array.isArray(check.verifiedFamilyAssignments)
            ? check.verifiedFamilyAssignments
            : [];
          const famTier = (check.metadata?.membership_type || 'Guardian').trim();
          const famAllUsers = Array.from(
            new Map(
              [currentUser, ...usersRef.current, ...effectiveManagedAthletes].map((u) => [u.id, u])
            ).values()
          );
          const famRes = await applyVerifiedFamilyMembershipInDb({
            payer: {
              id: currentUser.id,
              authUid: currentUser.authUid,
              name: currentUser.name,
              email: currentUser.email,
              stripeCustomerId: check.verifiedCustomerId || currentUser.stripeCustomerId,
            },
            membershipType: famTier,
            familyAssignments: famAssignments,
            membershipConfigs: membershipConfigsRef.current,
            stripeSessionId: verifiedSessionId,
            stripeSubscriptionId: check.verifiedSubscriptionId,
            stripeCustomerId: check.verifiedCustomerId,
            allUsers: famAllUsers,
          });
          if (!cancelled) {
            setStripeReturnBanner({
              type: 'success',
              message: `Family ${famTier} approved via Stripe ($${famRes.totalMonthlyAmount.toFixed(
                2
              )}/mo across ${famRes.updatedCount || famAssignments.length} family member(s)).`,
            });
          }
          return;
        }

        const targetUid =
          (check.targetUserId || check.metadata?.target_uid || '').trim() || currentUser.id;
        const targetUserRecord =
          targetUid === currentUser.id
            ? currentUser
            : effectiveManagedAthletes.find((a) => a.id === targetUid) ||
              users.find((u) => u.id === targetUid) ||
              currentUser;
        const targetName = targetUserRecord.name || currentUser.name;

        if (returnInfo.kind === 'membership' || returnInfo.kind === 'combined') {
          const memType = (
            check.metadata?.membership_type ||
            (returnInfo.kind === 'membership' ? check.metadata?.item_summary : '') ||
            ''
          ).trim();
          const memAmount = Number(
            check.verifiedMembershipAmount ??
              check.metadata?.membership_amount ??
              (returnInfo.kind === 'membership' ? check.amountTotal ?? 0 : 0)
          );
          if (memType) {
            const matchedCfg = membershipConfigs.find(
              (c) => c.type.trim().toLowerCase() === memType.toLowerCase()
            );
            await purchaseMembershipInDb(
              targetUid,
              memType as MembershipType,
              Number.isFinite(memAmount) ? memAmount : 0,
              targetName,
              check.verifiedFrequencyLabel || check.metadata?.frequency_label || undefined,
              {
                tierConfig: matchedCfg,
                stripeSessionId: verifiedSessionId,
                stripePriceId: check.verifiedStripePriceId || check.metadata?.membership_price_id,
              }
            );
            if (
              normalizeFamilyTier(memType) ||
              normalizeFamilyTier(targetUserRecord.membershipType)
            ) {
              const latestUsers: UserProfile[] =
                usersRef.current.length > 0
                  ? usersRef.current.map((u) =>
                      u.id === targetUid
                        ? {
                            ...u,
                            membershipType: memType as MembershipType,
                            status: (u.status === 'suspended'
                              ? 'suspended'
                              : 'active') as UserProfile['status'],
                          }
                        : u
                    )
                  : [
                      {
                        ...targetUserRecord,
                        membershipType: memType as MembershipType,
                        status: (targetUserRecord.status === 'suspended'
                          ? 'suspended'
                          : 'active') as UserProfile['status'],
                      },
                    ];
              await recountAndPersistFamilyGroupsInDb(
                latestUsers,
                membershipConfigsRef.current,
                [targetUid]
              );
            }
          } else if (returnInfo.kind === 'membership') {
            setStripeReturnBanner({
              type: 'error',
              message:
                'Stripe payment succeeded, but the membership tier metadata could not be matched. Please contact academy admin.',
            });
            return;
          }

          if (returnInfo.kind === 'combined' && check.metadata?.gear_summary) {
            const gearAmt = Number(check.metadata?.gear_amount ?? 0);
            await createTransactionInDb(targetUid, {
              id: `txn-${verifiedSessionId}-gear`,
              type: 'Gear Sale',
              amount: Number.isFinite(gearAmt) ? gearAmt : 0,
              customerName: targetName,
              date: new Date().toISOString().slice(0, 10),
              status: 'Succeeded',
              itemDetails: String(check.metadata.gear_summary).slice(0, 200),
              stripeSessionId: verifiedSessionId,
            });
          }

          if (!cancelled) {
            setStripeReturnBanner({
              type: 'success',
              message:
                returnInfo.kind === 'combined'
                  ? `Combined Stripe order approved${memType ? ` (${memType} + Gear)` : ''} for ${targetName}. Membership and order have been applied.`
                  : `Payment approved via Stripe for ${memType} (${targetName}). Membership and approved portal sections are now unlocked.`,
            });
          }
        } else if (returnInfo.kind === 'gear') {
          await createTransactionInDb(targetUid, {
            id: `txn-${verifiedSessionId}-gear`,
            type: 'Gear Sale',
            amount: Number(check.amountTotal ?? 0),
            customerName: targetName,
            date: new Date().toISOString().slice(0, 10),
            status: 'Succeeded',
            itemDetails: check.metadata?.item_summary || 'Gear Order',
            stripeSessionId: verifiedSessionId,
          });
          if (!cancelled) {
            setStripeReturnBanner({
              type: 'success',
              message: `Gear purchase approved via Stripe ($${Number(
                check.amountTotal ?? 0
              ).toFixed(2)}) for ${targetName}.`,
            });
          }
        }
      } catch (err: any) {
        if (!cancelled) {
          setStripeReturnBanner({
            type: 'error',
            message:
              err?.message ||
              'Unable to verify Stripe payment status. Restricted access has not been granted.',
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pendingStripeReturn, currentUser, membershipConfigsLoaded, membershipConfigs]);

  const hydratedTechniques = useMemo(
    () =>
      techniques.map((t) => ({
        ...t,
        isBookmarked: bookmarkedTechIds[t.id] ?? t.isBookmarked ?? false,
      })),
    [techniques, bookmarkedTechIds]
  );

  const hydratedClasses = useMemo(
    () =>
      classes.map((c) => ({
        ...c,
        isBooked: bookedClassMap[c.id] ?? false,
      })),
    [classes, bookedClassMap]
  );

  const memberRequirements = useMemo(
    () =>
      requirements.map((r) => ({
        ...r,
        completed: beltProgressMap[r.id] ?? r.completed,
      })),
    [requirements, beltProgressMap]
  );

  const activeWaivers = useMemo(
    () =>
      waivers
        .filter((w) => !w.isArchived && w.isActive !== false)
        .sort((a, b) => (a.order ?? 99) - (b.order ?? 99)),
    [waivers]
  );

  const unsignedWaiversCount = currentUser
    ? activeWaivers.filter(
        (w) => !hasSignedCurrentWaiverVersion(signatures, currentUser.id, w)
      ).length
    : 0;

  const requiredUnsignedWaivers = useMemo(() => {
    if (!currentUser || currentUser.role === 'admin') return [];
    return activeWaivers.filter(
      (w) =>
        w.requiredOnLogin !== false &&
        !hasSignedCurrentWaiverVersion(signatures, currentUser.id, w)
    );
  }, [currentUser, activeWaivers, signatures]);

  const hasLockedWaiverGate = Boolean(
    currentUser &&
      currentUser.role !== 'admin' &&
      waiversLoaded &&
      signaturesLoaded &&
      requiredUnsignedWaivers.length > 0
  );

  useEffect(() => {
    if (!hasLockedWaiverGate) return;
    if (activeTab === 'checkin' || activeTab === 'kiosk') return;
    if (activeTab !== 'waivers') {
      setActiveTab('waivers');
    }
    if (!hasTriggeredLoginWaiverRef.current && requiredUnsignedWaivers[0]) {
      hasTriggeredLoginWaiverRef.current = true;
      setAutoOpenWaiver(requiredUnsignedWaivers[0]);
    }
  }, [hasLockedWaiverGate, activeTab, requiredUnsignedWaivers]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (window.location.pathname === '/checkin') {
        setActiveTab('checkin');
      } else if (window.location.pathname === '/kiosk') {
        setActiveTab('kiosk');
      } else {
        setActiveTab((prev) =>
          prev === 'checkin' || prev === 'kiosk'
            ? currentUser?.role === 'admin'
              ? 'dashboard'
              : 'profile'
            : prev
        );
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!currentUser) return;
    if (activeTab === 'checkin' || activeTab === 'kiosk') return;
    if (currentUser.role !== 'admin' && activeTab === 'dashboard') {
      setActiveTab('profile');
    }
  }, [currentUser?.role, activeTab]);

  const handleSetActiveTab = (tab: string) => {
    if (hasLockedWaiverGate && tab !== 'waivers' && tab !== 'checkin' && tab !== 'kiosk') {
      setActiveTab('waivers');
      return;
    }
    if (tab === 'admin-kiosk' || tab === 'kiosk') {
      if (typeof window !== 'undefined' && window.location.pathname !== '/kiosk') {
        window.history.pushState({}, '', '/kiosk');
      }
      setActiveTab('kiosk');
      return;
    }
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname === '/kiosk' || window.location.pathname === '/checkin') &&
      tab !== 'checkin'
    ) {
      window.history.pushState({}, '', '/');
    }
    setActiveTab(tab);
  };

  const pendingApprovalCount = users.filter(
    (u) => u.status === 'pending_approval' || u.linkStatus === 'pending_review'
  ).length;

  const handleToggleBookmark = (id: string) => {
    setBookmarkedTechIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleToggleBooking = async (id: string) => {
    if (!currentUser) return;
    const targetMember = resolvedDependentAthlete || resolvedPreviewUser || currentUser;
    if (targetMember.id.startsWith('dep-') || targetMember.id.startsWith('fam-')) return;
    const target = hydratedClasses.find((c) => c.id === id);
    if (!target) return;
    await toggleClassBookingInDb(targetMember.id, target);
  };

  const handleSaveAthleteBookings = async (
    cls: ClassSession,
    selectedAthleteIds: string[],
    candidateAthleteIds: string[]
  ) => {
    const updated = await setAthletesClassBookingsInDb(
      cls,
      selectedAthleteIds,
      candidateAthleteIds
    );
    setClasses((prev) =>
      prev.map((c) =>
        c.id === cls.id
          ? {
              ...c,
              bookedUserIds: updated.bookedUserIds,
              bookedCount: updated.bookedCount,
            }
          : c
      )
    );
  };

  const handleCheckInClass = async (id: string) => {
    const target = classes.find((c) => c.id === id);
    if (!target) return;
    await updateClassSessionInDb(id, { bookedCount: target.bookedCount + 1 });
  };

  const handleAddClass = async (cls: ClassSession) => {
    await createClassSessionInDb(cls);
  };

  const handleUpdateClass = async (
    id: string,
    patch: Partial<Omit<ClassSession, 'id' | 'isBooked'>>
  ) => {
    await updateClassSessionInDb(id, patch);
  };

  const handleDeleteClass = async (id: string) => {
    await deleteClassSessionInDb(id);
  };

  const handleDeleteAllClasses = async () => {
    return await deleteAllClassesInDb();
  };

  const handleSaveCurriculumProgram = async (program: CurriculumProgram) => {
    setCurriculumPrograms((prev) =>
      prev.some((p) => p.id === program.id)
        ? prev.map((p) => (p.id === program.id ? program : p))
        : [...prev, program]
    );
    await saveCurriculumProgramInDb(program);
  };

  const handleMarkClassAttendance = async (params: {
    classSession: ClassSession;
    dateKey: string;
    athleteId: string;
    attended: boolean;
    techniqueId?: string;
  }) => {
    const result = await markAthleteClassAttendanceInDb(params);
    setClasses((prev) =>
      prev.map((c) =>
        c.id === params.classSession.id
          ? { ...c, attendanceByDate: result.attendanceByDate }
          : c
      )
    );
    if (result.nextProgress !== undefined || result.nextAttendanceCount !== undefined) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === params.athleteId
            ? {
                ...u,
                ...(result.nextProgress !== undefined
                  ? { techniqueProgress: result.nextProgress }
                  : {}),
                ...(result.nextAttendanceCount !== undefined
                  ? { attendanceCount: result.nextAttendanceCount }
                  : {}),
              }
            : u
        )
      );
      if (currentUser?.id === params.athleteId) {
        setCurrentUser((prev) =>
          prev
            ? {
                ...prev,
                ...(result.nextProgress !== undefined
                  ? { techniqueProgress: result.nextProgress }
                  : {}),
                ...(result.nextAttendanceCount !== undefined
                  ? { attendanceCount: result.nextAttendanceCount }
                  : {}),
              }
            : null
        );
      }
      if (previewUser?.id === params.athleteId) {
        setPreviewUser((prev) =>
          prev
            ? {
                ...prev,
                ...(result.nextProgress !== undefined
                  ? { techniqueProgress: result.nextProgress }
                  : {}),
                ...(result.nextAttendanceCount !== undefined
                  ? { attendanceCount: result.nextAttendanceCount }
                  : {}),
              }
            : null
        );
      }
    }
  };

  const handleKioskCheckIn = async (params: {
    classSession: ClassSession;
    dateKey: string;
    athlete: UserProfile;
    athleteLabel: string;
  }) => {
    const result = await recordKioskAttendanceInDb({
      classSession: params.classSession,
      dateKey: params.dateKey,
      athleteId: params.athlete.id,
      athleteLabel: params.athleteLabel,
      techniqueId: params.classSession.techniqueId,
    });

    setClasses((prev) =>
      prev.map((c) =>
        c.id === params.classSession.id
          ? { ...c, attendanceByDate: result.attendanceByDate }
          : c
      )
    );

    if (result.nextProgress !== undefined || result.nextAttendanceCount !== undefined) {
      setUsers((prev) =>
        prev.map((u) =>
          u.id === params.athlete.id
            ? {
                ...u,
                ...(result.nextProgress !== undefined
                  ? { techniqueProgress: result.nextProgress }
                  : {}),
                ...(result.nextAttendanceCount !== undefined
                  ? { attendanceCount: result.nextAttendanceCount }
                  : {}),
              }
            : u
        )
      );
    }
  };

  const handleToggleRequirement = async (id: string) => {
    if (!currentUser) return;
    const targetMember = resolvedDependentAthlete || resolvedPreviewUser || currentUser;
    if (targetMember.id.startsWith('dep-') || targetMember.id.startsWith('fam-')) return;
    const req = memberRequirements.find((r) => r.id === id);
    if (!req) return;
    await toggleMemberBeltProgressInDb(targetMember.id, id, !req.completed);
  };

  const handleAddRequirement = async (req: BeltRequirementItem) => {
    await createCurriculumRequirementInDb(req);
  };

  const handleUpdateRequirement = async (
    id: string,
    patch: Partial<
      Pick<
        BeltRequirementItem,
        'belt' | 'requirement' | 'category' | 'completed' | 'stripe' | 'targetClasses'
      >
    >
  ) => {
    await updateCurriculumRequirementInDb(id, patch);
  };

  const handleDeleteRequirement = async (id: string) => {
    await deleteCurriculumRequirementInDb(id);
  };

  const handleAddLog = async (log: TrainingLog) => {
    if (!currentUser) return;
    const targetMember = resolvedDependentAthlete || resolvedPreviewUser || currentUser;
    const targetUid =
      targetMember.id.startsWith('dep-') || targetMember.id.startsWith('fam-')
        ? (resolvedPreviewUser || currentUser).id
        : targetMember.id;
    await createTrainingLogInDb(targetUid, log);
  };

  const handleAddAnnouncement = async (ann: Announcement) => {
    await createAnnouncementInDb(ann);
  };

  const handleUpdateAnnouncement = async (
    id: string,
    patch: Partial<Omit<Announcement, 'id'>>
  ) => {
    await updateAnnouncementInDb(id, patch);
  };

  const handleDeleteAnnouncement = async (id: string) => {
    await deleteAnnouncementInDb(id);
  };

  const handleDeleteAllAnnouncements = async () => {
    return await deleteAllAnnouncementsInDb();
  };

  const handleAddWaiver = async (waiver: WaiverDocument) => {
    await createWaiverInDb(waiver);
  };

  const handleUpdateWaiver = async (
    id: string,
    patch: Partial<Omit<WaiverDocument, 'id' | 'createdBy'>>
  ) => {
    await updateWaiverInDb(id, patch);
  };

  const handleDeleteWaiver = async (id: string) => {
    await deleteWaiverInDb(id);
  };

  const handleSignWaiver = async (signature: WaiverSignatureRecord) => {
    await signWaiverInDb(signature);
    setSignatures((prev) =>
      prev.some((s) => s.id === signature.id) ? prev : [signature, ...prev]
    );
  };

  const handleAddTechnique = async (tech: Technique) => {
    await createTechniqueInDb(tech);
  };

  const handleUpdateTechnique = async (
    id: string,
    patch: Partial<Omit<Technique, 'id' | 'isBookmarked'>>
  ) => {
    await updateTechniqueInDb(id, patch);
  };

  const handleDeleteTechnique = async (id: string) => {
    await deleteTechniqueInDb(id);
  };

  const handleAddTransaction = async (txn: StripeTransaction) => {
    if (!currentUser) return;
    const targetMember = resolvedDependentAthlete || resolvedPreviewUser || currentUser;
    const targetUid =
      targetMember.id.startsWith('dep-') || targetMember.id.startsWith('fam-')
        ? (resolvedPreviewUser || currentUser).id
        : targetMember.id;
    await createTransactionInDb(targetUid, txn);
  };

  const handleDeleteTransaction = async (txnId: string) => {
    await deleteTransactionInDb(txnId);
  };

  const handleRecountFamily = async (scopeUserIds?: string[]) => {
    const baseUsers =
      usersRef.current.length > 0
        ? usersRef.current
        : [currentUser, ...effectiveManagedAthletes].filter((u): u is UserProfile =>
            Boolean(u)
          );
    if (baseUsers.length === 0) return;
    await recountAndPersistFamilyGroupsInDb(
      baseUsers,
      membershipConfigsRef.current,
      scopeUserIds
    );
  };

  const handlePurchaseMembership = async (
    type: MembershipType,
    amount: number,
    frequencyLabel?: string,
    tierConfig?: MembershipTierConfig,
    stripeSessionId?: string,
    stripePriceId?: string
  ) => {
    if (!currentUser) return;
    const targetMember = resolvedDependentAthlete || resolvedPreviewUser || currentUser;
    const targetUid =
      targetMember.id.startsWith('dep-') || targetMember.id.startsWith('fam-')
        ? (resolvedPreviewUser || currentUser).id
        : targetMember.id;
    const matchedCfg =
      tierConfig ||
      membershipConfigs.find((c) => c.type.trim().toLowerCase() === type.trim().toLowerCase());
    await purchaseMembershipInDb(
      targetUid,
      type,
      amount,
      targetMember.name || currentUser.name,
      frequencyLabel,
      {
        tierConfig: matchedCfg,
        stripeSessionId,
        stripePriceId,
      }
    );
    if (normalizeFamilyTier(type) || normalizeFamilyTier(targetMember.membershipType)) {
      usersRef.current = usersRef.current.map((u) =>
        u.id === targetUid
          ? {
              ...u,
              membershipType: type,
              purchasedMembershipRate: amount,
              status: u.status === 'suspended' ? 'suspended' : 'active',
            }
          : u
      );
      await handleRecountFamily([targetUid]);
    }
  };

  const handleUpdateMembershipConfig = async (cfg: MembershipTierConfig) => {
    await updateMembershipConfigInDb(cfg);
  };

  const handleDeleteMembershipConfig = async (idOrType: string) => {
    await deleteMembershipConfigInDb(idOrType);
  };

  const handleAddGearItem = async (item: GearItem) => {
    await createGearItemInDb(item);
  };

  const handleUpdateGearItem = async (id: string, patch: Partial<Omit<GearItem, 'id'>>) => {
    await updateGearItemInDb(id, patch);
  };

  const handleDeleteGearItem = async (id: string) => {
    await deleteGearItemInDb(id);
  };

  const handleUpdateMember = async (
    userId: string,
    patch: {
      displayName?: string;
      firstName?: string;
      lastName?: string;
      email?: string;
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
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      if (rosterSource === 'supabase') {
        const existing = usersRef.current.find((u) => u.id === userId);
        const isApproval =
          patch.status === 'active' &&
          (existing?.status === 'pending_approval' || existing?.linkStatus === 'pending_review');
        if (isApproval) {
          await approveSupabaseAthlete(userId, {
            role: patch.role,
            membershipType: patch.membershipType,
          });
        }
        const remainingPatch: Partial<UserProfile> & {
          displayName?: string;
          photoURL?: string;
        } = {
          ...(patch as any),
        };
        if (isApproval) {
          remainingPatch.onboarded = true;
          remainingPatch.linkStatus = 'verified';
          remainingPatch.linkReviewNotes = '';
          if (!remainingPatch.permissions) {
            remainingPatch.permissions = {
              videoLibrary: true,
              aiCoach: true,
              scheduleBooking: true,
              trainingJournal: true,
              digitalWaivers: true,
            };
          }
        }
        await updateSupabaseAthlete(userId, remainingPatch);
        const updatedList = usersRef.current.map((u) => {
          if (u.id !== userId) return u;
          return {
            ...u,
            ...(patch.displayName ? { name: patch.displayName } : {}),
            ...(patch.role ? { role: patch.role } : {}),
            ...(patch.membershipType ? { membershipType: patch.membershipType } : {}),
            ...(patch.belt ? { belt: patch.belt } : {}),
            ...(patch.stripes !== undefined ? { stripes: patch.stripes } : {}),
            ...(patch.beltPromotionDate !== undefined
              ? { beltPromotionDate: patch.beltPromotionDate }
              : {}),
            ...(patch.email ? { email: patch.email.trim().toLowerCase() } : {}),
            ...(patch.status ? { status: patch.status } : {}),
            ...(patch.permissions ? { permissions: patch.permissions } : {}),
            ...(isApproval
              ? {
                  onboarded: true,
                  linkStatus: 'verified' as const,
                  linkReviewNotes: undefined,
                  permissions: remainingPatch.permissions!,
                }
              : {}),
            ...(patch.dateOfBirth !== undefined ? { dateOfBirth: patch.dateOfBirth } : {}),
            ...(patch.joinedDate ? { joinedDate: patch.joinedDate } : {}),
          };
        });
        usersRef.current = updatedList;
        setUsers(updatedList);
        return { ok: true };
      }

      await updateMemberProfileAdminInDb(userId, patch);
      usersRef.current = usersRef.current.map((u) => {
        if (u.id !== userId) return u;
        return {
          ...u,
          ...(patch.displayName ? { name: patch.displayName } : {}),
          ...(patch.role ? { role: patch.role } : {}),
          ...(patch.membershipType ? { membershipType: patch.membershipType } : {}),
          ...(patch.belt ? { belt: patch.belt } : {}),
          ...(patch.stripes !== undefined ? { stripes: patch.stripes } : {}),
          ...(patch.beltPromotionDate !== undefined
            ? { beltPromotionDate: patch.beltPromotionDate }
            : {}),
          ...(patch.email ? { email: patch.email.trim().toLowerCase() } : {}),
          ...(patch.status ? { status: patch.status } : {}),
          ...(patch.dateOfBirth !== undefined ? { dateOfBirth: patch.dateOfBirth } : {}),
          ...(patch.joinedDate ? { joinedDate: patch.joinedDate } : {}),
        };
      });
      return { ok: true };
    } catch (err: any) {
      return {
        ok: false,
        error: sanitizeFriendlyErrorMessage(err, 'Failed to update member'),
      };
    }
  };

  const handleUpdateMemberPhone = async (
    userId: string,
    email: string,
    phone: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      if (rosterSource === 'supabase') {
        await updateSupabaseAthlete(userId, { phone });
        setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, phone } : u)));
        return { ok: true };
      }
      await updateMemberPrivatePhoneInDb(userId, email, phone);
      return { ok: true };
    } catch (err: any) {
      return {
        ok: false,
        error: sanitizeFriendlyErrorMessage(err, 'Failed to update phone'),
      };
    }
  };

  const handleDeleteMember = async (userId: string): Promise<{ ok: boolean; error?: string }> => {
    try {
      if (rosterSource === 'supabase') {
        await deleteSupabaseAthlete(userId);
        setUsers((prev) => prev.filter((u) => u.id !== userId));
      } else {
        await deleteMemberInDb(userId);
      }
      setPreviewUser((prev) => (prev?.id === userId ? null : prev));
      setActiveDependentAthlete((prev) => (prev?.id === userId ? null : prev));
      return { ok: true };
    } catch (err: any) {
      return {
        ok: false,
        error: sanitizeFriendlyErrorMessage(err, 'Failed to delete member'),
      };
    }
  };

  const handleLogout = async () => {
    await signOutAccount();
    setPreviewUser(null);
    setActiveDependentAthlete(null);
    setGuardianAthletesState([]);
    if (typeof window !== 'undefined') {
      if (window.location.pathname === '/checkin') {
        setActiveTab('checkin');
        return;
      }
      if (window.location.pathname === '/kiosk') {
        setActiveTab('kiosk');
        return;
      }
    }
    setActiveTab('profile');
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-4">
        <div className="text-xs font-mono uppercase tracking-widest text-zinc-400">
          Connecting to WTX Combatives Portal...
        </div>
      </div>
    );
  }

  const handleCheckVerification = async (): Promise<boolean> => {
    const refreshed = await reloadCurrentAuthUser();
    if (refreshed?.emailVerified) {
      setPendingVerificationEmail(null);
      setAuthChecking(true);
      setAuthReloadNonce((n) => n + 1);
      return true;
    }
    return false;
  };

  if (!currentUser) {
    return (
      <LoginGateway
        externalError={authError}
        pendingVerificationEmail={pendingVerificationEmail}
        onVerificationConfirmed={handleCheckVerification}
        loginConfig={portalConfig.loginScreen}
        isCheckInRedirect={activeTab === 'checkin'}
        isKioskRedirect={activeTab === 'kiosk'}
      />
    );
  }

  if (
    currentUser.role === 'member' &&
    currentUser.onboarded === false &&
    !currentUser.accountType &&
    canShowOnboardingForUid === currentUser.id &&
    !previewUser &&
    activeTab !== 'profile'
  ) {
    return (
      <FirstTimeOnboardingModal
        currentUser={currentUser}
        onCompleteOnboarding={async (patch) => {
          await updateUserSelfProfileInDb(currentUser.id, patch);
          let syncedStripeCustomerId = currentUser.stripeCustomerId;
          if (!isRealStripeCustomerId(syncedStripeCustomerId)) {
            const customerSync = await ensureStripeCustomerApi({
              email: patch.email || currentUser.email,
              name: patch.name || currentUser.name,
              phone: patch.phone || currentUser.phone,
              streetNumber: patch.streetNumber,
              streetName: patch.streetName,
              city: patch.city,
              state: patch.state,
              zipCode: patch.zipCode,
            }).catch(() => null);
            if (customerSync?.stripeCustomerId && isRealStripeCustomerId(customerSync.stripeCustomerId)) {
              syncedStripeCustomerId = customerSync.stripeCustomerId;
              await updateUserSelfProfileInDb(currentUser.id, {
                stripeCustomerId: syncedStripeCustomerId,
              }).catch(() => {});
            }
          }
          setCanShowOnboardingForUid(null);
          setCurrentUser((prev) =>
            prev
              ? {
                  ...prev,
                  ...patch,
                  ...(syncedStripeCustomerId ? { stripeCustomerId: syncedStripeCustomerId } : {}),
                  onboarded: true,
                }
              : null
          );
        }}
      />
    );
  }

  const isPrivileged = currentUser.role === 'admin';
  const activeSessionUser = resolvedDependentAthlete || resolvedPreviewUser || currentUser;
  const activeSessionIsPrivileged = activeSessionUser.role === 'admin';
  const sessionUnsignedWaiversCount = activeWaivers.filter(
    (w) => !hasSignedCurrentWaiverVersion(signatures, activeSessionUser.id, w)
  ).length;
  const isCheckInRoute = activeTab === 'checkin';
  const isKioskRoute = activeTab === 'kiosk';
  const isDataSheetsTab = activeTab === 'admin-datasheets';
  const isAdminSection = activeTab.startsWith('admin-') && !isDataSheetsTab;
  const activeAdminSection = (
    isAdminSection ? activeTab.replace('admin-', '') : 'athletes'
  ) as AdminMenuTab;

  const isMemberTabAllowed =
    (!resolvedPreviewUser && currentUser.role === 'admin' && (activeTab === 'dashboard' || isAdminSection || isDataSheetsTab)) ||
    isCheckInRoute ||
    isKioskRoute ||
    (hasLockedWaiverGate && activeTab === 'waivers') ||
    isUserMenuAllowed(activeSessionUser, activeTab, membershipConfigs);

  if (isCheckInRoute) {
    return (
      <CheckInLandingView
        currentUser={currentUser || activeSessionUser}
        classes={hydratedClasses}
        onMarkAttendance={handleMarkClassAttendance}
        onNavigateTab={(tab) => {
          if (typeof window !== 'undefined') {
            window.history.pushState({}, '', '/');
          }
          setActiveTab(tab);
        }}
      />
    );
  }

  if (isKioskRoute) {
    if (!isPrivileged) {
      return (
        <div className="min-h-screen bg-zinc-950 text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-zinc-900 border border-zinc-800 rounded-3xl p-8 text-center space-y-5 shadow-2xl">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-black uppercase tracking-wide text-white">
                Staff Sign-In Required for Door Kiosk
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                The door check-in tablet must be signed in with a Coach or Admin account. Signed in currently as{' '}
                <strong className="text-zinc-200">{currentUser.name}</strong>.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.history.pushState({}, '', '/');
                  }
                  setActiveTab(currentUser.role === 'admin' ? 'dashboard' : 'profile');
                }}
                className="flex-1 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold"
              >
                Member Portal
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex-1 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider"
              >
                Switch to Staff Account
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <KioskView
        users={users}
        classes={hydratedClasses}
        portalConfig={portalConfig}
        onKioskCheckIn={handleKioskCheckIn}
        onExitKiosk={() => {
          if (typeof window !== 'undefined') {
            window.history.pushState({}, '', '/');
          }
          setActiveTab('admin-classes');
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-black text-zinc-100 flex flex-col font-sans selection:bg-red-600 selection:text-white">
      {resolvedDependentAthlete && (
        <div className="bg-emerald-600 text-white px-4 py-2 text-xs font-bold shadow-md sticky top-0 z-50">
          <div className="max-w-[1600px] 2xl:max-w-[1720px] mx-auto flex items-center justify-between gap-3">
            <span>
              Viewing portal as student athlete: <strong>{resolvedDependentAthlete.name}</strong> ({resolvedDependentAthlete.membershipType})
            </span>
            <button
              type="button"
              onClick={() => setActiveDependentAthlete(null)}
              className="px-3 py-1 rounded-lg bg-black/30 hover:bg-black/50 text-white text-[11px] font-bold uppercase transition-colors shrink-0"
            >
              Switch Back to Guardian Account
            </button>
          </div>
        </div>
      )}
      {resolvedPreviewUser && (
        <div className="bg-amber-500 text-zinc-950 px-4 py-2.5 font-bold text-xs sticky top-0 z-50 shadow-lg">
          <div className="max-w-[1600px] 2xl:max-w-[1720px] mx-auto flex items-center justify-between gap-3">
            <span className="truncate">
              Viewing portal preview as <strong>{resolvedPreviewUser.name}</strong> ({resolvedPreviewUser.membershipType}) · Interactive test mode — test menus, class registration, profile edits, and actions as this profile.
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveDependentAthlete(null);
                setPreviewUser(null);
                setActiveTab('admin-athletes');
              }}
              className="px-3.5 py-1 rounded-lg bg-zinc-950 text-white text-xs font-black uppercase tracking-wider hover:bg-zinc-800 shrink-0 shadow"
            >
              Exit Preview Mode
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 w-full max-w-[1600px] 2xl:max-w-[1720px] mx-auto flex min-w-0 lg:border-x border-zinc-800/80 bg-zinc-950 shadow-2xl">
        <Sidebar
          currentUser={activeSessionUser}
          activeTab={activeTab}
          setActiveTab={handleSetActiveTab}
          unsignedWaiversCount={sessionUnsignedWaiversCount}
          pendingApprovalCount={pendingApprovalCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          portalConfig={portalConfig}
          membershipConfigs={membershipConfigs}
          waiverGateLocked={hasLockedWaiverGate}
        />

        <div className="flex-1 flex flex-col min-w-0 bg-zinc-950">
          <Navbar
            currentUser={activeSessionUser}
            activeTab={activeTab}
            setActiveTab={handleSetActiveTab}
            onLogout={handleLogout}
            onOpenMobileMenu={() => setMobileMenuOpen(true)}
            waiverGateLocked={hasLockedWaiverGate}
            portalConfig={portalConfig}
          />

          <div className="flex-1 w-full px-4 sm:px-6 lg:px-8 py-5 sm:py-6">
            <main className="w-full space-y-6">
          {activeSessionUser.role !== 'admin' &&
            (activeSessionUser.status === 'pending_approval' ||
              activeSessionUser.linkStatus === 'pending_review') && (
              <div className="p-4 rounded-xl border bg-amber-500/10 border-amber-500/35 text-amber-200 flex items-start gap-3 text-xs font-bold">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  {activeSessionUser.linkStatus === 'pending_review' ? (
                    <span>
                      Profile Link Pending Admin Review — Your email matched an imported academy profile. Coach Jerimie will verify and activate full member access shortly.
                    </span>
                  ) : (
                    <span>
                      Trial Membership Pending Approval — Your profile is queued in Athletes Roster &amp; Trial Approvals for coach review.
                    </span>
                  )}
                </div>
              </div>
            )}
          {stripeReturnBanner && (
            <div
              className={`mb-6 p-4 rounded-xl border flex items-center justify-between gap-3 text-xs font-bold ${
                stripeReturnBanner.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-red-600/15 border-red-600/40 text-red-300'
              }`}
            >
              <div className="flex items-center gap-2.5">
                {stripeReturnBanner.type === 'success' ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
                )}
                <span>{stripeReturnBanner.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setStripeReturnBanner(null)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {/* Global Trial Expiration Banner for Non-Admin Members: ONLY for Trial Members whose 7-day trial has concluded */}
          {activeSessionUser.role !== 'admin' &&
            String(activeSessionUser.membershipType || '').trim().toLowerCase() === 'trial member' &&
            (() => {
              const trialStart = activeSessionUser.trialStartDate
                ? new Date(activeSessionUser.trialStartDate)
                : new Date(activeSessionUser.joinedDate || Date.now());
              const diffDays = Math.floor(
                (Date.now() - trialStart.getTime()) / (1000 * 60 * 60 * 24)
              );
              if (diffDays >= 7) {
                return (
                  <div className="mb-6 p-4 rounded-xl bg-zinc-900 border border-red-600/50 shadow-lg shadow-red-600/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-lg bg-red-600/20 border border-red-600/40 flex items-center justify-center text-red-500 shrink-0 font-bold">
                        !
                      </div>
                      <div>
                        <div className="text-xs font-black uppercase text-white tracking-wide">
                          Your 7-Day Free Trial Has Ended
                        </div>
                        <p className="text-xs text-zinc-300">
                          Please choose a membership plan from the store or speak with academy administration to continue mat access.
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleSetActiveTab('membership-store')}
                        className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider transition-colors shrink-0 shadow"
                      >
                        Choose Plan →
                      </button>
                    </div>
                  </div>
                );
              }
              return null;
            })()}

          {!isMemberTabAllowed && (() => {
            const isTrial = String(activeSessionUser.membershipType || '').trim().toLowerCase() === 'trial member';
            const trialStart = activeSessionUser.trialStartDate
              ? new Date(activeSessionUser.trialStartDate)
              : new Date(activeSessionUser.joinedDate || Date.now());
            const diffDays = Math.floor(
              (Date.now() - trialStart.getTime()) / (1000 * 60 * 60 * 24)
            );
            const isTrialExpired = isTrial && diffDays >= 7;

            return (
              <div className="mb-8 p-8 rounded-2xl bg-zinc-900 border border-red-600/40 text-center space-y-4 max-w-xl mx-auto">
                <div className="w-12 h-12 rounded-2xl bg-red-600/15 border border-red-600/35 flex items-center justify-center text-red-400 mx-auto">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-black uppercase tracking-wide text-white">
                    Section Restricted
                  </h2>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {isTrialExpired ? (
                      <>
                        Your 7-day free trial has concluded. Please select a membership plan to unlock all academy training sections.
                      </>
                    ) : (
                      <>
                        Your current account ({activeSessionUser.membershipType || 'Standard'}) does not include access to this menu section.
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleSetActiveTab(
                        activeSessionUser.role === 'admin' && !previewUser ? 'dashboard' : 'profile'
                      )
                    }
                    className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold"
                  >
                    {activeSessionUser.role === 'admin' && !previewUser
                      ? 'Return to Dashboard'
                      : 'Return to Profile'}
                  </button>
                  {isTrialExpired && isUserMenuAllowed(activeSessionUser, 'membership-store', membershipConfigs) && (
                    <button
                      type="button"
                      onClick={() => handleSetActiveTab('membership-store')}
                      className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider"
                    >
                      Browse Membership Plans →
                    </button>
                  )}
                </div>
              </div>
            );
          })()}

          {activeTab === 'dashboard' &&
            isMemberTabAllowed &&
            currentUser.role === 'admin' &&
            !previewUser && (
              <AcademyDashboard
                users={users}
                classes={hydratedClasses}
                transactions={transactions}
                membershipConfigs={membershipConfigs}
                unsignedWaiversCount={unsignedWaiversCount}
                bannerConfig={portalConfig.dashboardBanner}
                onNavigate={handleSetActiveTab}
                onOpenAddMember={() => {
                  handleSetActiveTab('admin-athletes');
                  setIsAddMemberOpen(true);
                }}
                onAddTransaction={handleAddTransaction}
                onUpdateMember={async (userId, patch) => {
                  await updateMemberProfileAdminInDb(userId, patch);
                }}
              />
            )}

          {activeTab === 'news' && isMemberTabAllowed && (
            <NewsView announcements={announcements} />
          )}

          {activeTab === 'schedule' && isMemberTabAllowed && (
            <ScheduleView
              currentUser={activeSessionUser}
              classes={hydratedClasses}
              users={users}
              managedAthletes={effectiveManagedAthletes}
              curriculumPrograms={curriculumPrograms}
              portalIntegrations={portalIntegrations}
              onSavePortalIntegrations={
                currentUser.role === 'admin' && !resolvedPreviewUser
                  ? savePortalIntegrationsInDb
                  : undefined
              }
              onToggleBooking={handleToggleBooking}
              onSaveAthleteBookings={handleSaveAthleteBookings}
              onAddClass={activeSessionIsPrivileged ? handleAddClass : undefined}
              onUpdateClass={activeSessionIsPrivileged ? handleUpdateClass : undefined}
              onDeleteClass={activeSessionIsPrivileged ? handleDeleteClass : undefined}
              onMarkClassAttendance={
                activeSessionIsPrivileged ? handleMarkClassAttendance : undefined
              }
              onNavigateTab={handleSetActiveTab}
            />
          )}

          {activeTab === 'techniques' && isMemberTabAllowed && (
            <TechniqueLibrary
              currentUser={activeSessionUser}
              programs={videoPrograms}
              categories={videoCategories}
              videoTechniques={videoTechniques}
              videos={videoEntries}
              onCreateProgram={
                activeSessionIsPrivileged ? (prog) => createVideoProgramInDb(prog) : undefined
              }
            />
          )}

          {activeTab === 'belts' && isMemberTabAllowed && (
            <CurriculumView
              currentUser={activeSessionUser}
              curriculumPrograms={curriculumPrograms}
              videoEntries={videoEntries}
            />
          )}

          {activeTab === 'waivers' && isMemberTabAllowed && (
            <WaiverPortal
              currentUser={activeSessionUser}
              viewerUser={resolvedPreviewUser || currentUser}
              managedAthletes={effectiveManagedAthletes}
              waivers={waivers}
              signatures={signatures}
              requiredWaiverIds={requiredUnsignedWaivers.map((w) => w.id)}
              isLockedGate={hasLockedWaiverGate}
              autoOpenWaiver={autoOpenWaiver}
              fallbackLogoUrl={portalConfig.menuLogoUrl}
              onClearAutoOpen={() => setAutoOpenWaiver(null)}
              onSignWaiver={handleSignWaiver}
            />
          )}

          {activeTab === 'family' && isMemberTabAllowed && (
            <FamilyView
              currentUser={resolvedPreviewUser || currentUser}
              managedAthletes={effectiveManagedAthletes}
              allUsers={users}
              membershipConfigs={membershipConfigs}
              onUpdateUser={async (patch) => {
                const subject = resolvedPreviewUser || currentUser;
                if (resolvedPreviewUser && currentUser.role === 'admin') {
                  await updateMemberProfileAdminInDb(subject.id, patch);
                  setPreviewUser((prev) => (prev ? { ...prev, ...patch } : null));
                } else {
                  await updateUserSelfProfileInDb(subject.id, patch);
                  setCurrentUser((prev) => (prev ? { ...prev, ...patch } : null));
                }
              }}
              onSelectAthleteContext={(depUser) => {
                setActiveDependentAthlete(depUser);
                if (depUser) setActiveTab('profile');
              }}
              onRecountFamily={handleRecountFamily}
              activeContextDependentId={resolvedDependentAthlete?.id}
            />
          )}

          {activeTab === 'messages' && isMemberTabAllowed && (
            <MessagesView
              currentUser={activeSessionUser}
              logs={logs}
              onAddLog={handleAddLog}
              academyContact={portalConfig.academyContact}
              classes={hydratedClasses}
            />
          )}

          {(activeTab === 'gear' || activeTab === 'membership-store') && isMemberTabAllowed && (
            <GearStoreView
              key={activeTab}
              currentUser={activeSessionUser}
              familyAccountHolder={resolvedPreviewUser || currentUser}
              gearItems={gearItems}
              membershipConfigs={membershipConfigs}
              allUsers={Array.from(
                new Map(
                  [
                    resolvedPreviewUser || currentUser,
                    ...users,
                    ...effectiveManagedAthletes,
                  ].map((u) => [u.id, u])
                ).values()
              )}
              initialTab={activeTab === 'membership-store' ? 'Memberships' : 'All'}
              stripePublishableKey={
                portalIntegrations.stripePublishableKey ||
                DEFAULT_PORTAL_INTEGRATIONS.stripePublishableKey
              }
              onPurchaseGear={handleAddTransaction}
              onPurchaseMembership={handlePurchaseMembership}
              onRecountFamily={handleRecountFamily}
              onNavigateTab={handleSetActiveTab}
            />
          )}

          {activeTab === 'profile' && isMemberTabAllowed && (
            <ProfileView
              currentUser={activeSessionUser}
              viewerUser={resolvedPreviewUser || currentUser}
              canAdminWrite={currentUser.role === 'admin'}
              allUsers={users}
              managedAthletes={effectiveManagedAthletes}
              requirements={requirements}
              beltProgressMap={beltProgressMap}
              onSelectManagedAthlete={(ath) => {
                setActiveDependentAthlete(ath);
                setActiveTab('profile');
              }}
              onToggleUserRequirement={async (athleteId, reqId, completed, fallbackReq) => {
                await toggleMemberBeltProgressInDb(athleteId, reqId, completed, fallbackReq);
                if (athleteId === activeSessionUser.id) {
                  setBeltProgressMap((prev) => ({ ...prev, [reqId]: completed }));
                }
              }}
              onUpdateMemberRate={async (userId, customRate) => {
                await updateMemberProfileAdminInDb(userId, { customMembershipRate: customRate });
                setUsers((prev) =>
                  prev.map((u) =>
                    u.id === userId
                      ? {
                          ...u,
                          ...(customRate === null
                            ? { customMembershipRate: undefined }
                            : { customMembershipRate: customRate }),
                        }
                      : u
                  )
                );
                if (currentUser.id === userId) {
                  setCurrentUser((prev) =>
                    prev
                      ? {
                          ...prev,
                          ...(customRate === null
                            ? { customMembershipRate: undefined }
                            : { customMembershipRate: customRate }),
                        }
                      : null
                  );
                }
                if (previewUser?.id === userId) {
                  setPreviewUser((prev) =>
                    prev
                      ? {
                          ...prev,
                          ...(customRate === null
                            ? { customMembershipRate: undefined }
                            : { customMembershipRate: customRate }),
                        }
                      : null
                  );
                }
              }}
              waivers={waivers}
              signatures={signatures}
              transactions={transactions}
              classes={hydratedClasses}
              announcements={announcements}
              gearItems={gearItems}
              membershipConfigs={membershipConfigs}
              fallbackLogoUrl={portalConfig.menuLogoUrl}
              onSignWaiver={handleSignWaiver}
              onDeleteTransaction={
                activeSessionUser.role === 'admin' ? handleDeleteTransaction : undefined
              }
              onNavigateTab={handleSetActiveTab}
              onToggleBooking={handleToggleBooking}
              onSaveAthleteBookings={handleSaveAthleteBookings}
              onUpdateCurrentUser={(updated) => {
                if (updated.id === currentUser.id) {
                  setCurrentUser(updated);
                }
                if (previewUser?.id === updated.id) {
                  setPreviewUser(updated);
                }
                if (activeDependentAthlete?.id === updated.id) {
                  setActiveDependentAthlete(updated);
                }
                setGuardianAthletesState((prev) =>
                  prev.map((a) => (a.id === updated.id ? updated : a))
                );
                setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
              }}
            />
          )}

          {isDataSheetsTab && isPrivileged && (
            <BackendDataSheets
              users={users}
              rosterSource={rosterSource}
              onRefreshSupabaseAthletes={async () => {
                const fresh = await fetchSupabaseAthletes();
                setUsers(fresh);
              }}
              onImportRosterToSupabase={async () => {
                const res = await syncFirestoreRosterToSupabase(users);
                const fresh = await fetchSupabaseAthletes();
                if (fresh.length > 0) setUsers(fresh);
                return res;
              }}
              requirements={requirements}
              classes={classes}
              techniques={techniques}
              announcements={announcements}
              waivers={waivers}
              membershipConfigs={membershipConfigs}
              gearItems={gearItems}
              curriculumPrograms={curriculumPrograms}
              videoEntries={videoEntries}
              onAddRequirement={handleAddRequirement}
              onUpdateRequirement={handleUpdateRequirement}
              onDeleteRequirement={handleDeleteRequirement}
              onUpdateMember={async (userId, patch) => {
                const res = await handleUpdateMember(userId, patch);
                if (!res.ok) throw new Error(res.error || 'Failed to update member');
              }}
              onAddClass={handleAddClass}
              onUpdateClass={handleUpdateClass}
              onDeleteClass={handleDeleteClass}
              onDeleteAllClasses={handleDeleteAllClasses}
              onAddTechnique={handleAddTechnique}
              onUpdateTechnique={handleUpdateTechnique}
              onDeleteTechnique={handleDeleteTechnique}
              onAddAnnouncement={handleAddAnnouncement}
              onUpdateAnnouncement={handleUpdateAnnouncement}
              onDeleteAnnouncement={handleDeleteAnnouncement}
              onDeleteAllAnnouncements={handleDeleteAllAnnouncements}
              onAddWaiver={handleAddWaiver}
              onUpdateWaiver={handleUpdateWaiver}
              onDeleteWaiver={handleDeleteWaiver}
              onUpdateMembershipConfig={handleUpdateMembershipConfig}
              onAddGearItem={handleAddGearItem}
              onUpdateGearItem={handleUpdateGearItem}
              onDeleteGearItem={handleDeleteGearItem}
            />
          )}

          {isAdminSection && isPrivileged && (
            <AdminPanel
              activeSection={activeAdminSection}
              rosterSource={rosterSource}
              onRefreshSupabaseAthletes={async () => {
                const fresh = await fetchSupabaseAthletes();
                setUsers(fresh);
              }}
              announcements={announcements}
              onAddAnnouncement={handleAddAnnouncement}
              onDeleteAnnouncement={handleDeleteAnnouncement}
              onDeleteAllAnnouncements={handleDeleteAllAnnouncements}
              users={users}
              onUpdateMember={handleUpdateMember}
              onUpdateMemberPhone={handleUpdateMemberPhone}
              onDeleteMember={handleDeleteMember}
              onOpenDataSheets={() => setActiveTab('admin-datasheets')}
              onOpenKiosk={() => {
                if (typeof window !== 'undefined') {
                  window.history.pushState({}, '', '/kiosk');
                }
                setActiveTab('kiosk');
              }}
              techniques={techniques}
              onAddTechnique={handleAddTechnique}
              onDeleteTechnique={handleDeleteTechnique}
              videoPrograms={videoPrograms}
              videoCategories={videoCategories}
              videoTechniques={videoTechniques}
              videoEntries={videoEntries}
              onCreateVideoProgram={createVideoProgramInDb}
              onUpdateVideoProgram={updateVideoProgramInDb}
              onDeleteVideoProgram={deleteVideoProgramCascadeInDb}
              onCreateVideoCategory={createVideoCategoryInDb}
              onUpdateVideoCategory={updateVideoCategoryInDb}
              onDeleteVideoCategory={deleteVideoCategoryCascadeInDb}
              onCreateVideoTechnique={createVideoTechniqueInDb}
              onUpdateVideoTechnique={updateVideoTechniqueInDb}
              onDeleteVideoTechnique={deleteVideoTechniqueCascadeInDb}
              onCreateVideoEntry={createVideoEntryInDb}
              onUpdateVideoEntry={updateVideoEntryInDb}
              onDeleteVideoEntry={deleteVideoEntryInDb}
              classes={classes}
              onAddClass={handleAddClass}
              onUpdateClass={handleUpdateClass}
              onDeleteClass={handleDeleteClass}
              onDeleteAllClasses={handleDeleteAllClasses}
              onCheckInClass={handleCheckInClass}
              onMarkClassAttendance={handleMarkClassAttendance}
              onRemoveClassReservation={
                currentUser.role === 'admin'
                  ? async (cls, athleteId) => {
                      await handleSaveAthleteBookings(cls, [], [athleteId]);
                    }
                  : undefined
              }
              curriculumPrograms={curriculumPrograms}
              onSaveCurriculumProgram={handleSaveCurriculumProgram}
              requirements={requirements}
              onAddRequirement={handleAddRequirement}
              onDeleteRequirement={handleDeleteRequirement}
              transactions={transactions}
              broadcastEmails={broadcastEmails}
              onDeleteTransaction={
                currentUser.role === 'admin' ? handleDeleteTransaction : undefined
              }
              waivers={waivers}
              signatures={signatures}
              onAddWaiver={handleAddWaiver}
              onUpdateWaiver={handleUpdateWaiver}
              onDeleteWaiver={handleDeleteWaiver}
              membershipConfigs={membershipConfigs}
              onUpdateMembershipConfig={handleUpdateMembershipConfig}
              onDeleteMembershipConfig={handleDeleteMembershipConfig}
              gearItems={gearItems}
              onAddGearItem={handleAddGearItem}
              onUpdateGearItem={handleUpdateGearItem}
              onDeleteGearItem={handleDeleteGearItem}
              isAddMemberOpen={isAddMemberOpen}
              setIsAddMemberOpen={setIsAddMemberOpen}
              portalConfig={portalConfig}
              portalIntegrations={portalIntegrations}
              onSavePortalConfig={savePortalConfigInDb}
              onSavePortalIntegrations={savePortalIntegrationsInDb}
              onPreviewUser={(usr) => {
                setActiveDependentAthlete(null);
                setPreviewUser(usr);
                setActiveTab('profile');
              }}
              onRecountFamily={handleRecountFamily}
            />
          )}
          </main>
          </div>
        </div>
      </div>
      <OfflineIndicator />
    </div>
);
}
