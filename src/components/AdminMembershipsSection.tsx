import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BillingFrequency,
  GearItem,
  MemberPermissions,
  MembershipPricingOption,
  MembershipStoreCategory,
  MembershipTierConfig,
  PortalMenuId,
  UserProfile,
} from '../types';
import {
  compressProductImageFile,
  fetchStripeCatalogFromApi,
  fetchStripeStatusFromApi,
  isProtectedMembershipDoc,
  isRealStripePriceId,
  isRealStripeProductId,
  postProductToStripeApi,
  pushLocalMembershipsToStripeInDb,
  replaceEntireStoreFromStripeInDb,
  replaceMembershipsFromStripeInDb,
  StripeKeyMode,
  toSafeDocId,
} from '../services/firestoreSheets';
import {
  getEffectiveMembershipCategories,
  MEMBERSHIP_ADMIN_TABS,
  MEMBERSHIP_CATEGORY_LABELS,
  VALID_MEMBERSHIP_STORE_CATEGORIES,
} from '../utils/membershipCategories';
import {
  getDefaultAllowedMenusForTier,
  getEffectiveAllowedMenus,
  PORTAL_MENU_OPTIONS,
  syncPermissionsFromAllowedMenus,
  VALID_PORTAL_MENU_IDS,
} from '../utils/menuPermissions';
import { ProductThumbnail } from './ProductThumbnail';
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  FolderOpen,
  ImagePlus,
  LayoutGrid,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';

interface AdminMembershipsSectionProps {
  membershipConfigs: MembershipTierConfig[];
  gearItems?: GearItem[];
  users: UserProfile[];
  onSaveMembershipConfig: (cfg: MembershipTierConfig) => Promise<void>;
  onDeleteMembershipConfig: (idOrType: string) => Promise<void>;
  onUpdateMember?: (
    userId: string,
    patch: { permissions?: MemberPermissions; allowedMenus?: PortalMenuId[] }
  ) => Promise<any>;
}

type MembershipAdminTab = 'all' | MembershipStoreCategory;

const COLOR_SWATCHES = [
  '#dc2626',
  '#06b6d4',
  '#2563eb',
  '#9333ea',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#64748b',
];

const FREQUENCY_PRESETS: {
  id: string;
  label: string;
  interval: BillingFrequency;
  intervalCount: number;
}[] = [
  { id: 'month-1', label: 'Monthly', interval: 'month', intervalCount: 1 },
  { id: 'month-3', label: 'Every 3 Months', interval: 'month', intervalCount: 3 },
  { id: 'month-6', label: 'Every 6 Months', interval: 'month', intervalCount: 6 },
  { id: 'year-1', label: 'Yearly (Annual)', interval: 'year', intervalCount: 1 },
  { id: 'week-1', label: 'Weekly', interval: 'week', intervalCount: 1 },
  { id: 'week-2', label: 'Every 2 Weeks', interval: 'week', intervalCount: 2 },
  { id: 'one_time-1', label: 'One-Time Payment', interval: 'one_time', intervalCount: 1 },
];

function getFrequencyKey(opt: MembershipPricingOption): string {
  return `${opt.interval}-${opt.intervalCount || 1}`;
}

export function formatIntervalText(interval: BillingFrequency, count = 1): string {
  if (interval === 'one_time') return 'one-time';
  if (count === 1) return `/ ${interval}`;
  return `/ ${count} ${interval}s`;
}

