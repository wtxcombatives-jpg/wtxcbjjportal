import React, { useEffect, useRef, useState } from 'react';
import {
  AcademyContactConfig,
  KioskConfig,
  LoginScreenConfig,
  MenuNavConfigItem,
  PortalConfig,
  PortalIntegrationsConfig,
} from '../types';
import {
  DEFAULT_ACADEMY_CONTACT,
  DEFAULT_KIOSK_CONFIG,
  DEFAULT_LOGIN_SCREEN,
  DEFAULT_MAIN_MENU,
  DEFAULT_PORTAL_CONFIG,
  DEFAULT_STAFF_MENU,
  fetchStripeStatusFromApi,
  sanitizeSafeImageUrl,
  sanitizeSafeLinkUrl,
  StripeKeyMode,
} from '../services/firestoreSheets';
import {
  CalendarVerificationResult,
  connectGoogleCalendarAccount,
  DEFAULT_GOOGLE_CALENDAR_ID,
  getCachedCalendarAccessToken,
  getCachedCalendarAccountEmail,
  GoogleCalendarSummary,
  listUserGoogleCalendars,
  verifyGoogleCalendarLink,
} from '../services/googleCalendar';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Building2,
  Calendar as CalendarIcon,
  CheckCircle2,
  Eye,
  EyeOff,
  Flame,
  Image as ImageIcon,
  LayoutTemplate,
  Link2,
  Lock,
  LogIn,
  Mail,
  MapPin,
  Menu as MenuIcon,
  Phone,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Settings as SettingsIcon,
  Share2,
  ShieldCheck,
  Tablet,
  Trash2,
  Upload,
} from 'lucide-react';

type SettingsSubTab = 'general' | 'menu' | 'login' | 'kiosk' | 'integrations';

interface AdminSettingsViewProps {
  portalConfig: PortalConfig;
  portalIntegrations: PortalIntegrationsConfig;
  onSavePortalConfig: (cfg: PortalConfig) => Promise<void>;
  onSavePortalIntegrations: (cfg: PortalIntegrationsConfig) => Promise<void>;
  onOpenKiosk?: () => void;
}

