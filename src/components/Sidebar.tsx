import React from 'react';
import { MembershipTierConfig, PortalConfig, UserProfile } from '../types';
import {
  DEFAULT_PORTAL_CONFIG,
  sanitizeSafeImageUrl,
  sanitizeSafeLinkUrl,
} from '../services/firestoreSheets';
import { isUserMenuAllowed } from '../utils/menuPermissions';
import {
  Home,
  Calendar,
  PlayCircle,
  Megaphone,
  BookOpen,
  FileText,
  HeartHandshake,
  MessageSquare,
  ShoppingBag,
  User,
  Users,
  CalendarCheck,
  Archive,
  Film,
  Swords,
  Newspaper,
  FileSignature,
  ShieldCheck,
  Settings,
  Flame,
  X,
  Database,
  ExternalLink,
  Lock,
  CreditCard,
  Tablet,
} from 'lucide-react';

interface SidebarProps {
  currentUser: UserProfile;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  unsignedWaiversCount: number;
  pendingApprovalCount: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  portalConfig?: PortalConfig;
  membershipConfigs?: MembershipTierConfig[];
  waiverGateLocked?: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentUser,
  activeTab,
  setActiveTab,
  unsignedWaiversCount,
  pendingApprovalCount,
  mobileOpen,
  onCloseMobile,
  portalConfig = DEFAULT_PORTAL_CONFIG,
  membershipConfigs = [],
  waiverGateLocked = false,
}) => {
  const isPrivileged = currentUser.role === 'admin';

  const handleSelect = (tab: string) => {
    if (waiverGateLocked && tab !== 'waivers') return;
    setActiveTab(tab);
    onCloseMobile();
  };

  const memberMetaMap: Record<
    string,
    { icon: React.ComponentType<any>; allowed: boolean; badge?: number }
  > = {
    dashboard: {
      icon: Home,
      allowed: currentUser.role === 'admin',
    },
    schedule: {
      icon: Calendar,
      allowed: isPrivileged || isUserMenuAllowed(currentUser, 'schedule', membershipConfigs),
    },
    techniques: {
      icon: PlayCircle,
      allowed: isPrivileged || isUserMenuAllowed(currentUser, 'techniques', membershipConfigs),
    },
    news: {
      icon: Megaphone,
      allowed: isPrivileged || isUserMenuAllowed(currentUser, 'news', membershipConfigs),
    },
    belts: {
      icon: BookOpen,
      allowed: isPrivileged || isUserMenuAllowed(currentUser, 'belts', membershipConfigs),
    },
    waivers: {
      icon: FileText,
      allowed: isPrivileged || isUserMenuAllowed(currentUser, 'waivers', membershipConfigs),
      badge: unsignedWaiversCount > 0 ? unsignedWaiversCount : undefined,
    },
    family: {
      icon: HeartHandshake,
      allowed: isPrivileged || isUserMenuAllowed(currentUser, 'family', membershipConfigs),
    },
    messages: {
      icon: MessageSquare,
      allowed: isPrivileged || isUserMenuAllowed(currentUser, 'messages', membershipConfigs),
    },
    'membership-store': {
      icon: CreditCard,
      allowed: false,
    },
    gear: {
      icon: ShoppingBag,
      allowed:
        isPrivileged ||
        isUserMenuAllowed(currentUser, 'gear', membershipConfigs) ||
        isUserMenuAllowed(currentUser, 'membership-store', membershipConfigs),
    },
    profile: {
      icon: User,
      allowed: isPrivileged || isUserMenuAllowed(currentUser, 'profile', membershipConfigs),
      badge: unsignedWaiversCount > 0 ? unsignedWaiversCount : undefined,
    },
  };

  const adminMetaMap: Record<
    string,
    { icon: React.ComponentType<any>; badge?: number }
  > = {
    'admin-athletes': {
      icon: Users,
      badge: pendingApprovalCount > 0 ? pendingApprovalCount : undefined,
    },
    'admin-datasheets': { icon: Database },
    'admin-classes': { icon: CalendarCheck },
    'admin-messages': { icon: Archive },
    'admin-videos': { icon: Film },
    'admin-curriculum': { icon: Swords },
    'admin-news': { icon: Newspaper },
    'admin-waivers': { icon: FileSignature },
    'admin-memberships': { icon: ShieldCheck },
    'admin-gear': { icon: ShoppingBag },
    'admin-kiosk': { icon: Tablet },
    'admin-settings': { icon: Settings },
  };

  const safeMenuLogo = sanitizeSafeImageUrl(portalConfig.menuLogoUrl);
  const configuredMainMenu = portalConfig.menuConfig.mainMenu;
  const configuredStaffMenu = portalConfig.menuConfig.staffMenu;

  const sidebarContent = (
    <div className="wtx-sidebar flex flex-col h-full bg-zinc-900 border-r border-zinc-800 w-64 select-none">
      {/* Brand Header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-zinc-800 shrink-0">
        <div
          onClick={() =>
            handleSelect(
              waiverGateLocked ? 'waivers' : currentUser.role === 'admin' ? 'dashboard' : 'profile'
            )
          }
          className={`flex items-center gap-3 min-w-0 ${
            waiverGateLocked ? 'cursor-default' : 'cursor-pointer'
          }`}
        >
          <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/40 flex items-center justify-center text-red-500 shadow-lg shadow-red-600/10 overflow-hidden shrink-0">
            {safeMenuLogo ? (
              <img
                src={safeMenuLogo}
                alt="Academy logo"
                className="w-full h-full object-contain p-0.5"
              />
            ) : (
              <Flame className="w-5 h-5" />
            )}
          </div>
          <div className="truncate">
            <div className="text-sm font-black tracking-wider text-white uppercase leading-none truncate">
              WTX COMBATIVES
            </div>
            <div className="text-[10px] font-mono text-zinc-400 tracking-widest mt-0.5">
              MEMBER PORTAL
            </div>
          </div>
        </div>
        <button
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation Scroll Area */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {waiverGateLocked && (
          <div className="mx-1 mb-3 p-3 rounded-xl bg-red-600/15 border border-red-600/40 text-[11px] text-red-200 leading-snug flex items-start gap-2">
            <Lock className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
            <span>Sign your required waiver to unlock the rest of the portal.</span>
          </div>
        )}

        {configuredMainMenu.map((item) => {
          if (!item.visible) return null;

          if (item.isCustom) {
            const safeUrl = sanitizeSafeLinkUrl(item.url || '');
            if (!safeUrl) return null;
            if (waiverGateLocked) {
              return (
                <div
                  key={item.id}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold tracking-wide text-zinc-600 opacity-50 cursor-not-allowed"
                >
                  <span className="flex items-center gap-3 truncate">
                    <ExternalLink className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                </div>
              );
            }
            return (
              <a
                key={item.id}
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onCloseMobile}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold tracking-wide text-zinc-300 hover:text-white hover:bg-zinc-800/80 transition-all"
              >
                <span className="flex items-center gap-3 truncate">
                  <ExternalLink className="w-4 h-4 shrink-0 text-red-400" />
                  <span className="truncate">{item.label}</span>
                </span>
              </a>
            );
          }

          const meta = memberMetaMap[item.id];
          if (!meta || !meta.allowed) return null;
          const Icon = meta.icon;
          const isActive =
            item.id === 'gear'
              ? activeTab === 'gear' || activeTab === 'membership-store'
              : activeTab === item.id;
          const isItemLocked = waiverGateLocked && item.id !== 'waivers';

          return (
            <button
              key={item.id}
              type="button"
              disabled={isItemLocked}
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold tracking-wide transition-all ${
                isItemLocked
                  ? 'text-zinc-600 opacity-45 cursor-not-allowed'
                  : isActive
                  ? 'bg-red-600 text-white shadow-lg shadow-red-600/25'
                  : 'text-zinc-300 hover:text-white hover:bg-zinc-800/80'
              }`}
            >
              <span className="flex items-center gap-3 truncate">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {isItemLocked ? (
                <Lock className="w-3.5 h-3.5 shrink-0 text-zinc-600" />
              ) : (
                meta.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      isActive ? 'bg-white text-red-600' : 'bg-red-600 text-white'
                    }`}
                  >
                    {meta.badge}
                  </span>
                )
              )}
            </button>
          );
        })}

        {isPrivileged && (
          <div className="pt-5 mt-4 border-t border-zinc-800/90 space-y-1">
            <div className="px-3.5 pb-2 text-[11px] font-black uppercase tracking-widest text-red-500 font-mono">
              ADMIN
            </div>
            {configuredStaffMenu.map((item) => {
              if (!item.visible && item.id !== 'admin-settings') return null;
              const meta = adminMetaMap[item.id];
              if (!meta) return null;
              const Icon = meta.icon;
              const isActive =
                item.id === 'admin-kiosk' ? activeTab === 'kiosk' : activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={waiverGateLocked}
                  onClick={() => handleSelect(item.id)}
                  className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-bold tracking-wide transition-all ${
                    waiverGateLocked
                      ? 'text-zinc-600 opacity-45 cursor-not-allowed'
                      : isActive
                      ? 'bg-red-600 text-white border border-red-600/50 shadow-sm'
                      : 'text-zinc-300 hover:text-white hover:bg-zinc-800/70'
                  }`}
                >
                  <span className="flex items-center gap-3 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        isActive ? 'text-red-400' : 'text-zinc-400'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {waiverGateLocked ? (
                    <Lock className="w-3.5 h-3.5 shrink-0 text-zinc-600" />
                  ) : (
                    meta.badge !== undefined && (
                      <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-400 border border-amber-500/30 shrink-0">
                        {meta.badge}
                      </span>
                    )
                  )}
                </button>
              );
            })}
          </div>
        )}
      </nav>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Left Sidebar */}
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