export const AdminMembershipsSection: React.FC<AdminMembershipsSectionProps> = ({
  membershipConfigs,
  gearItems = [],
  users,
  onSaveMembershipConfig,
  onDeleteMembershipConfig,
  onUpdateMember,
}) => {
  const [activeTab, setActiveTab] = useState<MembershipAdminTab>('all');
  const [syncingStripe, setSyncingStripe] = useState(false);
  const [pushingToStripe, setPushingToStripe] = useState(false);
  const [syncingEntireStore, setSyncingEntireStore] = useState(false);
  const [savingPlan, setSavingPlan] = useState(false);
  const [savingCategoriesKey, setSavingCategoriesKey] = useState<string | null>(null);
  const [savingMenusKey, setSavingMenusKey] = useState<string | null>(null);
  const [uploadingThumbKey, setUploadingThumbKey] = useState<string | null>(null);
  const [togglingVisibilityKey, setTogglingVisibilityKey] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [stripeStatus, setStripeStatus] = useState<{
    loading: boolean;
    stripeConfigured: boolean;
    stripeMode: StripeKeyMode;
    liveCheckOk?: boolean;
    error?: string;
  }>({
    loading: true,
    stripeConfigured: false,
    stripeMode: 'unconfigured',
  });
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const autoHydratedMemImagesRef = useRef(false);

  const refreshStripeStatus = async () => {
    try {
      const res = await fetchStripeStatusFromApi();
      setStripeStatus({
        loading: false,
        stripeConfigured: res.stripeConfigured,
        stripeMode: res.stripeMode,
        liveCheckOk: res.liveCheckOk,
        error: res.liveCheckError || res.error,
      });
    } catch (err: any) {
      setStripeStatus({
        loading: false,
        stripeConfigured: false,
        stripeMode: 'unconfigured',
        liveCheckOk: false,
        error: err?.message,
      });
    }
  };

  useEffect(() => {
    refreshStripeStatus();
  }, []);

  const unsyncedMembershipCount = useMemo(
    () =>
      membershipConfigs.filter(
        (c) =>
          !isProtectedMembershipDoc(c.id, c.type) &&
          (!isRealStripeProductId(c.stripeProductId) || !isRealStripePriceId(c.stripePriceId))
      ).length,
    [membershipConfigs]
  );

  const nonProtectedCount = useMemo(
    () => membershipConfigs.filter((c) => !isProtectedMembershipDoc(c.id, c.type)).length,
    [membershipConfigs]
  );

  // Details Modal
  const [selectedConfigKey, setSelectedConfigKey] = useState<string | null>(null);
  const selectedConfig = useMemo(
    () =>
      membershipConfigs.find((c) => (c.id || c.type) === selectedConfigKey) || null,
    [membershipConfigs, selectedConfigKey]
  );

  // Add/Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingOriginalId, setEditingOriginalId] = useState<string | null>(null);
  const [planName, setPlanName] = useState('');
  const [planDescription, setPlanDescription] = useState('');
  const [planImageUrl, setPlanImageUrl] = useState('');
  const [uploadedImageDataUrl, setUploadedImageDataUrl] = useState('');
  const [clearImageFlag, setClearImageFlag] = useState(false);
  const [planColor, setPlanColor] = useState('#dc2626');
  const [planAvailableInStore, setPlanAvailableInStore] = useState(true);
  const [planCategories, setPlanCategories] = useState<MembershipStoreCategory[]>(['enforcer']);
  const [planStripeProductId, setPlanStripeProductId] = useState('');
  const [planPermissions, setPlanPermissions] = useState<MemberPermissions>({
    videoLibrary: true,
    aiCoach: true,
    scheduleBooking: true,
    trainingJournal: true,
    digitalWaivers: true,
  });
  const [planAllowedMenus, setPlanAllowedMenus] = useState<PortalMenuId[]>([
    ...VALID_PORTAL_MENU_IDS,
  ]);
  const [pricingOptions, setPricingOptions] = useState<MembershipPricingOption[]>([
    {
      id: `opt-${Date.now()}`,
      label: 'Monthly Auto-Pay',
      amount: 155,
      interval: 'month',
      intervalCount: 1,
    },
  ]);



  const handleSeedFamilyLadders = async () => {
    setStatusBanner(null);
    try {
      const guardianTier: MembershipTierConfig = {
        id: toSafeDocId('Guardian'),
        type: 'Guardian',
        description: 'Family Guardian Membership with tiered family member discounts.',
        monthlyTuition: 180,
        color: '#9333ea',
        defaultPermissions: { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
        allowedMenus: ['dashboard', 'schedule', 'techniques', 'news', 'belts', 'waivers', 'family', 'membership-store', 'gear', 'profile'],
        storeCategories: ['guardian'],
        isAvailableInStore: true,
        pricingOptions: [
          { id: 'g-1-ad', label: '1st Spot (Adult)', amount: 180, interval: 'month', intervalCount: 1, ageGroup: 'adult' },
          { id: 'g-1-yth', label: '1st Spot (Youth)', amount: 150, interval: 'month', intervalCount: 1, ageGroup: 'youth' },
          { id: 'g-2-ad', label: '2nd Spot (Adult)', amount: 120, interval: 'month', intervalCount: 1, ageGroup: 'adult' },
          { id: 'g-2-yth', label: '2nd Spot (Youth)', amount: 100, interval: 'month', intervalCount: 1, ageGroup: 'youth' },
          { id: 'g-3-ad', label: '3rd Spot (Adult)', amount: 50, interval: 'month', intervalCount: 1, ageGroup: 'adult' },
          { id: 'g-3-yth', label: '3rd Spot (Youth)', amount: 20, interval: 'month', intervalCount: 1, ageGroup: 'youth' },
          { id: 'g-4-free', label: '4th+ Spot (Free)', amount: 0, interval: 'month', intervalCount: 1, ageGroup: 'all' },
        ],
      };

      const responderTier: MembershipTierConfig = {
        id: toSafeDocId('Responder / Military Service Member'),
        type: 'Responder / Military Service Member',
        description: 'First responder and military service member family ladder.',
        monthlyTuition: 160,
        color: '#ef4444',
        defaultPermissions: { videoLibrary: true, aiCoach: true, scheduleBooking: true, trainingJournal: true, digitalWaivers: true },
        allowedMenus: ['dashboard', 'schedule', 'techniques', 'news', 'belts', 'waivers', 'family', 'membership-store', 'gear', 'profile'],
        storeCategories: ['responder'],
        isAvailableInStore: true,
        pricingOptions: [
          { id: 'r-1-ad', label: '1st Spot (Adult)', amount: 160, interval: 'month', intervalCount: 1, ageGroup: 'adult' },
          { id: 'r-1-yth', label: '1st Spot (Youth)', amount: 160, interval: 'month', intervalCount: 1, ageGroup: 'youth' },
          { id: 'r-2-ad', label: '2nd Spot (Adult)', amount: 110, interval: 'month', intervalCount: 1, ageGroup: 'adult' },
          { id: 'r-2-yth', label: '2nd Spot (Youth)', amount: 80, interval: 'month', intervalCount: 1, ageGroup: 'youth' },
          { id: 'r-3-ad', label: '3rd Spot (Adult)', amount: 50, interval: 'month', intervalCount: 1, ageGroup: 'adult' },
          { id: 'r-3-yth', label: '3rd Spot (Youth)', amount: 50, interval: 'month', intervalCount: 1, ageGroup: 'youth' },
          { id: 'r-4-free', label: '4th+ Spot (Free)', amount: 0, interval: 'month', intervalCount: 1, ageGroup: 'all' },
        ],
      };

      await onSaveMembershipConfig(guardianTier);
      await onSaveMembershipConfig(responderTier);

      setStatusBanner({
        type: 'success',
        text: 'Family pricing ladders (Guardian & Responder / Military Service Member) seeded and saved successfully with spots 1 through 4+!',
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to seed family pricing ladders',
      });
    }
  };

  const filteredConfigs = useMemo(() => {
    if (activeTab === 'all') return membershipConfigs;
    return membershipConfigs.filter((cfg) =>
      getEffectiveMembershipCategories(cfg).includes(activeTab)
    );
  }, [membershipConfigs, activeTab]);

  // Auto-hydrate missing or updated Stripe membership thumbnails onto local configs
  useEffect(() => {
    if (autoHydratedMemImagesRef.current || membershipConfigs.length === 0) return;
    const hasStripeLinked = membershipConfigs.some((c) => Boolean(c.stripeProductId));
    if (!hasStripeLinked) return;
    autoHydratedMemImagesRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const resp = await fetchStripeCatalogFromApi();
        if (cancelled || !resp.stripeConfigured || resp.error || !Array.isArray(resp.memberships)) {
          return;
        }
        for (const sm of resp.memberships) {
          const freshImg = typeof sm?.imageUrl === 'string' ? sm.imageUrl.trim() : '';
          if (!freshImg) continue;
          const local = membershipConfigs.find(
            (c) =>
              (sm.stripeProductId && c.stripeProductId === sm.stripeProductId) ||
              c.type.trim().toLowerCase() === String(sm.type || '').trim().toLowerCase()
          );
          if (!local || isProtectedMembershipDoc(local.id, local.type)) continue;
          const curImg = (local.imageUrl || '').trim();
          if (!curImg || (curImg.startsWith('http') && curImg !== freshImg)) {
            await onSaveMembershipConfig({ ...local, imageUrl: freshImg });
          }
        }
      } catch {
        // Non-blocking background sync
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [membershipConfigs, onSaveMembershipConfig]);

  const openAddModal = () => {
    setEditingOriginalId(null);
    setPlanName('');
    setPlanDescription('');
    setPlanImageUrl('');
    setUploadedImageDataUrl('');
    setClearImageFlag(false);
    setPlanColor('#dc2626');
    setPlanAvailableInStore(true);
    setPlanCategories([activeTab === 'all' ? 'enforcer' : activeTab]);
    setPlanStripeProductId('');
    const defaultPerms: MemberPermissions = {
      videoLibrary: true,
      aiCoach: true,
      scheduleBooking: true,
      trainingJournal: true,
      digitalWaivers: true,
    };
    setPlanPermissions(defaultPerms);
    setPlanAllowedMenus(getDefaultAllowedMenusForTier('Unlimited', defaultPerms));
    setPricingOptions([
      {
        id: `opt-${Date.now()}`,
        label: 'Spot 1',
        amount: 155,
        interval: 'month',
        intervalCount: 1,
        ageGroup: 'all',
      },
    ]);
    setModalOpen(true);
  };

  const openEditModal = (cfg: MembershipTierConfig) => {
    setSelectedConfigKey(null);
    setEditingOriginalId(cfg.id || toSafeDocId(cfg.type));
    setPlanName(cfg.type);
    setPlanDescription(cfg.description || '');
    setPlanImageUrl(cfg.imageUrl || '');
    setUploadedImageDataUrl('');
    setClearImageFlag(false);
    setPlanColor(cfg.color || '#dc2626');
    setPlanAvailableInStore(cfg.isAvailableInStore !== false);
    setPlanCategories(getEffectiveMembershipCategories(cfg));
    setPlanStripeProductId(cfg.stripeProductId || '');
    const effectiveMenus = getEffectiveAllowedMenus(cfg);
    setPlanAllowedMenus(effectiveMenus);
    setPlanPermissions(syncPermissionsFromAllowedMenus(cfg.defaultPermissions, effectiveMenus));
    if (Array.isArray(cfg.pricingOptions) && cfg.pricingOptions.length > 0) {
      setPricingOptions(cfg.pricingOptions.map((o) => ({ ...o })));
    } else {
      const lower = cfg.type.toLowerCase();
      const isPass = lower.includes('day pass') || lower.includes('punch');
      setPricingOptions([
        {
          id: `opt-${Date.now()}`,
          label: isPass ? 'Single Purchase' : 'Monthly Tuition',
          amount: Number(cfg.monthlyTuition) || 0,
          interval: isPass ? 'one_time' : 'month',
          intervalCount: 1,
          stripePriceId: cfg.stripePriceId,
        },
      ]);
    }
    setModalOpen(true);
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProductImageFile(file);
      setUploadedImageDataUrl(compressed);
      setPlanImageUrl(compressed);
      setClearImageFlag(false);
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Unable to process image file',
      });
    }
  };

  const handleAddPricingRow = () => {
    setPricingOptions((prev) => [
      ...prev,
      {
        id: `opt-${Date.now()}-${prev.length}`,
        label: `Spot ${prev.length + 1}`,
        amount: 120,
        interval: 'month',
        intervalCount: 1,
        ageGroup: 'all',
      },
    ]);
  };

  const handleUpdatePricingRow = (
    idx: number,
    patch: Partial<MembershipPricingOption>
  ) => {
    setPricingOptions((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, ...patch } : row))
    );
  };

  const handleRemovePricingRow = (idx: number) => {
    setPricingOptions((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev));
  };

  const handleSaveCategories = async (
    cfg: MembershipTierConfig,
    nextCategories: MembershipStoreCategory[],
    actionDescription: string
  ) => {
    const key = cfg.id || cfg.type;
    setSavingCategoriesKey(key);
    setStatusBanner(null);
    try {
      await onSaveMembershipConfig({
        ...cfg,
        storeCategories: nextCategories,
      });

      if (isRealStripeProductId(cfg.stripeProductId)) {
        const opts: MembershipPricingOption[] =
          cfg.pricingOptions && cfg.pricingOptions.length > 0
            ? cfg.pricingOptions
            : [
                {
                  id: 'default',
                  label: 'Monthly Tuition',
                  amount: Number(cfg.monthlyTuition) || 0,
                  interval: 'month',
                  intervalCount: 1,
                  stripePriceId: cfg.stripePriceId,
                },
              ];
        const stripeRes = await postProductToStripeApi({
          kind: 'membership',
          name: cfg.type,
          description: cfg.description || '',
          color: cfg.color,
          stripeProductId: cfg.stripeProductId,
          pricingOptions: opts,
          storeCategories: nextCategories,
          allowedMenus: getEffectiveAllowedMenus(cfg),
          imageUrl: cfg.imageUrl?.startsWith('https://') ? cfg.imageUrl : undefined,
          isAvailableInStore: cfg.isAvailableInStore !== false,
        });
        if (
          stripeRes.stripeProductId &&
          (stripeRes.stripeProductId !== cfg.stripeProductId ||
            (stripeRes.stripePriceId && stripeRes.stripePriceId !== cfg.stripePriceId))
        ) {
          await onSaveMembershipConfig({
            ...cfg,
            storeCategories: nextCategories,
            stripeProductId: stripeRes.stripeProductId,
            ...(stripeRes.stripePriceId ? { stripePriceId: stripeRes.stripePriceId } : {}),
            ...(Array.isArray(stripeRes.pricingOptions)
              ? { pricingOptions: stripeRes.pricingOptions }
              : {}),
          });
        }
        if (stripeRes.error) {
          setStatusBanner({
            type: 'warning',
            text: `${actionDescription} (Stripe note: ${stripeRes.error})`,
          });
          return;
        }
        if (!stripeRes.stripeConfigured) {
          setStatusBanner({
            type: 'warning',
            text: `${actionDescription} Set STRIPE_SECRET_KEY in App Secrets to sync category metadata to Stripe.`,
          });
          return;
        }
      }

      setStatusBanner({
        type: 'success',
        text: actionDescription,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to update membership categories',
      });
    } finally {
      setSavingCategoriesKey(null);
    }
  };

  const propagateMenusToTierMembers = async (
    tierType: string,
    nextMenus: PortalMenuId[],
    basePerms: MemberPermissions
  ): Promise<number> => {
    if (!onUpdateMember) return 0;
    const normTier = tierType.trim().toLowerCase();
    const matchedMembers = users.filter(
      (u) =>
        u.role === 'member' &&
        u.membershipType.trim().toLowerCase() === normTier
    );
    const nextPerms = syncPermissionsFromAllowedMenus(basePerms, nextMenus);
    let updatedCount = 0;
    for (const member of matchedMembers) {
      await onUpdateMember(member.id, {
        allowedMenus: nextMenus,
        permissions: nextPerms,
      });
      updatedCount++;
    }
    return updatedCount;
  };

  const handleSaveAllowedMenus = async (
    cfg: MembershipTierConfig,
    nextMenus: PortalMenuId[],
    actionDescription: string
  ) => {
    const key = cfg.id || cfg.type;
    const isProtected = isProtectedMembershipDoc(cfg.id, cfg.type);
    const nextPerms = syncPermissionsFromAllowedMenus(cfg.defaultPermissions, nextMenus);
    setSavingMenusKey(key);
    setStatusBanner(null);

    try {
      await onSaveMembershipConfig({
        ...cfg,
        allowedMenus: nextMenus,
        defaultPermissions: nextPerms,
      });

      let stripeNote = '';
      if (!isProtected && isRealStripeProductId(cfg.stripeProductId)) {
        const opts: MembershipPricingOption[] =
          cfg.pricingOptions && cfg.pricingOptions.length > 0
            ? cfg.pricingOptions
            : [
                {
                  id: 'default',
                  label: 'Monthly Tuition',
                  amount: Number(cfg.monthlyTuition) || 0,
                  interval: 'month',
                  intervalCount: 1,
                  stripePriceId: cfg.stripePriceId,
                },
              ];
        const stripeRes = await postProductToStripeApi({
          kind: 'membership',
          name: cfg.type,
          description: cfg.description || '',
          color: cfg.color,
          stripeProductId: cfg.stripeProductId,
          pricingOptions: opts,
          storeCategories: getEffectiveMembershipCategories(cfg),
          allowedMenus: nextMenus,
          imageUrl: cfg.imageUrl?.startsWith('https://') ? cfg.imageUrl : undefined,
          isAvailableInStore: cfg.isAvailableInStore !== false,
        });
        if (
          stripeRes.stripeProductId &&
          (stripeRes.stripeProductId !== cfg.stripeProductId ||
            (stripeRes.stripePriceId && stripeRes.stripePriceId !== cfg.stripePriceId))
        ) {
          await onSaveMembershipConfig({
            ...cfg,
            allowedMenus: nextMenus,
            defaultPermissions: nextPerms,
            stripeProductId: stripeRes.stripeProductId,
            ...(stripeRes.stripePriceId ? { stripePriceId: stripeRes.stripePriceId } : {}),
            ...(Array.isArray(stripeRes.pricingOptions)
              ? { pricingOptions: stripeRes.pricingOptions }
              : {}),
          });
        }
        if (stripeRes.error) {
          stripeNote = ` (Stripe note: ${stripeRes.error})`;
        } else if (!stripeRes.stripeConfigured) {
          stripeNote = ' (Saved locally; STRIPE_SECRET_KEY is not configured in App Secrets.)';
        }
      }

      const memberCount = await propagateMenusToTierMembers(cfg.type, nextMenus, nextPerms);
      const baseMsg =
        memberCount > 0
          ? `${actionDescription} Updated ${memberCount} existing member(s) on this plan.`
          : actionDescription;

      setStatusBanner({
        type: stripeNote ? 'warning' : 'success',
        text: `${baseMsg}${stripeNote}`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to update approved member menus',
      });
    } finally {
      setSavingMenusKey(null);
    }
  };

  const handleQuickThumbnailUpload = async (
    cfg: MembershipTierConfig,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const key = cfg.id || cfg.type;
    const isProtected = isProtectedMembershipDoc(cfg.id, cfg.type);
    setUploadingThumbKey(key);
    setStatusBanner(null);

    try {
      const compressed = await compressProductImageFile(file);
      let finalImg = compressed;
      let stripeWarningMsg = '';
      let stripeConfiguredResult = true;
      let updatedProductId = cfg.stripeProductId;
      let updatedPriceId = cfg.stripePriceId;
      let updatedPricingOptions = cfg.pricingOptions;

      if (!isProtected) {
        const opts: MembershipPricingOption[] =
          cfg.pricingOptions && cfg.pricingOptions.length > 0
            ? cfg.pricingOptions
            : [
                {
                  id: 'default',
                  label: 'Monthly Tuition',
                  amount: Number(cfg.monthlyTuition) || 0,
                  interval: 'month',
                  intervalCount: 1,
                  stripePriceId: cfg.stripePriceId,
                },
              ];
        const stripeRes = await postProductToStripeApi({
          kind: 'membership',
          name: cfg.type,
          description: cfg.description || '',
          color: cfg.color,
          stripeProductId: isRealStripeProductId(cfg.stripeProductId)
            ? cfg.stripeProductId
            : undefined,
          pricingOptions: opts,
          storeCategories: getEffectiveMembershipCategories(cfg),
          allowedMenus: getEffectiveAllowedMenus(cfg),
          imageDataUrl: compressed,
          isAvailableInStore: cfg.isAvailableInStore !== false,
        });
        stripeConfiguredResult = stripeRes.stripeConfigured;
        if (stripeRes.imageUrl) finalImg = stripeRes.imageUrl;
        if (stripeRes.stripeProductId) updatedProductId = stripeRes.stripeProductId;
        if (stripeRes.stripePriceId) updatedPriceId = stripeRes.stripePriceId;
        if (Array.isArray(stripeRes.pricingOptions) && stripeRes.pricingOptions.length > 0) {
          updatedPricingOptions = stripeRes.pricingOptions;
        }
        if (stripeRes.error) stripeWarningMsg = stripeRes.error;
        else if (!stripeRes.stripeConfigured) {
          stripeWarningMsg = 'STRIPE_SECRET_KEY is not configured in App Secrets.';
        } else if (stripeRes.imageWarning) {
          stripeWarningMsg = stripeRes.imageWarning;
        }
      }

      await onSaveMembershipConfig({
        ...cfg,
        imageUrl: finalImg,
        ...(updatedProductId ? { stripeProductId: updatedProductId } : {}),
        ...(updatedPriceId ? { stripePriceId: updatedPriceId } : {}),
        ...(updatedPricingOptions ? { pricingOptions: updatedPricingOptions } : {}),
        ...( !isProtected && stripeConfiguredResult && updatedProductId
          ? { syncedFromStripe: true }
          : {}),
      });

      setStatusBanner({
        type: stripeWarningMsg ? 'warning' : 'success',
        text: stripeWarningMsg
          ? `Saved thumbnail for "${cfg.type}" in app (Stripe note: ${stripeWarningMsg}).`
          : isProtected
          ? `Updated thumbnail image for "${cfg.type}".`
          : `Uploaded thumbnail image for "${cfg.type}" to app & Stripe.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Unable to upload membership thumbnail',
      });
    } finally {
      setUploadingThumbKey(null);
    }
  };

  const handleQuickThumbnailRemove = async (cfg: MembershipTierConfig) => {
    const key = cfg.id || cfg.type;
    const isProtected = isProtectedMembershipDoc(cfg.id, cfg.type);
    setUploadingThumbKey(key);
    setStatusBanner(null);

    try {
      await onSaveMembershipConfig({ ...cfg, imageUrl: '' });
      if (!isProtected && isRealStripeProductId(cfg.stripeProductId)) {
        const opts: MembershipPricingOption[] =
          cfg.pricingOptions && cfg.pricingOptions.length > 0
            ? cfg.pricingOptions
            : [
                {
                  id: 'default',
                  label: 'Monthly Tuition',
                  amount: Number(cfg.monthlyTuition) || 0,
                  interval: 'month',
                  intervalCount: 1,
                  stripePriceId: cfg.stripePriceId,
                },
              ];
        const stripeRes = await postProductToStripeApi({
          kind: 'membership',
          name: cfg.type,
          description: cfg.description || '',
          color: cfg.color,
          stripeProductId: cfg.stripeProductId,
          pricingOptions: opts,
          storeCategories: getEffectiveMembershipCategories(cfg),
          allowedMenus: getEffectiveAllowedMenus(cfg),
          clearImage: true,
          isAvailableInStore: cfg.isAvailableInStore !== false,
        });
        if (stripeRes.error) {
          setStatusBanner({
            type: 'warning',
            text: `Removed thumbnail locally, but Stripe reported: ${stripeRes.error}`,
          });
          return;
        }
        if (!stripeRes.stripeConfigured) {
          setStatusBanner({
            type: 'warning',
            text: `Removed thumbnail locally. Configure STRIPE_SECRET_KEY in App Secrets to update Stripe.`,
          });
          return;
        }
      }
      setStatusBanner({
        type: 'success',
        text: `Removed thumbnail image from "${cfg.type}".`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to remove thumbnail image',
      });
    } finally {
      setUploadingThumbKey(null);
    }
  };

  const handleToggleStoreVisibility = async (cfg: MembershipTierConfig) => {
    if (isProtectedMembershipDoc(cfg.id, cfg.type)) return;
    const key = cfg.id || cfg.type;
    const nextVisible = cfg.isAvailableInStore === false;
    setTogglingVisibilityKey(key);
    setStatusBanner(null);
    try {
      await onSaveMembershipConfig({
        ...cfg,
        isAvailableInStore: nextVisible,
      });

      if (isRealStripeProductId(cfg.stripeProductId)) {
        const opts: MembershipPricingOption[] =
          cfg.pricingOptions && cfg.pricingOptions.length > 0
            ? cfg.pricingOptions
            : [
                {
                  id: 'default',
                  label: 'Monthly Tuition',
                  amount: Number(cfg.monthlyTuition) || 0,
                  interval: 'month',
                  intervalCount: 1,
                  stripePriceId: cfg.stripePriceId,
                },
              ];
        const stripeRes = await postProductToStripeApi({
          kind: 'membership',
          name: cfg.type,
          description: cfg.description || '',
          color: cfg.color,
          stripeProductId: cfg.stripeProductId,
          pricingOptions: opts,
          storeCategories: getEffectiveMembershipCategories(cfg),
          allowedMenus: getEffectiveAllowedMenus(cfg),
          imageUrl: cfg.imageUrl?.startsWith('https://') ? cfg.imageUrl : undefined,
          isAvailableInStore: nextVisible,
        });
        if (
          stripeRes.stripeProductId &&
          (stripeRes.stripeProductId !== cfg.stripeProductId ||
            (stripeRes.stripePriceId && stripeRes.stripePriceId !== cfg.stripePriceId))
        ) {
          await onSaveMembershipConfig({
            ...cfg,
            isAvailableInStore: nextVisible,
            stripeProductId: stripeRes.stripeProductId,
            ...(stripeRes.stripePriceId ? { stripePriceId: stripeRes.stripePriceId } : {}),
            ...(Array.isArray(stripeRes.pricingOptions)
              ? { pricingOptions: stripeRes.pricingOptions }
              : {}),
          });
        }
        if (stripeRes.error) {
          setStatusBanner({
            type: 'warning',
            text: `Updated "${cfg.type}" in app, but Stripe returned: ${stripeRes.error}`,
          });
          return;
        }
        if (!stripeRes.stripeConfigured) {
          setStatusBanner({
            type: 'warning',
            text: `Updated "${cfg.type}" locally. Set STRIPE_SECRET_KEY in App Secrets to sync visibility to Stripe.`,
          });
          return;
        }
      }

      setStatusBanner({
        type: 'success',
        text: nextVisible
          ? `"${cfg.type}" is now visible in the Member Membership Store.`
          : `"${cfg.type}" is now hidden from the Member Membership Store.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to update store visibility',
      });
    } finally {
      setTogglingVisibilityKey(null);
    }
  };

  const handleSyncFromStripe = async () => {
    setSyncingStripe(true);
    setStatusBanner(null);
    try {
      const resp = await fetchStripeCatalogFromApi();
      setStripeStatus({
        loading: false,
        stripeConfigured: resp.stripeConfigured,
        stripeMode: resp.stripeMode || (resp.stripeConfigured ? 'unknown' : 'unconfigured'),
        error: resp.error,
      });
      if (resp.error) {
        setStatusBanner({ type: 'error', text: resp.error });
        return;
      }
      if (!resp.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: 'STRIPE_SECRET_KEY is not configured in server secrets. Add it in App Settings -> Secrets, then retry.',
        });
        return;
      }

      const {
        importedCount,
        createdCount,
        updatedCount,
        preservedLocalCount,
        preservedProtected,
      } = await replaceMembershipsFromStripeInDb(resp.memberships, membershipConfigs);

      const modeLabel = (resp.stripeMode || 'unknown').toUpperCase();
      if (importedCount === 0) {
        setStatusBanner({
          type: 'warning',
          text: `Stripe (${modeLabel} mode) returned 0 active membership plans. All ${preservedLocalCount} existing plan(s) were preserved. If you created plans in the app first, click "Push to Stripe".`,
        });
      } else {
        setStatusBanner({
          type: 'success',
          text: `Pulled ${importedCount} membership plan(s) from Stripe (${modeLabel} mode): ${createdCount} added, ${updatedCount} updated${preservedLocalCount > 0 ? `, ${preservedLocalCount} local-only plan(s) preserved` : ''}. Protected tiers (${preservedProtected.join(' & ') || 'Administrator & Trial Member'}) kept untouched.`,
        });
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to sync memberships from Stripe',
      });
    } finally {
      setSyncingStripe(false);
    }
  };

  const handlePushToStripe = async (pushAll = false) => {
    setPushingToStripe(true);
    setStatusBanner(null);
    try {
      const res = await pushLocalMembershipsToStripeInDb(membershipConfigs, pushAll);
      setStripeStatus({
        loading: false,
        stripeConfigured: res.stripeConfigured,
        stripeMode: res.stripeMode || (res.stripeConfigured ? 'unknown' : 'unconfigured'),
        error: res.errors[0],
      });
      if (!res.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: 'STRIPE_SECRET_KEY is not configured in server secrets. Add it in AI Studio App Settings -> Secrets to create plans on Stripe.',
        });
        return;
      }
      if (res.failedCount > 0) {
        setStatusBanner({
          type: res.pushedCount > 0 ? 'warning' : 'error',
          text: `Pushed ${res.pushedCount} membership(s), ${res.failedCount} failed: ${res.errors.join(' · ')}`,
        });
        return;
      }
      if (res.pushedCount === 0) {
        setStatusBanner({
          type: 'success',
          text: 'All store membership plans already have valid Stripe product & price IDs.',
        });
        return;
      }
      setStatusBanner({
        type: 'success',
        text: `Pushed ${res.pushedCount} membership plan(s) to Stripe (${(res.stripeMode || 'live').toUpperCase()} mode) and saved their Stripe IDs.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to push membership plans to Stripe',
      });
    } finally {
      setPushingToStripe(false);
    }
  };

  const handleSyncEntireStore = async () => {
    setSyncingEntireStore(true);
    setStatusBanner(null);
    try {
      const res = await replaceEntireStoreFromStripeInDb(membershipConfigs, gearItems);
      setStripeStatus({
        loading: false,
        stripeConfigured: res.stripeConfigured,
        stripeMode: res.stripeMode || (res.stripeConfigured ? 'unknown' : 'unconfigured'),
        error: res.error,
      });
      if (res.error) {
        setStatusBanner({
          type: res.stripeConfigured ? 'warning' : 'error',
          text: res.error,
        });
        return;
      }
      if (!res.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: 'STRIPE_SECRET_KEY is not configured in server secrets. Add it in AI Studio App Settings -> Secrets.',
        });
        return;
      }

      setStatusBanner({
        type: 'success',
        text: `Full Stripe Store Sync (${(res.stripeMode || 'live').toUpperCase()} mode) complete: merged ${res.membershipCount} membership(s) and ${res.gearCount} gear item(s)${res.preservedLocalCount > 0 ? ` (${res.preservedLocalCount} local-only item(s) preserved)` : ''}.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to sync Stripe store',
      });
    } finally {
      setSyncingEntireStore(false);
    }
  };

  const handleSaveModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = planName.trim();
    if (!cleanName || pricingOptions.length === 0) return;

    setSavingPlan(true);
    setStatusBanner(null);

    try {
      const cleanedOptions: MembershipPricingOption[] = pricingOptions.map((o, idx) => ({
        id: o.id || `opt-${Date.now()}-${idx}`,
        label: o.label.trim() || `Spot ${idx + 1}`,
        amount: Math.max(0, Number(o.amount) || 0),
        interval: o.interval,
        intervalCount: Math.max(1, Number(o.intervalCount) || 1),
        ...(o.ageGroup ? { ageGroup: o.ageGroup } : {}),
        ...(o.stripePriceId ? { stripePriceId: o.stripePriceId } : {}),
      }));

      const isProtected = isProtectedMembershipDoc(editingOriginalId || undefined, cleanName);
      const isHttpsUrl = planImageUrl.trim().startsWith('https://');

      const syncedPerms = syncPermissionsFromAllowedMenus(planPermissions, planAllowedMenus);

      const stripeRes = isProtected
        ? { stripeConfigured: true, stripeMode: stripeStatus.stripeMode }
        : await postProductToStripeApi({
            kind: 'membership',
            name: cleanName,
            description: planDescription.trim(),
            color: planColor,
            stripeProductId: isRealStripeProductId(planStripeProductId)
              ? planStripeProductId
              : undefined,
            pricingOptions: cleanedOptions,
            storeCategories: planCategories,
            allowedMenus: planAllowedMenus,
            imageDataUrl: uploadedImageDataUrl || undefined,
            imageUrl: !uploadedImageDataUrl && isHttpsUrl ? planImageUrl.trim() : undefined,
            clearImage: clearImageFlag,
            isAvailableInStore: planAvailableInStore,
          });

      if (!isProtected && 'stripeConfigured' in stripeRes) {
        setStripeStatus({
          loading: false,
          stripeConfigured: Boolean(stripeRes.stripeConfigured),
          stripeMode:
            ('stripeMode' in stripeRes && stripeRes.stripeMode) ||
            (stripeRes.stripeConfigured ? 'unknown' : 'unconfigured'),
          error: 'error' in stripeRes ? stripeRes.error : undefined,
        });
      }

      const finalOptions =
        stripeRes.stripeConfigured &&
        !('error' in stripeRes && stripeRes.error) &&
        'pricingOptions' in stripeRes &&
        Array.isArray(stripeRes.pricingOptions)
          ? stripeRes.pricingOptions
          : cleanedOptions;

      const primaryMonthly =
        finalOptions.find((o) => o.interval === 'month' && o.intervalCount === 1) ||
        finalOptions[0];

      const finalImageUrl = clearImageFlag
        ? ''
        : ('imageUrl' in stripeRes && stripeRes.imageUrl) ||
          uploadedImageDataUrl ||
          planImageUrl.trim() ||
          '';

      const docId = editingOriginalId || toSafeDocId(cleanName);
      await onSaveMembershipConfig({
        id: docId,
        type: cleanName,
        description: planDescription.trim(),
        imageUrl: finalImageUrl,
        monthlyTuition: primaryMonthly ? primaryMonthly.amount : 0,
        color: planColor,
        defaultPermissions: syncedPerms,
        allowedMenus: planAllowedMenus,
        pricingOptions: finalOptions,
        storeCategories: planCategories,
        stripeProductId:
          ('stripeProductId' in stripeRes && stripeRes.stripeProductId) ||
          planStripeProductId ||
          undefined,
        stripePriceId:
          ('stripePriceId' in stripeRes && stripeRes.stripePriceId) ||
          finalOptions[0]?.stripePriceId ||
          undefined,
        isAvailableInStore: isProtected ? false : planAvailableInStore,
        syncedFromStripe: Boolean(
          !isProtected &&
            stripeRes.stripeConfigured &&
            !('error' in stripeRes && stripeRes.error) &&
            'stripeProductId' in stripeRes &&
            stripeRes.stripeProductId
        ),
      });

      await propagateMenusToTierMembers(cleanName, planAllowedMenus, syncedPerms);

      if ('error' in stripeRes && stripeRes.error) {
        setStatusBanner({
          type: 'warning',
          text: `Saved "${cleanName}" in portal, but Stripe returned: ${stripeRes.error}`,
        });
      } else if (!isProtected && !stripeRes.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: `Saved "${cleanName}" locally. Configure STRIPE_SECRET_KEY in AI Studio App Settings -> Secrets to create/sync this plan in Stripe.`,
        });
      } else if ('imageWarning' in stripeRes && stripeRes.imageWarning) {
        setStatusBanner({
          type: 'warning',
          text: `Saved "${cleanName}" & synced Stripe prices. Image note: ${stripeRes.imageWarning}`,
        });
      } else {
        setStatusBanner({
          type: 'success',
          text: isProtected
            ? `Updated protected system tier "${cleanName}".`
            : `Saved "${cleanName}" & synced ${finalOptions.length} Stripe pricing option(s).`,
        });
      }

      setModalOpen(false);
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to save membership plan',
      });
    } finally {
      setSavingPlan(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 flex flex-col gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 shrink-0">
            <CreditCard className="w-6 h-6" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-black uppercase tracking-wide text-white">
              Memberships &amp; Stripe Catalog
            </h2>
            <p className="text-xs text-zinc-400">
              Click any membership card to inspect details, edit pricing frequencies or images on Stripe, or hide plans from the member store.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full">
          <button
            type="button"
            disabled={syncingStripe || pushingToStripe || syncingEntireStore}
            onClick={() => handlePushToStripe(unsyncedMembershipCount === 0)}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider rounded-xl border flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap ${
              unsyncedMembershipCount > 0
                ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/40'
                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border-zinc-700'
            }`}
            title={
              unsyncedMembershipCount > 0
                ? 'Create local app membership plans in Stripe'
                : 'Push all current membership plans & prices to Stripe'
            }
          >
            <UploadCloud
              className={`w-4 h-4 text-amber-400 ${pushingToStripe ? 'animate-pulse' : ''}`}
            />
            <span>
              {pushingToStripe
                ? 'Pushing...'
                : unsyncedMembershipCount > 0
                ? `Push ${unsyncedMembershipCount} Local to Stripe`
                : 'Push All to Stripe'}
            </span>
          </button>

          <button
            type="button"
            disabled={syncingStripe || pushingToStripe || syncingEntireStore}
            onClick={handleSyncFromStripe}
            className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold uppercase tracking-wider rounded-xl border border-zinc-700 flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-emerald-400 ${syncingStripe ? 'animate-spin' : ''}`} />
            <span>{syncingStripe ? 'Pulling...' : 'Pull Memberships'}</span>
          </button>

          <button
            type="button"
            disabled={syncingStripe || pushingToStripe || syncingEntireStore}
            onClick={handleSyncEntireStore}
            className="px-4 py-2.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold uppercase tracking-wider rounded-xl border border-emerald-500/40 flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-emerald-400 ${syncingEntireStore ? 'animate-spin' : ''}`} />
            <span>{syncingEntireStore ? 'Syncing Store...' : 'Pull Full Store'}</span>
          </button>

          <button
            type="button"
            onClick={handleSeedFamilyLadders}
            className="px-4 py-2.5 bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 text-xs font-bold uppercase tracking-wider rounded-xl border border-purple-500/40 flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <span>Seed Family Ladders</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Membership</span>
          </button>
        </div>
      </div>

      {/* Compact Stripe Connection Status Bar */}
      <div
        className={`px-4 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
          stripeStatus.loading
            ? 'bg-zinc-900 border-zinc-800 text-zinc-400'
            : stripeStatus.stripeConfigured && stripeStatus.liveCheckOk === false
            ? 'bg-red-600/15 border-red-500/40 text-red-200'
            : stripeStatus.stripeConfigured
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              stripeStatus.loading
                ? 'bg-zinc-500'
                : stripeStatus.stripeConfigured && stripeStatus.liveCheckOk === false
                ? 'bg-red-400'
                : stripeStatus.stripeConfigured
                ? 'bg-emerald-400'
                : 'bg-amber-400'
            }`}
          />
          {stripeStatus.loading ? (
            <span>Checking Stripe server secret status...</span>
          ) : stripeStatus.stripeConfigured && stripeStatus.liveCheckOk === false ? (
            <span>
              Stripe Server Key Rejected ({stripeStatus.stripeMode.toUpperCase()} Mode):{' '}
              {stripeStatus.error || 'Verify STRIPE_SECRET_KEY in App Settings -> Secrets.'}
            </span>
          ) : stripeStatus.stripeConfigured ? (
            <span>
              Stripe Server Key Connected ({stripeStatus.stripeMode.toUpperCase()} Mode) · Pulls merge safely without deleting local-only plans.
            </span>
          ) : (
            <span>
              Stripe Server Key Not Configured — add <code className="font-mono font-bold">STRIPE_SECRET_KEY</code> in App Settings &rarr; Secrets (match Live or Test mode with Settings &rarr; Integrations).
            </span>
          )}
        </div>
        <span className="text-[11px] font-mono text-zinc-300">
          {unsyncedMembershipCount > 0
            ? `${unsyncedMembershipCount} local plan(s) waiting to push`
            : `${nonProtectedCount} store plan(s) linked`}
        </span>
      </div>

      {statusBanner && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-start gap-3 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : statusBanner.type === 'warning'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-red-600/15 border-red-600/40 text-red-300'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* Category Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-800 pb-3">
        {MEMBERSHIP_ADMIN_TABS.map((tab) => {
          const count =
            tab.id === 'all'
              ? membershipConfigs.length
              : membershipConfigs.filter((c) =>
                  getEffectiveMembershipCategories(c).includes(tab.id as MembershipStoreCategory)
                ).length;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 border ${
                isActive
                  ? 'bg-red-600 text-white border-red-500 shadow-lg shadow-red-600/20'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                  isActive ? 'bg-black/25 text-white' : 'bg-zinc-950 text-zinc-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Thumbnail Cards Grid */}
      {filteredConfigs.length === 0 ? (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-12 text-center space-y-2">
          <CreditCard className="w-8 h-8 text-zinc-600 mx-auto" />
          <div className="text-sm font-bold text-white">No memberships in this category</div>
          <p className="text-xs text-zinc-400">
            Pull active plans from Stripe, move existing memberships here from All Memberships, or create a new membership tier.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {filteredConfigs.map((cfg) => {
            const key = cfg.id || cfg.type;
            const isProtected = isProtectedMembershipDoc(cfg.id, cfg.type);
            const isHidden = !isProtected && cfg.isAvailableInStore === false;
            const effectiveCats = getEffectiveMembershipCategories(cfg);

            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setConfirmDeleteKey(null);
                  setSelectedConfigKey(key);
                }}
                className={`group text-left bg-zinc-900 border rounded-2xl p-3 flex flex-col gap-3 transition-all hover:-translate-y-0.5 hover:border-zinc-600 ${
                  isHidden ? 'border-zinc-800/70 opacity-70' : 'border-zinc-800'
                }`}
              >
                <div className="relative">
                  <ProductThumbnail
                    imageUrl={cfg.imageUrl}
                    name={cfg.type}
                    category="Membership"
                    accentColor={cfg.color || '#dc2626'}
                    className="w-full aspect-square rounded-xl"
                  />
                  {isProtected ? (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-zinc-950/90 border border-amber-500/40 text-[10px] font-bold uppercase text-amber-300 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3" />
                      Protected
                    </span>
                  ) : isHidden ? (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-zinc-950/90 border border-zinc-700 text-[10px] font-bold uppercase text-zinc-300 flex items-center gap-1">
                      <EyeOff className="w-3 h-3" />
                      Hidden
                    </span>
                  ) : null}
                </div>

                <div className="space-y-1.5 px-0.5">
                  <div className="text-xs font-bold text-white line-clamp-2 leading-snug">
                    {cfg.type}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-bold tabular-nums text-emerald-400">
                      ${Number(cfg.monthlyTuition).toFixed(2)}
                    </span>
                    <span className="text-[10px] font-mono text-zinc-400 truncate">
                      {effectiveCats.length === 0
                        ? 'No category'
                        : effectiveCats.map((c) => MEMBERSHIP_CATEGORY_LABELS[c]).join(', ')}
                    </span>
                  </div>
                  {!isProtected && (
                    <div
                      className={`text-[10px] font-mono truncate ${
                        isRealStripeProductId(cfg.stripeProductId) &&
                        isRealStripePriceId(cfg.stripePriceId)
                          ? 'text-zinc-500'
                          : 'text-amber-400'
                      }`}
                      title={cfg.stripeProductId || 'Local only (not pushed to Stripe)'}
                    >
                      {isRealStripeProductId(cfg.stripeProductId) &&
                      isRealStripePriceId(cfg.stripePriceId)
                        ? cfg.stripeProductId
                        : 'Local only (needs Push)'}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* DETAILS POPUP MODAL */}
      {selectedConfig && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-xl w-full p-6 relative shadow-2xl my-8 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                setSelectedConfigKey(null);
                setConfirmDeleteKey(null);
              }}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            {(() => {
              const key = selectedConfig.id || selectedConfig.type;
              const isProtected = isProtectedMembershipDoc(
                selectedConfig.id,
                selectedConfig.type
              );
              const activeCount = users.filter(
                (u) => u.membershipType === selectedConfig.type && u.status === 'active'
              ).length;
              const options =
                selectedConfig.pricingOptions && selectedConfig.pricingOptions.length > 0
                  ? selectedConfig.pricingOptions
                  : [
                      {
                        id: 'default',
                        label: 'Default Rate',
                        amount: selectedConfig.monthlyTuition,
                        interval: 'month' as BillingFrequency,
                        intervalCount: 1,
                        stripePriceId: selectedConfig.stripePriceId,
                      },
                    ];

              return (
                <>
                  <div className="flex flex-col sm:flex-row gap-5">
                    <div className="w-full sm:w-40 shrink-0 space-y-2">
                      <ProductThumbnail
                        imageUrl={selectedConfig.imageUrl}
                        name={selectedConfig.type}
                        category="Membership"
                        accentColor={selectedConfig.color || '#dc2626'}
                        className="w-full aspect-square rounded-xl"
                      />
                      <div className="flex items-center gap-1.5">
                        <label
                          className={`flex-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                            uploadingThumbKey === key ? 'opacity-50 pointer-events-none' : ''
                          }`}
                        >
                          <Upload className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span>
                            {uploadingThumbKey === key
                              ? 'Saving...'
                              : selectedConfig.imageUrl
                              ? 'Change Image'
                              : 'Add Thumbnail'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingThumbKey === key}
                            onChange={(e) => handleQuickThumbnailUpload(selectedConfig, e)}
                            className="hidden"
                          />
                        </label>
                        {selectedConfig.imageUrl && (
                          <button
                            type="button"
                            disabled={uploadingThumbKey === key}
                            onClick={() => handleQuickThumbnailRemove(selectedConfig)}
                            className="p-1.5 rounded-lg bg-zinc-950 hover:bg-red-600/20 border border-zinc-800 text-zinc-400 hover:text-red-400 disabled:opacity-50"
                            title="Remove thumbnail image"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex-1 min-w-0 space-y-2.5 pr-6">
                      <div className="flex flex-wrap items-center gap-2">
                        {isProtected ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold uppercase text-amber-300">
                            <ShieldCheck className="w-3 h-3" />
                            Protected System Tier
                          </span>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              selectedConfig.isAvailableInStore === false
                                ? 'bg-zinc-800 text-zinc-400'
                                : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                            }`}
                          >
                            {selectedConfig.isAvailableInStore === false
                              ? 'Hidden from Store'
                              : 'Live in Store'}
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                          {activeCount} active athlete(s)
                        </span>
                      </div>

                      <h3 className="text-lg font-black text-white leading-tight">
                        {selectedConfig.type}
                      </h3>

                      {selectedConfig.description && (
                        <p className="text-xs text-zinc-300 leading-relaxed">
                          {selectedConfig.description}
                        </p>
                      )}

                      {selectedConfig.stripeProductId && (
                        <div className="text-[11px] font-mono text-zinc-500 truncate">
                          Stripe Product: {selectedConfig.stripeProductId}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Category Management (Move between / Remove from Categories) */}
                  {!isProtected && (
                    <div className="mt-5 pt-4 border-t border-zinc-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-zinc-400">
                          <FolderOpen className="w-3.5 h-3.5 text-red-400" />
                          <span>Store &amp; Filter Categories</span>
                        </div>
                        {savingCategoriesKey === key ? (
                          <span className="text-[10px] font-mono text-amber-300">
                            Saving category update...
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-zinc-500">
                            Click to add/remove or move exclusively below
                          </span>
                        )}
                      </div>

                      {(() => {
                        const assigned = getEffectiveMembershipCategories(selectedConfig);
                        return (
                          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                            {/* Multi-toggle pills: click to add or remove from category */}
                            <div className="flex flex-wrap gap-1.5">
                              {VALID_MEMBERSHIP_STORE_CATEGORIES.map((catId) => {
                                const isInCat = assigned.includes(catId);
                                return (
                                  <button
                                    key={catId}
                                    type="button"
                                    disabled={savingCategoriesKey === key}
                                    onClick={() => {
                                      const next = isInCat
                                        ? assigned.filter((c) => c !== catId)
                                        : [...assigned, catId];
                                      handleSaveCategories(
                                        selectedConfig,
                                        next,
                                        isInCat
                                          ? `Removed "${selectedConfig.type}" from ${MEMBERSHIP_CATEGORY_LABELS[catId]}.`
                                          : `Added "${selectedConfig.type}" to ${MEMBERSHIP_CATEGORY_LABELS[catId]}.`
                                      );
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 ${
                                      isInCat
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-red-600/20 hover:text-red-300 hover:border-red-500/40'
                                        : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
                                    }`}
                                    title={
                                      isInCat
                                        ? `Remove from ${MEMBERSHIP_CATEGORY_LABELS[catId]}`
                                        : `Add to ${MEMBERSHIP_CATEGORY_LABELS[catId]}`
                                    }
                                  >
                                    <span>{isInCat ? '✓' : '+'}</span>
                                    <span>{MEMBERSHIP_CATEGORY_LABELS[catId]}</span>
                                    {isInCat && <X className="w-3 h-3 opacity-80" />}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Quick Move Exclusively To + Remove From All */}
                            <div className="pt-2.5 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <ArrowRightLeft className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                                <label className="text-[11px] font-bold text-zinc-300">
                                  Move exclusively to:
                                </label>
                                <select
                                  disabled={savingCategoriesKey === key}
                                  value={assigned.length === 1 ? assigned[0] : ''}
                                  onChange={(e) => {
                                    const targetCat = e.target.value as MembershipStoreCategory;
                                    if (!targetCat) return;
                                    handleSaveCategories(
                                      selectedConfig,
                                      [targetCat],
                                      `Moved "${selectedConfig.type}" exclusively to ${MEMBERSHIP_CATEGORY_LABELS[targetCat]}.`
                                    );
                                  }}
                                  className="bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none focus:border-red-600"
                                >
                                  <option value="">
                                    {assigned.length === 0
                                      ? 'Uncategorized — choose...'
                                      : assigned.length > 1
                                      ? `In ${assigned.length} categories — move to...`
                                      : 'Select category...'}
                                  </option>
                                  {VALID_MEMBERSHIP_STORE_CATEGORIES.map((catId) => (
                                    <option key={catId} value={catId}>
                                      {MEMBERSHIP_CATEGORY_LABELS[catId]} Only
                                    </option>
                                  ))}
                                </select>
                              </div>

                              {assigned.length > 0 && (
                                <button
                                  type="button"
                                  disabled={savingCategoriesKey === key}
                                  onClick={() =>
                                    handleSaveCategories(
                                      selectedConfig,
                                      [],
                                      `Removed "${selectedConfig.type}" from all store categories.`
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-red-600/20 border border-zinc-800 hover:border-red-500/40 text-[11px] font-bold text-zinc-400 hover:text-red-300 transition-colors"
                                >
                                  Remove All Categories
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  )}

                  {/* Approved Member Menu Access Control (11 Portal Sections) */}
                  <div className="mt-5 pt-4 border-t border-zinc-800 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase text-zinc-400">
                        <LayoutGrid className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Approved Member Menu Access</span>
                      </div>
                      {savingMenusKey === key ? (
                        <span className="text-[10px] font-mono text-amber-300">
                          Saving menu access...
                        </span>
                      ) : (
                        <span className="text-[10px] font-mono text-zinc-500">
                          Approved menus unlock when Stripe payment succeeds
                        </span>
                      )}
                    </div>

                    {selectedConfig.type.trim().toLowerCase() === 'administrator' ? (
                      <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-400">
                        Administrator accounts retain full access to all portal menus and admin tools.
                      </div>
                    ) : (
                      (() => {
                        const approvedMenus = getEffectiveAllowedMenus(selectedConfig);
                        return (
                          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {PORTAL_MENU_OPTIONS.map((menuOpt) => {
                                const isAllowed = approvedMenus.includes(menuOpt.id);
                                return (
                                  <button
                                    key={menuOpt.id}
                                    type="button"
                                    disabled={savingMenusKey === key}
                                    onClick={() => {
                                      const nextMenus = isAllowed
                                        ? approvedMenus.filter((m) => m !== menuOpt.id)
                                        : [...approvedMenus, menuOpt.id];
                                      handleSaveAllowedMenus(
                                        selectedConfig,
                                        nextMenus,
                                        `${isAllowed ? 'Restricted' : 'Approved'} "${menuOpt.label}" access for ${selectedConfig.type}.`
                                      );
                                    }}
                                    className={`px-2.5 py-2 rounded-lg text-[11px] font-bold border flex items-center justify-between gap-1.5 transition-colors disabled:opacity-50 ${
                                      isAllowed
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 hover:bg-red-600/15 hover:text-red-300 hover:border-red-500/40'
                                        : 'bg-zinc-900 text-zinc-500 border-zinc-800 hover:text-white hover:border-zinc-700'
                                    }`}
                                  >
                                    <span className="truncate">{menuOpt.label}</span>
                                    <span className="shrink-0 font-mono">
                                      {isAllowed ? '✓' : '✕'}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            <div className="pt-2 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="text-zinc-400 font-mono">
                                {approvedMenus.length} of {PORTAL_MENU_OPTIONS.length} sections approved
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={savingMenusKey === key}
                                  onClick={() =>
                                    handleSaveAllowedMenus(
                                      selectedConfig,
                                      [...VALID_PORTAL_MENU_IDS],
                                      `Approved all portal menus for ${selectedConfig.type}.`
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-emerald-500/20 border border-zinc-800 text-emerald-400 font-bold"
                                >
                                  Approve All
                                </button>
                                <button
                                  type="button"
                                  disabled={savingMenusKey === key}
                                  onClick={() =>
                                    handleSaveAllowedMenus(
                                      selectedConfig,
                                      ['dashboard', 'waivers', 'profile', 'membership-store'],
                                      `Set essential-only menu access for ${selectedConfig.type}.`
                                    )
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 font-bold"
                                >
                                  Essential Only
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>

                  {/* Pricing Options List */}
                  <div className="mt-5 pt-4 border-t border-zinc-800 space-y-2.5">
                    <div className="text-[10px] font-mono uppercase text-zinc-500">
                      Stripe Billing Options ({options.length})
                    </div>
                    <div className="space-y-2">
                      {options.map((opt, idx) => (
                        <div
                          key={opt.id}
                          className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-mono uppercase text-zinc-400">
                              Spot {idx + 1}
                            </span>
                            <span className="font-bold text-white">{opt.label}</span>
                            {opt.ageGroup && opt.ageGroup !== 'all' && (
                              <span className="px-1.5 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-[10px] font-bold uppercase text-purple-300">
                                {opt.ageGroup}
                              </span>
                            )}
                            {opt.stripePriceId && (
                              <span className="text-[10px] font-mono text-zinc-500 truncate">
                                ({opt.stripePriceId})
                              </span>
                            )}
                          </div>
                          <div className="font-mono font-black tabular-nums text-emerald-400">
                            ${Number(opt.amount).toFixed(2)}{' '}
                            <span className="text-zinc-400 font-normal">
                              {formatIntervalText(opt.interval, opt.intervalCount)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="mt-5 pt-4 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEditModal(selectedConfig)}
                        className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit Plan &amp; Prices</span>
                      </button>

                      {!isProtected && (
                        <button
                          type="button"
                          disabled={togglingVisibilityKey === key}
                          onClick={() => handleToggleStoreVisibility(selectedConfig)}
                          className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border border-zinc-700 disabled:opacity-50"
                        >
                          {selectedConfig.isAvailableInStore === false ? (
                            <>
                              <Eye className="w-3.5 h-3.5 text-emerald-400" />
                              <span>Show in Store</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                              <span>Hide from Store</span>
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {!isProtected &&
                      (confirmDeleteKey === key ? (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await onDeleteMembershipConfig(key);
                              setSelectedConfigKey(null);
                              setConfirmDeleteKey(null);
                            }}
                            className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold uppercase"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey(null)}
                            className="px-3 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteKey(key)}
                          className="p-2.5 rounded-xl bg-zinc-950 hover:bg-red-600/20 border border-zinc-800 text-zinc-400 hover:text-red-400"
                          title="Delete membership"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      ))}
                  </div>
                </>
              );
            })()}
          </div>
        </div>
      )}

      {/* ADD / EDIT MEMBERSHIP MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 relative shadow-2xl my-8 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-5">
              <h3 className="text-xl font-black uppercase tracking-wide text-white">
                {editingOriginalId ? 'Edit Membership & Sync Stripe' : 'Add Membership & Post to Stripe'}
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Configure details, upload an optional image, set multiple amounts &amp; payment frequencies, and sync to Stripe.
              </p>
            </div>

            <form onSubmit={handleSaveModal} className="space-y-5">
              {/* Optional Image Upload */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-24 h-24 shrink-0">
                  <ProductThumbnail
                    imageUrl={clearImageFlag ? '' : planImageUrl}
                    name={planName || 'Plan'}
                    category="Membership"
                    accentColor={planColor}
                    className="w-24 h-24 rounded-xl"
                  />
                </div>
                <div className="flex-1 w-full space-y-2">
                  <div className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                    <ImagePlus className="w-4 h-4 text-red-400" />
                    <span>Membership Image (Optional · Saves to Stripe &amp; App)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 border border-zinc-700">
                      <Upload className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Upload Image</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageFileSelect}
                        className="hidden"
                      />
                    </label>
                    {(planImageUrl || uploadedImageDataUrl) && !clearImageFlag && (
                      <button
                        type="button"
                        onClick={() => {
                          setPlanImageUrl('');
                          setUploadedImageDataUrl('');
                          setClearImageFlag(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-red-600/20 text-zinc-400 hover:text-red-400 text-xs font-bold border border-zinc-800"
                      >
                        Remove Image
                      </button>
                    )}
                  </div>
                  <input
                    type="url"
                    placeholder="Or paste public https:// image URL..."
                    value={planImageUrl.startsWith('data:') ? '' : planImageUrl}
                    onChange={(e) => {
                      setUploadedImageDataUrl('');
                      setClearImageFlag(false);
                      setPlanImageUrl(e.target.value);
                    }}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              {/* Name & Color */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Membership Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Adult Unlimited Jiu-Jitsu"
                    value={planName}
                    onChange={(e) => setPlanName(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Accent Color
                  </label>
                  <div className="flex items-center gap-2 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2">
                    <input
                      type="color"
                      value={planColor}
                      onChange={(e) => setPlanColor(e.target.value)}
                      className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                    />
                    <div className="flex flex-wrap gap-1">
                      {COLOR_SWATCHES.slice(0, 5).map((sw) => (
                        <button
                          key={sw}
                          type="button"
                          onClick={() => setPlanColor(sw)}
                          className={`w-4 h-4 rounded-full border ${
                            planColor === sw ? 'border-white scale-110' : 'border-zinc-700'
                          }`}
                          style={{ backgroundColor: sw }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                  Description (Shown in Stripe &amp; Membership Store)
                </label>
                <textarea
                  rows={2}
                  placeholder="Describe mat access, commitment length, punch card sessions..."
                  value={planDescription}
                  onChange={(e) => setPlanDescription(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-red-600 resize-none"
                />
              </div>

              {/* Multiple Pricing Options & Frequencies */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-white">
                      Pricing Options &amp; Payment Frequencies *
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Configure weekly, bi-weekly, monthly, annual, or one-time options under this plan.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddPricingRow}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5 text-red-400" />
                    <span>Add another member price</span>
                  </button>
                </div>

                <div className="space-y-2.5">
                  {pricingOptions.map((opt, idx) => (
                    <div
                      key={opt.id}
                      className="p-3 rounded-xl bg-zinc-900 border border-zinc-800 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-zinc-300">
                          Spot {idx + 1}
                        </span>
                        <button
                          type="button"
                          disabled={pricingOptions.length <= 1}
                          onClick={() => handleRemovePricingRow(idx)}
                          className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-red-400 disabled:opacity-30"
                          title="Remove price spot"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                            Spot / Option Label
                          </label>
                          <input
                            type="text"
                            required
                            placeholder={`Spot ${idx + 1}`}
                            value={opt.label}
                            onChange={(e) => handleUpdatePricingRow(idx, { label: e.target.value })}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                            Age Group
                          </label>
                          <select
                            value={opt.ageGroup || 'all'}
                            onChange={(e) =>
                              handleUpdatePricingRow(idx, {
                                ageGroup: e.target.value as 'adult' | 'youth' | 'all',
                              })
                            }
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                          >
                            <option value="all">All Ages</option>
                            <option value="adult">Adult</option>
                            <option value="youth">Youth</option>
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                            Amount (USD)
                          </label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-mono text-zinc-500">
                              $
                            </span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              required
                              value={opt.amount}
                              onChange={(e) =>
                                handleUpdatePricingRow(idx, {
                                  amount: parseFloat(e.target.value) || 0,
                                })
                              }
                              className="w-full bg-zinc-950 border border-zinc-800 rounded-lg pl-6 pr-2.5 py-2 text-xs font-mono font-bold tabular-nums text-emerald-400 focus:outline-none focus:border-red-600"
                            />
                          </div>
                        </div>

                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-mono uppercase text-zinc-400 mb-1">
                            Payment Frequency
                          </label>
                          <select
                            value={getFrequencyKey(opt)}
                            onChange={(e) => {
                              const preset = FREQUENCY_PRESETS.find((p) => p.id === e.target.value);
                              if (preset) {
                                handleUpdatePricingRow(idx, {
                                  interval: preset.interval,
                                  intervalCount: preset.intervalCount,
                                });
                              }
                            }}
                            className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                          >
                            {FREQUENCY_PRESETS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Store & Filter Categories */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-white">
                      Store &amp; Filter Categories
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Choose which category tab(s) and Customer Store sections display this membership.
                    </div>
                  </div>
                  {planCategories.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setPlanCategories([])}
                      className="text-[11px] font-bold text-zinc-400 hover:text-red-300"
                    >
                      Clear All
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {VALID_MEMBERSHIP_STORE_CATEGORIES.map((catId) => {
                    const active = planCategories.includes(catId);
                    return (
                      <button
                        key={catId}
                        type="button"
                        onClick={() =>
                          setPlanCategories((prev) =>
                            prev.includes(catId)
                              ? prev.filter((c) => c !== catId)
                              : [...prev, catId]
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border inline-flex items-center gap-1.5 transition-colors ${
                          active
                            ? 'bg-red-600 text-white border-red-500 shadow'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
                        }`}
                      >
                        <span>{active ? '✓' : '+'}</span>
                        <span>{MEMBERSHIP_CATEGORY_LABELS[catId]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Visibility & Permissions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 flex items-center justify-between">
                  <div>
                    <div className="text-xs font-bold text-white">Visible in Membership Store</div>
                    <div className="text-[11px] text-zinc-400">
                      Members can purchase this tier
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={planAvailableInStore}
                    onChange={(e) => setPlanAvailableInStore(e.target.checked)}
                    className="w-4 h-4 accent-red-600 rounded"
                  />
                </div>

                {planStripeProductId && (
                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 flex flex-col justify-center">
                    <div className="text-[10px] font-mono uppercase text-zinc-500">
                      Linked Stripe Product
                    </div>
                    <div className="text-xs font-mono font-bold text-emerald-400 truncate">
                      {planStripeProductId}
                    </div>
                  </div>
                )}
              </div>

              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-black uppercase tracking-wider text-zinc-300">
                      Approved Member Menu Sections
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Select which portal menus members on this plan can access once Stripe approves payment.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const all = [...VALID_PORTAL_MENU_IDS];
                        setPlanAllowedMenus(all);
                        setPlanPermissions((prev) => syncPermissionsFromAllowedMenus(prev, all));
                      }}
                      className="text-[11px] font-bold text-emerald-400 hover:text-emerald-300"
                    >
                      Approve All
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const essential: PortalMenuId[] = [
                          'dashboard',
                          'waivers',
                          'profile',
                          'membership-store',
                        ];
                        setPlanAllowedMenus(essential);
                        setPlanPermissions((prev) =>
                          syncPermissionsFromAllowedMenus(prev, essential)
                        );
                      }}
                      className="text-[11px] font-bold text-zinc-400 hover:text-zinc-200"
                    >
                      Essential Only
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                  {PORTAL_MENU_OPTIONS.map((menuOpt) => {
                    const isAllowed = planAllowedMenus.includes(menuOpt.id);
                    return (
                      <button
                        key={menuOpt.id}
                        type="button"
                        onClick={() => {
                          const next = isAllowed
                            ? planAllowedMenus.filter((m) => m !== menuOpt.id)
                            : [...planAllowedMenus, menuOpt.id];
                          setPlanAllowedMenus(next);
                          setPlanPermissions((prev) =>
                            syncPermissionsFromAllowedMenus(prev, next)
                          );
                        }}
                        className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-2 font-bold transition-colors ${
                          isAllowed
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                            : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                        }`}
                      >
                        <span className="truncate">{menuOpt.label}</span>
                        <span className="font-mono shrink-0">{isAllowed ? '✓' : '✕'}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 disabled:opacity-50"
                >
                  {savingPlan ? 'Saving & Syncing Stripe...' : 'Save & Sync Stripe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
};