async function resizeImageFileToDataUrl(
  file: File,
  maxWidth: number,
  maxHeight: number
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
        const w = Math.max(1, Math.round(img.width * ratio));
        const h = Math.max(1, Math.round(img.height * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const isPng = file.type === 'image/png' || file.type === 'image/webp';
        let dataUrl = canvas.toDataURL(isPng ? 'image/png' : 'image/jpeg', 0.85);
        if (dataUrl.length > 220000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.72);
        }
        if (dataUrl.length > 240000) {
          reject(new Error('Image is still too large after compression. Please use a smaller image or hosted URL.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export const AdminSettingsView: React.FC<AdminSettingsViewProps> = ({
  portalConfig,
  portalIntegrations,
  onSavePortalConfig,
  onSavePortalIntegrations,
  onOpenKiosk,
}) => {
  const [subTab, setSubTab] = useState<SettingsSubTab>('general');
  const [draft, setDraft] = useState<PortalConfig>(portalConfig);
  const [draftIntegrations, setDraftIntegrations] =
    useState<PortalIntegrationsConfig>(portalIntegrations);

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);

  // Custom link adder state
  const [showAddCustomLink, setShowAddCustomLink] = useState(false);
  const [customLinkLabel, setCustomLinkLabel] = useState('');
  const [customLinkUrl, setCustomLinkUrl] = useState('');

  // Login preview tab state
  const [previewAuthTab, setPreviewAuthTab] = useState<'signin' | 'signup'>('signin');

  // Server Stripe connection diagnostics
  const [checkingStripeStatus, setCheckingStripeStatus] = useState(false);
  const [stripeServerStatus, setStripeServerStatus] = useState<{
    stripeConfigured: boolean;
    stripeMode: StripeKeyMode;
    liveCheckOk?: boolean;
    liveCheckError?: string;
    error?: string;
  } | null>(null);

  // Google Calendar link verification diagnostics
  const [calendarToken, setCalendarToken] = useState<string | null>(() =>
    getCachedCalendarAccessToken()
  );
  const [calendarEmail, setCalendarEmail] = useState<string | null>(() =>
    getCachedCalendarAccountEmail()
  );
  const [connectingCalendar, setConnectingCalendar] = useState(false);
  const [verifyingCalendar, setVerifyingCalendar] = useState(false);
  const [calendarVerification, setCalendarVerification] =
    useState<CalendarVerificationResult | null>(null);
  const [availableCalendars, setAvailableCalendars] = useState<GoogleCalendarSummary[]>([]);
  const [calendarError, setCalendarError] = useState<string | null>(null);

  const menuLogoFileRef = useRef<HTMLInputElement | null>(null);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);
  const loginLogoFileRef = useRef<HTMLInputElement | null>(null);
  const kioskLogoFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(portalConfig);
  }, [portalConfig]);

  useEffect(() => {
    setDraftIntegrations(portalIntegrations);
  }, [portalIntegrations]);

  const refreshStripeStatus = async () => {
    setCheckingStripeStatus(true);
    try {
      const status = await fetchStripeStatusFromApi();
      setStripeServerStatus(status);
    } finally {
      setCheckingStripeStatus(false);
    }
  };

  const runCalendarVerification = async (token: string, calId: string) => {
    setVerifyingCalendar(true);
    setCalendarError(null);
    try {
      const [cals, verification] = await Promise.all([
        listUserGoogleCalendars(token).catch(() => [] as GoogleCalendarSummary[]),
        verifyGoogleCalendarLink(token, calId),
      ]);
      setAvailableCalendars(cals);
      setCalendarVerification(verification);
      if (verification.linked) {
        setDraftIntegrations((prev) => ({
          ...prev,
          googleCalendarId: verification.calendarId,
          googleCalendarSummary: verification.summary || prev.googleCalendarSummary || '',
        }));
      }
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify Google Calendar.';
      setCalendarError(msg);
      if (msg.toLowerCase().includes('expired')) {
        setCalendarToken(null);
      }
    } finally {
      setVerifyingCalendar(false);
    }
  };

  const handleConnectGoogleCalendar = async () => {
    setConnectingCalendar(true);
    setCalendarError(null);
    try {
      const res = await connectGoogleCalendarAccount();
      setCalendarToken(res.accessToken);
      setCalendarEmail(res.email);
      await runCalendarVerification(
        res.accessToken,
        draftIntegrations.googleCalendarId || DEFAULT_GOOGLE_CALENDAR_ID
      );
    } catch (err: any) {
      setCalendarError(err?.message || 'Unable to connect Google account.');
    } finally {
      setConnectingCalendar(false);
    }
  };

  useEffect(() => {
    refreshStripeStatus();
  }, []);

  useEffect(() => {
    if (subTab === 'integrations') {
      refreshStripeStatus();
      const tok = getCachedCalendarAccessToken();
      setCalendarToken(tok);
      setCalendarEmail(getCachedCalendarAccountEmail());
      if (tok) {
        runCalendarVerification(
          tok,
          draftIntegrations.googleCalendarId || DEFAULT_GOOGLE_CALENDAR_ID
        );
      }
    }
  }, [subTab]);

  const showSaved = (msg: string) => {
    setErrorNotice(null);
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice((prev) => (prev === msg ? null : prev)), 3500);
  };

  const handleUploadImage = async (
    file: File | undefined,
    maxW: number,
    maxH: number,
    onDone: (dataUrl: string) => void
  ) => {
    if (!file) return;
    setErrorNotice(null);
    try {
      const url = await resizeImageFileToDataUrl(file, maxW, maxH);
      onDone(url);
    } catch (err: any) {
      setErrorNotice(err?.message || 'Unable to process image upload');
    }
  };

  const saveConfigSection = async (nextConfig: PortalConfig, successLabel: string) => {
    setSaving(true);
    setErrorNotice(null);
    try {
      await onSavePortalConfig(nextConfig);
      showSaved(successLabel);
    } catch (err: any) {
      setErrorNotice(err?.message || 'Failed to save portal settings');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIntegrations = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorNotice(null);
    try {
      await onSavePortalIntegrations(draftIntegrations);
      showSaved('Integrations & module visibility saved.');
    } catch (err: any) {
      setErrorNotice(err?.message || 'Failed to save integration settings');
    } finally {
      setSaving(false);
    }
  };

  const moveItem = (
    listKey: 'mainMenu' | 'staffMenu',
    index: number,
    direction: -1 | 1
  ) => {
    const list = [...draft.menuConfig[listKey]];
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(targetIdx, 0, moved);
    setDraft({
      ...draft,
      menuConfig: {
        ...draft.menuConfig,
        [listKey]: list,
      },
    });
  };

  const updateMenuItem = (
    listKey: 'mainMenu' | 'staffMenu',
    index: number,
    patch: Partial<MenuNavConfigItem>
  ) => {
    const list = draft.menuConfig[listKey].map((item, idx) =>
      idx === index ? { ...item, ...patch } : item
    );
    setDraft({
      ...draft,
      menuConfig: {
        ...draft.menuConfig,
        [listKey]: list,
      },
    });
  };

  const removeCustomMenuItem = (index: number) => {
    const list = draft.menuConfig.mainMenu.filter((_, idx) => idx !== index);
    setDraft({
      ...draft,
      menuConfig: {
        ...draft.menuConfig,
        mainMenu: list,
      },
    });
  };

  const handleAddCustomLink = (e: React.FormEvent) => {
    e.preventDefault();
    const safeUrl = sanitizeSafeLinkUrl(customLinkUrl);
    if (!customLinkLabel.trim() || !safeUrl) {
      setErrorNotice('Please enter a label and a valid https:// link URL.');
      return;
    }
    const newItem: MenuNavConfigItem = {
      id: `custom-${Date.now()}`,
      label: customLinkLabel.trim().slice(0, 60),
      visible: true,
      isCustom: true,
      url: safeUrl,
    };
    setDraft({
      ...draft,
      menuConfig: {
        ...draft.menuConfig,
        mainMenu: [...draft.menuConfig.mainMenu, newItem],
      },
    });
    setCustomLinkLabel('');
    setCustomLinkUrl('');
    setShowAddCustomLink(false);
    setErrorNotice(null);
  };

  const safeMenuLogo = sanitizeSafeImageUrl(draft.menuLogoUrl);
  const safeBannerImg = sanitizeSafeImageUrl(draft.dashboardBanner.imageUrl);
  const safeLoginLogo = sanitizeSafeImageUrl(draft.loginScreen.logoUrl);
  const kioskCfg: KioskConfig = {
    ...DEFAULT_KIOSK_CONFIG,
    ...(draft.kioskConfig || {}),
  };
  const safeKioskLogo = sanitizeSafeImageUrl(
    kioskCfg.logoUrl ? kioskCfg.logoUrl : draft.menuLogoUrl
  );
  const updateKioskField = (patch: Partial<KioskConfig>) => {
    setDraft({
      ...draft,
      kioskConfig: {
        ...DEFAULT_KIOSK_CONFIG,
        ...(draft.kioskConfig || {}),
        ...patch,
      },
    });
  };

  const tabs: { key: SettingsSubTab; label: string; icon: React.ComponentType<any> }[] = [
    { key: 'general', label: 'General', icon: SettingsIcon },
    { key: 'menu', label: 'Menu & Navigation', icon: MenuIcon },
    { key: 'login', label: 'Login Screen', icon: LogIn },
    { key: 'kiosk', label: 'Check-In Kiosk', icon: QrCode },
    { key: 'integrations', label: 'Integrations & Access', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-6 pb-12">
      {/* Page Title & Upper Tab Bar (matching Image 2 structure in dark/red theme) */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black uppercase tracking-wide text-white">
              Settings
            </h1>
            <p className="text-xs text-zinc-400">
              Customize portal branding, navigation menus, login screen appearance, and academy integrations.
            </p>
          </div>

          {savedNotice && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{savedNotice}</span>
            </div>
          )}
        </div>

        {/* Upper Navigation Tabs */}
        <div className="flex items-center gap-1.5 border-b border-zinc-800 pb-3 overflow-x-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = subTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSubTab(tab.key);
                  setErrorNotice(null);
                }}
                className={`px-4 py-2 rounded-xl text-xs font-bold tracking-wide transition-all whitespace-nowrap inline-flex items-center gap-2 border ${
                  isActive
                    ? 'bg-red-600 text-white border-red-600 shadow-lg shadow-red-600/20'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {stripeServerStatus && !stripeServerStatus.stripeConfigured && (
        <div className="bg-amber-500/15 border border-amber-500/40 rounded-xl px-4 py-3 text-xs font-bold text-amber-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Stripe server key not configured — new signups cannot create a Stripe customer</span>
        </div>
      )}

      {errorNotice && (
        <div className="bg-red-500/15 border border-red-500/30 rounded-xl px-4 py-2.5 text-xs font-bold text-red-400">
          {errorNotice}
        </div>
      )}

      {/* TAB 1: GENERAL (Menu Logo + Dashboard Banner) */}
      {subTab === 'general' && (
        <div className="space-y-6">
          {/* Card 1: Menu Logo & Home Screen App Icon */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                Menu Logo &amp; Home Screen App Icon
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Used in the portal sidebar menu, check-in kiosk header, and as your iPhone/Android Home Screen icon with the short name{' '}
                <strong className="text-zinc-200">
                  {(draft.academyContact?.shortName || 'WTXC').trim().slice(0, 12) || 'WTXC'}
                </strong>.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-5">
              <div className="flex items-center gap-4 shrink-0">
                <div className="w-24 h-24 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-center overflow-hidden">
                  {safeMenuLogo ? (
                    <img
                      src={safeMenuLogo}
                      alt="Menu logo preview"
                      className="w-full h-full object-contain p-1.5"
                    />
                  ) : (
                    <Flame className="w-10 h-10 text-red-500" />
                  )}
                </div>

                {/* Home Screen Icon Preview */}
                <div className="flex flex-col items-center gap-1.5 px-3 py-2.5 rounded-2xl bg-zinc-950 border border-zinc-800">
                  <div className="w-14 h-14 rounded-2xl bg-zinc-900 border border-zinc-700 flex items-center justify-center overflow-hidden shadow-md">
                    {safeMenuLogo ? (
                      <img
                        src={safeMenuLogo}
                        alt="App icon preview"
                        className="w-full h-full object-contain p-1"
                      />
                    ) : (
                      <img
                        src="/api/pwa/icon.png"
                        alt="Default app icon"
                        className="w-full h-full object-contain"
                      />
                    )}
                  </div>
                  <span className="text-[11px] font-bold text-white tracking-tight">
                    {(draft.academyContact?.shortName || 'WTXC').trim().slice(0, 12) || 'WTXC'}
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full space-y-2.5">
                <label className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                  Hosted Image URL
                </label>
                <input
                  type="text"
                  placeholder="https://..."
                  value={draft.menuLogoUrl.startsWith('data:') ? '' : draft.menuLogoUrl}
                  onChange={(e) =>
                    setDraft({ ...draft, menuLogoUrl: e.target.value })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 font-mono focus:outline-none focus:border-red-600"
                />

                <div className="flex flex-wrap items-center gap-2.5">
                  <input
                    ref={menuLogoFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) =>
                      handleUploadImage(e.target.files?.[0], 512, 512, (dataUrl) =>
                        setDraft({ ...draft, menuLogoUrl: dataUrl })
                      )
                    }
                  />
                  <button
                    type="button"
                    onClick={() => menuLogoFileRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload Image</span>
                  </button>
                  {draft.menuLogoUrl && (
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, menuLogoUrl: '' })}
                      className="px-3 py-2 rounded-xl text-xs font-bold text-zinc-400 hover:text-red-400 transition-colors"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Dashboard Banner */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider text-white">
                  Dashboard Banner
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Customize the Academy Dashboard header background image, opacity, scale, and alignment.
                </p>
              </div>
              <LayoutTemplate className="w-5 h-5 text-red-500" />
            </div>

            {/* Live Banner Preview */}
            <div className="relative h-28 rounded-2xl bg-zinc-950 border border-zinc-800 overflow-hidden flex items-center px-6">
              {safeBannerImg && (
                <div
                  className="absolute inset-0 bg-no-repeat transition-all"
                  style={{
                    backgroundImage: `url(${safeBannerImg})`,
                    opacity: draft.dashboardBanner.opacity / 100,
                    backgroundSize: `${draft.dashboardBanner.scale}%`,
                    backgroundPosition: `${draft.dashboardBanner.posX}% ${draft.dashboardBanner.posY}%`,
                  }}
                />
              )}
              <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/40 to-transparent pointer-events-none" />
              <div className="relative z-10 flex items-center justify-between w-full">
                <span className="text-lg sm:text-xl font-black uppercase tracking-wider text-white">
                  ACADEMY DASHBOARD
                </span>
                <span className="px-3 py-1 rounded-full bg-zinc-900/90 border border-zinc-700 text-[11px] font-mono text-zinc-300">
                  Live Preview
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="block text-[11px] font-mono uppercase tracking-wider text-zinc-400">
                Hosted Image URL
              </label>
              <input
                type="text"
                placeholder="https://..."
                value={
                  draft.dashboardBanner.imageUrl.startsWith('data:')
                    ? ''
                    : draft.dashboardBanner.imageUrl
                }
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    dashboardBanner: { ...draft.dashboardBanner, imageUrl: e.target.value },
                  })
                }
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 font-mono focus:outline-none focus:border-red-600"
              />
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  ref={bannerFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="hidden"
                  onChange={(e) =>
                    handleUploadImage(e.target.files?.[0], 1200, 360, (dataUrl) =>
                      setDraft({
                        ...draft,
                        dashboardBanner: { ...draft.dashboardBanner, imageUrl: dataUrl },
                      })
                    )
                  }
                />
                <button
                  type="button"
                  onClick={() => bannerFileRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload Image</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      dashboardBanner: DEFAULT_PORTAL_CONFIG.dashboardBanner,
                    })
                  }
                  className="px-3 py-2 rounded-xl text-xs font-bold text-zinc-400 hover:text-white inline-flex items-center gap-1.5 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset banner defaults</span>
                </button>
              </div>
            </div>

            {/* 4 Sliders */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
              <label className="space-y-1.5 text-xs">
                <div className="flex justify-between font-mono text-zinc-300">
                  <span>Opacity</span>
                  <span className="text-red-400 font-bold">{draft.dashboardBanner.opacity}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draft.dashboardBanner.opacity}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      dashboardBanner: {
                        ...draft.dashboardBanner,
                        opacity: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-red-600"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <div className="flex justify-between font-mono text-zinc-300">
                  <span>Scale</span>
                  <span className="text-red-400 font-bold">{draft.dashboardBanner.scale}%</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={200}
                  value={draft.dashboardBanner.scale}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      dashboardBanner: {
                        ...draft.dashboardBanner,
                        scale: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-red-600"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <div className="flex justify-between font-mono text-zinc-300">
                  <span>Horizontal position</span>
                  <span className="text-red-400 font-bold">{draft.dashboardBanner.posX}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draft.dashboardBanner.posX}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      dashboardBanner: {
                        ...draft.dashboardBanner,
                        posX: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-red-600"
                />
              </label>

              <label className="space-y-1.5 text-xs">
                <div className="flex justify-between font-mono text-zinc-300">
                  <span>Vertical position</span>
                  <span className="text-red-400 font-bold">{draft.dashboardBanner.posY}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={draft.dashboardBanner.posY}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      dashboardBanner: {
                        ...draft.dashboardBanner,
                        posY: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-red-600"
                />
              </label>
            </div>
          </div>

          {/* Card 3: Academy Contact Information & AI Messenger Reference */}
          {(() => {
            const contact: AcademyContactConfig = {
              ...DEFAULT_ACADEMY_CONTACT,
              ...(draft.academyContact || {}),
            };
            const updateContact = (patch: Partial<AcademyContactConfig>) =>
              setDraft({
                ...draft,
                academyContact: {
                  ...contact,
                  ...patch,
                },
              });

            const previewAddress =
              [
                contact.streetAddress.trim(),
                [contact.city.trim(), contact.state.trim()].filter(Boolean).join(', '),
                contact.zipCode.trim(),
              ]
                .filter(Boolean)
                .join(', ') || 'our academy (address pending in Admin Settings)';

            return (
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-black uppercase tracking-wider text-white flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-red-500" />
                      <span>Academy Contact Information &amp; AI Messenger Details</span>
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Changes here immediately update what the AI Coach / Messenger shares for gym location, contact phone/email, Facebook, and head instructor.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-bold uppercase tracking-wider text-zinc-400">
                      Academy Name
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={contact.academyName}
                      onChange={(e) => updateContact({ academyName: e.target.value })}
                      placeholder="West Texas Combatives"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-red-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold uppercase tracking-wider text-zinc-400">
                      Short Name / Acronym
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={contact.shortName}
                      onChange={(e) => updateContact({ shortName: e.target.value })}
                      placeholder="WTXC"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-red-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold uppercase tracking-wider text-zinc-400">
                      Owner / Head Coach
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={contact.ownerName}
                      onChange={(e) => updateContact({ ownerName: e.target.value })}
                      placeholder="Coach Jerimie Fry"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>

                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3 text-xs">
                  <div className="text-[11px] font-black uppercase tracking-wider text-zinc-300 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-red-500" />
                    <span>Academy Physical Address</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                    <div className="sm:col-span-3 space-y-1">
                      <label className="block text-[10px] font-mono uppercase text-zinc-400">
                        Street Address
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={contact.streetAddress}
                        onChange={(e) => updateContact({ streetAddress: e.target.value })}
                        placeholder="e.g. 5852 Bridlewood Court"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                      />
                    </div>

                    <div className="sm:col-span-1 space-y-1">
                      <label className="block text-[10px] font-mono uppercase text-zinc-400">
                        City
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={contact.city}
                        onChange={(e) => updateContact({ city: e.target.value })}
                        placeholder="San Angelo"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                      />
                    </div>

                    <div className="sm:col-span-1 space-y-1">
                      <label className="block text-[10px] font-mono uppercase text-zinc-400">
                        State
                      </label>
                      <input
                        type="text"
                        maxLength={40}
                        value={contact.state}
                        onChange={(e) => updateContact({ state: e.target.value })}
                        placeholder="Texas"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                      />
                    </div>

                    <div className="sm:col-span-1 space-y-1">
                      <label className="block text-[10px] font-mono uppercase text-zinc-400">
                        ZIP Code
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={contact.zipCode}
                        onChange={(e) => updateContact({ zipCode: e.target.value })}
                        placeholder="76904"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1">
                    <label className="block font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Phone Number</span>
                    </label>
                    <input
                      type="tel"
                      maxLength={40}
                      value={contact.phone}
                      onChange={(e) => updateContact({ phone: e.target.value })}
                      placeholder="(325) 253-5170"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <Mail className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Contact Email</span>
                    </label>
                    <input
                      type="email"
                      maxLength={254}
                      value={contact.email}
                      onChange={(e) => updateContact({ email: e.target.value })}
                      placeholder="wtxcombatives@gmail.com"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                      <Share2 className="w-3.5 h-3.5 text-blue-400" />
                      <span>Facebook Handle / Page</span>
                    </label>
                    <input
                      type="text"
                      maxLength={160}
                      value={contact.facebookHandle}
                      onChange={(e) => updateContact({ facebookHandle: e.target.value })}
                      placeholder="@westtexascombatives"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-zinc-950/90 border border-zinc-800 text-xs text-zinc-300 space-y-1">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                    AI Messenger Closing Reference Preview
                  </div>
                  <p className="italic text-zinc-200 leading-relaxed">
                    &ldquo;If you would like more information, speak with{' '}
                    <span className="text-white font-semibold not-italic">{contact.ownerName || 'Coach Jerimie Fry'}</span> at{' '}
                    <span className="text-white font-semibold not-italic">{contact.shortName || 'WTXC'}</span> located at{' '}
                    <span className="text-white font-semibold not-italic">{previewAddress}</span>, during the next training session.&rdquo;
                  </p>
                </div>
              </div>
            );
          })()}

          <div className="flex justify-start">
            <button
              type="button"
              disabled={saving}
              onClick={() =>
                saveConfigSection(
                  {
                    ...draft,
                    academyContact: {
                      ...DEFAULT_ACADEMY_CONTACT,
                      ...(draft.academyContact || {}),
                    },
                  },
                  'General settings & academy contact info saved and synced to AI Messenger!'
                )
              }
              className="px-6 py-3 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 inline-flex items-center gap-2 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save General Settings & Contact Info'}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 2: MENU & NAVIGATION (Upper tab, replacing bottom-of-page placement) */}
      {subTab === 'menu' && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black uppercase tracking-wide text-white">
                Menu &amp; Navigation
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Reorder links, rename labels, toggle visibility, or add custom external links for your sidebar.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    menuConfig: {
                      mainMenu: DEFAULT_MAIN_MENU,
                      staffMenu: DEFAULT_STAFF_MENU,
                    },
                  })
                }
                className="px-3.5 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Order</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddCustomLink((v) => !v)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white border border-zinc-700 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5 text-red-400" />
                <span>Add custom link</span>
              </button>
            </div>
          </div>

          {showAddCustomLink && (
            <form
              onSubmit={handleAddCustomLink}
              className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3"
            >
              <input
                type="text"
                required
                placeholder="Link label (e.g. Tournament Calendar)"
                value={customLinkLabel}
                onChange={(e) => setCustomLinkLabel(e.target.value)}
                className="sm:col-span-4 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
              />
              <input
                type="url"
                required
                placeholder="https://..."
                value={customLinkUrl}
                onChange={(e) => setCustomLinkUrl(e.target.value)}
                className="sm:col-span-6 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-red-600"
              />
              <button
                type="submit"
                className="sm:col-span-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase rounded-lg"
              >
                Add Link
              </button>
            </form>
          )}

          {/* Main Portal Menu */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-zinc-300 font-mono">
              Main Portal Menu
            </h3>
            <div className="border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 bg-zinc-950/60 overflow-hidden">
              {draft.menuConfig.mainMenu.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-zinc-900/60 transition-colors"
                >
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem('mainMenu', idx, -1)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.menuConfig.mainMenu.length - 1}
                      onClick={() => moveItem('mainMenu', idx, 1)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={item.label}
                    onChange={(e) =>
                      updateMenuItem('mainMenu', idx, { label: e.target.value })
                    }
                    className={`flex-1 bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-900 rounded-lg px-2.5 py-1 text-xs font-bold focus:outline-none ${
                      item.visible ? 'text-white' : 'text-zinc-500 line-through'
                    }`}
                  />

                  {item.isCustom && item.url && (
                    <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono text-zinc-400 bg-zinc-900 border border-zinc-800 px-2 py-0.5 rounded max-w-[180px] truncate">
                      <Link2 className="w-3 h-3 text-red-400 shrink-0" />
                      <span className="truncate">{item.url}</span>
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      updateMenuItem('mainMenu', idx, { visible: !item.visible })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border inline-flex items-center gap-1 ${
                      item.visible
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                    }`}
                  >
                    {item.visible ? (
                      <>
                        <Eye className="w-3 h-3" />
                        <span>Shown</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3 h-3" />
                        <span>Hidden</span>
                      </>
                    )}
                  </button>

                  {item.isCustom && (
                    <button
                      type="button"
                      onClick={() => removeCustomMenuItem(idx)}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-600/15"
                      title="Delete custom link"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Staff Menu */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-red-400 font-mono">
              Staff Menu (Admin &amp; Coach)
            </h3>
            <div className="border border-zinc-800 rounded-xl divide-y divide-zinc-800/80 bg-zinc-950/60 overflow-hidden">
              {draft.menuConfig.staffMenu.map((item, idx) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 px-3.5 py-2.5 hover:bg-zinc-900/60 transition-colors"
                >
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveItem('staffMenu', idx, -1)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                      title="Move up"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === draft.menuConfig.staffMenu.length - 1}
                      onClick={() => moveItem('staffMenu', idx, 1)}
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
                      title="Move down"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <input
                    type="text"
                    value={item.label}
                    onChange={(e) =>
                      updateMenuItem('staffMenu', idx, { label: e.target.value })
                    }
                    className={`flex-1 bg-transparent border border-transparent focus:border-zinc-700 focus:bg-zinc-900 rounded-lg px-2.5 py-1 text-xs font-bold focus:outline-none ${
                      item.visible ? 'text-white' : 'text-zinc-500 line-through'
                    }`}
                  />

                  <button
                    type="button"
                    disabled={item.id === 'admin-settings'}
                    onClick={() =>
                      updateMenuItem('staffMenu', idx, { visible: !item.visible })
                    }
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold border inline-flex items-center gap-1 disabled:opacity-60 ${
                      item.visible
                        ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                        : 'bg-zinc-900 text-zinc-500 border-zinc-800'
                    }`}
                  >
                    {item.visible ? (
                      <>
                        <Eye className="w-3 h-3" />
                        <span>Shown</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3 h-3" />
                        <span>Hidden</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-2 flex justify-start">
            <button
              type="button"
              disabled={saving}
              onClick={() => saveConfigSection(draft, 'Menu order and labels saved.')}
              className="px-6 py-3 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 inline-flex items-center gap-2 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save menu changes'}</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: LOGIN SCREEN LIVE EDITOR */}
      {subTab === 'login' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Controls */}
          <div className="lg:col-span-6 bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-black uppercase tracking-wide text-white">
                  Customize Login Screen
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Edit the logo, headings, and button labels live on the right, then save to publish.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft({ ...draft, loginScreen: DEFAULT_LOGIN_SCREEN })
                }
                className="px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 text-[11px] font-bold inline-flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Defaults</span>
              </button>
            </div>

            {/* Top Logo Control */}
            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-zinc-300">
                <ImageIcon className="w-3.5 h-3.5 text-red-500" />
                <span>Top Login Logo</span>
              </div>
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center overflow-hidden shrink-0">
                  {safeLoginLogo ? (
                    <img
                      src={safeLoginLogo}
                      alt="Login logo preview"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <Flame className="w-7 h-7 text-red-500" />
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <input
                    type="text"
                    placeholder="Hosted logo URL (https://...)"
                    value={
                      draft.loginScreen.logoUrl.startsWith('data:')
                        ? ''
                        : draft.loginScreen.logoUrl
                    }
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        loginScreen: { ...draft.loginScreen, logoUrl: e.target.value },
                      })
                    }
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white font-mono focus:outline-none focus:border-red-600"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      ref={loginLogoFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) =>
                        handleUploadImage(e.target.files?.[0], 256, 256, (dataUrl) =>
                          setDraft({
                            ...draft,
                            loginScreen: { ...draft.loginScreen, logoUrl: dataUrl },
                          })
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() => loginLogoFileRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-[11px] font-bold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload Logo</span>
                    </button>
                    {draft.loginScreen.logoUrl && (
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            loginScreen: { ...draft.loginScreen, logoUrl: '' },
                          })
                        }
                        className="text-[11px] font-bold text-zinc-400 hover:text-red-400"
                      >
                        Use Default Icon
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Text & Button Inputs */}
            <div className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Portal Title
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={draft.loginScreen.title}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      loginScreen: { ...draft.loginScreen, title: e.target.value },
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-bold focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Subtitle Text
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={draft.loginScreen.subtitle}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      loginScreen: { ...draft.loginScreen, subtitle: e.target.value },
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Google Button Text
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={draft.loginScreen.googleButtonText}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      loginScreen: {
                        ...draft.loginScreen,
                        googleButtonText: e.target.value,
                      },
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Divider Text
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={draft.loginScreen.dividerText}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      loginScreen: { ...draft.loginScreen, dividerText: e.target.value },
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Email Sign-In Button
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draft.loginScreen.emailButtonText}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        loginScreen: {
                          ...draft.loginScreen,
                          emailButtonText: e.target.value,
                        },
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Create Account Button
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={draft.loginScreen.signupButtonText}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        loginScreen: {
                          ...draft.loginScreen,
                          signupButtonText: e.target.value,
                        },
                      })
                    }
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Security / Trial Notice Text
                </label>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={draft.loginScreen.noticeText}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      loginScreen: { ...draft.loginScreen, noticeText: e.target.value },
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white resize-none focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Footer Text
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={draft.loginScreen.footerText}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      loginScreen: { ...draft.loginScreen, footerText: e.target.value },
                    })
                  }
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-red-600"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() => saveConfigSection(draft, 'Login screen saved and published live!')}
              className="w-full py-3.5 px-5 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving Login Screen...' : 'Save Login Screen'}</span>
            </button>
          </div>

          {/* Right Column: Live Interactive Login Preview */}
          <div className="lg:col-span-6 bg-zinc-950 border border-zinc-800 rounded-2xl p-6 space-y-4 sticky top-20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-400 font-mono">
                Live Login Screen Preview
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold uppercase">
                Live Editing
              </span>
            </div>

            <div className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-5 sm:p-7 relative overflow-hidden">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(220,38,38,0.14)_0%,transparent_70%)] pointer-events-none" />

              <div className="max-w-sm mx-auto bg-zinc-900/95 border border-zinc-800 rounded-2xl p-6 shadow-2xl relative z-10">
                <div className="text-center">
                  <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-red-600/10 border border-red-600/30 text-red-500 mb-3 overflow-hidden">
                    {safeLoginLogo ? (
                      <img
                        src={safeLoginLogo}
                        alt="Preview logo"
                        className="w-full h-full object-contain p-1.5"
                      />
                    ) : (
                      <Flame className="w-7 h-7" />
                    )}
                  </div>

                  <h3 className="text-xl font-black tracking-wider uppercase text-white">
                    {draft.loginScreen.title || 'WTX COMBATIVES'}
                  </h3>
                  {draft.loginScreen.subtitle && (
                    <p className="text-[11px] font-mono uppercase tracking-widest text-zinc-400 mt-1">
                      {draft.loginScreen.subtitle}
                    </p>
                  )}
                </div>

                <div className="mt-5 w-full py-3 px-4 bg-red-600 text-white font-black uppercase tracking-wider rounded-xl text-[11px] shadow-lg shadow-red-600/30 text-center">
                  {draft.loginScreen.googleButtonText || 'Continue with Google (No Password)'}
                </div>

                <div className="relative my-4 flex items-center">
                  <div className="flex-1 border-t border-zinc-800" />
                  <span className="px-2.5 text-[9px] font-mono uppercase tracking-widest text-zinc-500 text-center">
                    {draft.loginScreen.dividerText || 'Or use iCloud, Yahoo, or any email'}
                  </span>
                  <div className="flex-1 border-t border-zinc-800" />
                </div>

                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-950 border border-zinc-800 mb-3">
                  <button
                    type="button"
                    onClick={() => setPreviewAuthTab('signin')}
                    className={`py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                      previewAuthTab === 'signin' ? 'bg-zinc-800 text-white' : 'text-zinc-500'
                    }`}
                  >
                    Email Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewAuthTab('signup')}
                    className={`py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider ${
                      previewAuthTab === 'signup' ? 'bg-zinc-800 text-white' : 'text-zinc-500'
                    }`}
                  >
                    Create Account
                  </button>
                </div>

                <div className="space-y-2.5">
                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-500 flex items-center gap-2">
                    <Mail className="w-3.5 h-3.5" />
                    <span>athlete@icloud.com</span>
                  </div>
                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-500 flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5" />
                    <span>••••••••</span>
                  </div>
                  <div className="w-full py-2.5 px-3 bg-zinc-800 text-white font-black uppercase tracking-wider rounded-xl text-[11px] border border-zinc-700 text-center">
                    {previewAuthTab === 'signup'
                      ? draft.loginScreen.signupButtonText || 'Create Trial Member Account'
                      : draft.loginScreen.emailButtonText || 'Sign In with Email'}
                  </div>
                </div>

                {draft.loginScreen.noticeText && (
                  <div className="mt-4 p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800/80 flex items-start gap-2 text-left">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <p className="text-[10px] text-zinc-400 leading-relaxed">
                      {draft.loginScreen.noticeText}
                    </p>
                  </div>
                )}

                {draft.loginScreen.footerText && (
                  <div className="mt-4 pt-3 border-t border-zinc-800/80 text-center">
                    <p className="text-[10px] text-zinc-500 font-mono uppercase tracking-wider">
                      {draft.loginScreen.footerText}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: CHECK-IN KIOSK */}
      {subTab === 'kiosk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Kiosk Editor Controls */}
          <div className="lg:col-span-6 bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-black uppercase tracking-wider text-white">
                  Attendance Kiosk Customizer
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Customize the logo, header title, section copy, and no-classes warning on the door check-in kiosk.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {onOpenKiosk && (
                  <button
                    type="button"
                    onClick={onOpenKiosk}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-[11px] font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Tablet className="w-3.5 h-3.5 text-red-400" />
                    <span>Open Kiosk</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setDraft({
                      ...draft,
                      kioskConfig: { ...DEFAULT_KIOSK_CONFIG },
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 text-[11px] font-bold inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Kiosk Header Logo */}
            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[11px] font-mono uppercase tracking-wider text-zinc-300 font-bold">
                  Kiosk Header Logo
                </label>
                <span className="text-[10px] font-mono text-zinc-500">
                  {kioskCfg.logoUrl ? 'Custom Kiosk Logo' : 'Using Menu Logo'}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-zinc-900 border border-zinc-800 flex items-center justify-center overflow-hidden shrink-0">
                  {safeKioskLogo ? (
                    <img
                      src={safeKioskLogo}
                      alt="Kiosk logo preview"
                      className="w-full h-full object-contain p-1.5"
                    />
                  ) : (
                    <Flame className="w-7 h-7 text-red-500" />
                  )}
                </div>
                <div className="flex-1 w-full space-y-2">
                  <input
                    type="text"
                    placeholder="Leave blank to use Menu Logo, or paste https://..."
                    value={kioskCfg.logoUrl.startsWith('data:') ? '' : kioskCfg.logoUrl}
                    onChange={(e) => updateKioskField({ logoUrl: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-600 font-mono focus:outline-none focus:border-red-600"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={kioskLogoFileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      className="hidden"
                      onChange={(e) =>
                        handleUploadImage(e.target.files?.[0], 256, 256, (dataUrl) =>
                          updateKioskField({ logoUrl: dataUrl })
                        )
                      }
                    />
                    <button
                      type="button"
                      onClick={() => kioskLogoFileRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-bold inline-flex items-center gap-1.5"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload Logo</span>
                    </button>
                    {kioskCfg.logoUrl && (
                      <button
                        type="button"
                        onClick={() => updateKioskField({ logoUrl: '' })}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-bold text-zinc-400 hover:text-amber-300 transition-colors"
                      >
                        Use Menu Logo
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Text Fields */}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Top Center Title
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={kioskCfg.title}
                  onChange={(e) => updateKioskField({ title: e.target.value })}
                  placeholder="Attendance Kiosk Check In"
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
                <div className="text-[11px] font-mono uppercase tracking-wider text-red-400 font-bold">
                  Left Section (QR Check-In)
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Section Heading
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={kioskCfg.leftTitle}
                    onChange={(e) => updateKioskField({ leftTitle: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Section Description
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={kioskCfg.leftSubtitle}
                    onChange={(e) => updateKioskField({ leftSubtitle: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 text-xs text-white resize-none focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 space-y-3">
                <div className="text-[11px] font-mono uppercase tracking-wider text-red-400 font-bold">
                  Right Section (Student Form)
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Section Heading
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={kioskCfg.rightTitle}
                    onChange={(e) => updateKioskField({ rightTitle: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Section Description
                  </label>
                  <textarea
                    rows={2}
                    maxLength={300}
                    value={kioskCfg.rightSubtitle}
                    onChange={(e) => updateKioskField({ rightSubtitle: e.target.value })}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-xl p-2.5 text-xs text-white resize-none focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold uppercase tracking-wider text-amber-400 mb-1">
                  No Classes Available Warning Text
                </label>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={kioskCfg.noClassesWarning}
                  onChange={(e) => updateKioskField({ noClassesWarning: e.target.value })}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white resize-none focus:outline-none focus:border-amber-500"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={saving}
              onClick={() =>
                saveConfigSection(
                  {
                    ...draft,
                    kioskConfig: kioskCfg,
                  },
                  'Check-in kiosk branding and text saved!'
                )
              }
              className="w-full py-3.5 px-5 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving Kiosk Settings...' : 'Save Kiosk Settings'}</span>
            </button>
          </div>

          {/* Right Column: Live Kiosk Layout Preview */}
          <div className="lg:col-span-6 bg-zinc-950 border border-zinc-800 rounded-2xl p-6 space-y-4 sticky top-20">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black uppercase tracking-wider text-zinc-400 font-mono">
                Live Door Kiosk Preview
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold uppercase">
                Live Editing
              </span>
            </div>

            <div className="rounded-2xl bg-zinc-950 border border-zinc-800/80 p-5 space-y-5">
              {/* Top-center preview */}
              <div className="flex flex-col items-center text-center gap-2">
                <div className="w-12 h-12 rounded-2xl bg-red-600/15 border border-red-600/40 flex items-center justify-center text-red-500 overflow-hidden">
                  {safeKioskLogo ? (
                    <img
                      src={safeKioskLogo}
                      alt="Kiosk preview logo"
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <Flame className="w-6 h-6" />
                  )}
                </div>
                <div className="text-sm font-black uppercase tracking-wider text-white">
                  {kioskCfg.title || 'Attendance Kiosk Check In'}
                </div>
              </div>

              {/* Split Card with Thin Dividing Line */}
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl grid grid-cols-1 sm:grid-cols-12 overflow-hidden">
                <div className="sm:col-span-5 p-4 sm:border-r border-b sm:border-b-0 border-zinc-800 flex flex-col items-center text-center gap-2.5">
                  <div className="text-[11px] font-black uppercase tracking-wider text-white">
                    {kioskCfg.leftTitle || 'Scan QR Code to Check In'}
                  </div>
                  <div className="w-24 h-24 rounded-xl bg-white text-zinc-950 flex items-center justify-center shadow">
                    <QrCode className="w-16 h-16" />
                  </div>
                  <p className="text-[10px] text-zinc-400 leading-relaxed">
                    {kioskCfg.leftSubtitle}
                  </p>
                </div>

                <div className="sm:col-span-7 p-4 space-y-2.5">
                  <div>
                    <div className="text-[11px] font-black uppercase tracking-wider text-white">
                      {kioskCfg.rightTitle || 'Tablet Check-In'}
                    </div>
                    <p className="text-[10px] text-zinc-400 mt-0.5 leading-relaxed">
                      {kioskCfg.rightSubtitle}
                    </p>
                  </div>
                  <div className="space-y-1.5">
                    <div className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-[10px] text-zinc-500">
                      1. First Name / Athlete...
                    </div>
                    <div className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-[10px] text-zinc-500">
                      2. Today&apos;s Class Dropdown
                    </div>
                    <div className="bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-[10px] text-zinc-500">
                      3. 4-Digit Kiosk Code
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[10px] text-amber-300 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                    <span>{kioskCfg.noClassesWarning || 'No classes available today.'}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: INTEGRATIONS & ATHLETE ACCESS */}
      {subTab === 'integrations' && (() => {
        const pubKey = String(draftIntegrations.stripePublishableKey || '').trim();
        const pubMode: 'live' | 'test' | 'unknown' = pubKey.startsWith('pk_live_')
          ? 'live'
          : pubKey.startsWith('pk_test_')
          ? 'test'
          : 'unknown';
        const secMode = stripeServerStatus?.stripeMode || 'unconfigured';
        const hasModeMismatch =
          stripeServerStatus?.stripeConfigured &&
          (secMode === 'live' || secMode === 'test') &&
          (pubMode === 'live' || pubMode === 'test') &&
          secMode !== pubMode;
        const hasLiveKeyError =
          Boolean(stripeServerStatus?.stripeConfigured) &&
          stripeServerStatus?.liveCheckOk === false;

        return (
        <form
          onSubmit={handleSaveIntegrations}
          className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6 font-mono text-xs"
        >
          <div className="space-y-4 pb-6 border-b border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-white">
                Stripe &amp; Email Configuration
              </h3>
              <button
                type="button"
                disabled={checkingStripeStatus}
                onClick={refreshStripeStatus}
                className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${checkingStripeStatus ? 'animate-spin' : ''}`} />
                <span>{checkingStripeStatus ? 'Checking...' : 'Check Server Connection'}</span>
              </button>
            </div>

            {/* Live Server Stripe Secret Status */}
            <div
              className={`p-4 rounded-xl border space-y-2 ${
                hasModeMismatch || hasLiveKeyError
                  ? 'bg-red-600/15 border-red-500/40 text-red-200'
                  : stripeServerStatus?.stripeConfigured
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-bold">
                  {hasModeMismatch || hasLiveKeyError || !stripeServerStatus?.stripeConfigured ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                  )}
                  <span>
                    {checkingStripeStatus && !stripeServerStatus
                      ? 'Checking server Stripe connection...'
                      : hasLiveKeyError
                      ? `Server STRIPE_SECRET_KEY Rejected by Stripe (${secMode.toUpperCase()} MODE)`
                      : stripeServerStatus?.stripeConfigured
                      ? `Server STRIPE_SECRET_KEY Connected & Verified (${secMode.toUpperCase()} MODE)`
                      : 'Stripe server key not configured — new signups cannot create a Stripe customer'}
                  </span>
                </div>
                <span className="px-2 py-0.5 rounded bg-zinc-950/80 border border-zinc-800 text-[10px] uppercase">
                  Publishable Key: {pubMode.toUpperCase()}
                </span>
              </div>

              {hasModeMismatch && (
                <p className="text-[11px] leading-relaxed text-red-200">
                  Mode mismatch detected: your Stripe Publishable Key is <strong>{pubMode.toUpperCase()}</strong> ({pubKey.slice(0, 12)}...) while your server secret key is <strong>{secMode.toUpperCase()}</strong>. Both keys must belong to the same Stripe mode (both Live or both Test) or catalog sync and checkout will fail.
                </p>
              )}

              {!stripeServerStatus?.stripeConfigured && (
                <p className="text-[11px] leading-relaxed text-amber-200/90">
                  Stripe server key not configured — new signups cannot create a Stripe customer. Add <code className="text-white font-bold">STRIPE_SECRET_KEY</code> to server environment variables (e.g. Vercel Environment Variables / AI Studio App Secrets), then redeploy or restart to enable Stripe customer creation and catalog sync.
                </p>
              )}

              {(stripeServerStatus?.liveCheckError || stripeServerStatus?.error) && (
                <p className="text-[11px] text-red-300">
                  {stripeServerStatus.liveCheckError || stripeServerStatus.error}
                </p>
              )}
            </div>

            <div>
              <label className="block text-zinc-300 font-bold mb-1">
                Stripe Publishable Key (pk_live_... or pk_test_...)
              </label>
              <input
                type="text"
                value={draftIntegrations.stripePublishableKey}
                onChange={(e) =>
                  setDraftIntegrations({
                    ...draftIntegrations,
                    stripePublishableKey: e.target.value,
                  })
                }
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="block text-zinc-300 font-bold mb-1">
                Academy Reply-To Gmail Address
              </label>
              <input
                type="email"
                value={draftIntegrations.gmailAddress}
                onChange={(e) =>
                  setDraftIntegrations({
                    ...draftIntegrations,
                    gmailAddress: e.target.value,
                  })
                }
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-red-600"
              />
            </div>
          </div>

          <div className="space-y-4 pb-6 border-b border-zinc-800">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarIcon className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-black uppercase tracking-wider text-white">
                  Google Calendar Link &amp; Verification
                </h3>
              </div>

              {!calendarToken ? (
                <button
                  type="button"
                  disabled={connectingCalendar}
                  onClick={handleConnectGoogleCalendar}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white hover:bg-zinc-100 text-zinc-800 text-[11px] font-sans font-semibold border border-zinc-300 shadow-sm transition-colors disabled:opacity-60"
                >
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                    />
                  </svg>
                  <span>{connectingCalendar ? 'Connecting...' : 'Sign in with Google'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={verifyingCalendar}
                  onClick={() =>
                    runCalendarVerification(
                      calendarToken,
                      draftIntegrations.googleCalendarId || DEFAULT_GOOGLE_CALENDAR_ID
                    )
                  }
                  className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-[11px] font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>{verifyingCalendar ? 'Verifying...' : 'Verify Google Calendar Link'}</span>
                </button>
              )}
            </div>

            {calendarError && (
              <div className="p-3 rounded-xl bg-red-600/15 border border-red-500/40 text-red-200 text-[11px]">
                {calendarError}
              </div>
            )}

            {calendarToken && (
              <div className="text-[11px] text-emerald-300">
                Google Calendar session connected{calendarEmail ? ` as ${calendarEmail}` : ''}.
              </div>
            )}

            {availableCalendars.length > 0 && (
              <div>
                <label className="block text-zinc-300 font-bold mb-1">
                  Choose from Connected Google Calendars
                </label>
                <select
                  value={
                    availableCalendars.some(
                      (c) => c.id === (draftIntegrations.googleCalendarId || '').trim()
                    )
                      ? (draftIntegrations.googleCalendarId || '').trim()
                      : ''
                  }
                  onChange={(e) => {
                    const picked = availableCalendars.find((c) => c.id === e.target.value);
                    if (picked) {
                      setDraftIntegrations({
                        ...draftIntegrations,
                        googleCalendarId: picked.id,
                        googleCalendarSummary: picked.summary,
                      });
                    }
                  }}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-white"
                >
                  <option value="">-- Custom Calendar ID --</option>
                  {availableCalendars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.summary} ({c.accessRole}
                      {c.primary ? ' · Primary' : ''})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-zinc-300 font-bold mb-1">
                Target Google Calendar ID
              </label>
              <input
                type="text"
                value={draftIntegrations.googleCalendarId ?? DEFAULT_GOOGLE_CALENDAR_ID}
                onChange={(e) =>
                  setDraftIntegrations({
                    ...draftIntegrations,
                    googleCalendarId: e.target.value,
                  })
                }
                placeholder={DEFAULT_GOOGLE_CALENDAR_ID}
                className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-emerald-300 focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-zinc-400 mt-1 font-sans">
                Found in Google Calendar &rarr; Settings &amp; sharing &rarr; Integrate calendar &rarr; Calendar ID.
              </p>
            </div>

            {calendarVerification && (
              <div
                className={`p-3 rounded-xl border text-[11px] ${
                  calendarVerification.linked && calendarVerification.writable
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                }`}
              >
                {calendarVerification.linked
                  ? `Verified Linked: "${calendarVerification.summary}" (${calendarVerification.accessRole})${
                      calendarVerification.error ? ` — ${calendarVerification.error}` : ''
                    }`
                  : calendarVerification.error}
              </div>
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-black uppercase tracking-wider text-white">
              Global Athlete Portal Module Visibility
            </h3>
            <div className="space-y-2">
              {(
                [
                  { key: 'videoLibrary', label: 'Show Video Library to Athletes' },
                  { key: 'aiCoach', label: 'Show AI BJJ Coach to Athletes' },
                  { key: 'trainingLog', label: 'Show Training Log / Sparring Journal to Athletes' },
                  { key: 'schedule', label: 'Show Schedule & Booking to Athletes' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-950 border border-zinc-800 cursor-pointer"
                >
                  <span className="text-white font-bold">{item.label}</span>
                  <input
                    type="checkbox"
                    checked={draftIntegrations.visibleToAthletes[item.key]}
                    onChange={(e) =>
                      setDraftIntegrations({
                        ...draftIntegrations,
                        visibleToAthletes: {
                          ...draftIntegrations.visibleToAthletes,
                          [item.key]: e.target.checked,
                        },
                      })
                    }
                    className="w-4 h-4 rounded bg-zinc-900 border-zinc-700 text-red-600 focus:ring-red-600"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="pt-2 flex justify-start">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-3 bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white font-black uppercase tracking-wider rounded-xl text-xs transition-colors shadow-lg shadow-red-600/30 inline-flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Saving...' : 'Save Integrations'}</span>
            </button>
          </div>
        </form>
        );
      })()}
    </div>
  );
};
