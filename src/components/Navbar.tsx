import React from 'react';
import { PortalConfig, UserProfile } from '../types';
import { LogOut, Menu, Shield } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import { isNoBeltRankUser } from '../utils/menuPermissions';

interface NavbarProps {
  currentUser: UserProfile;
  activeTab: string;
  setActiveTab: (tab: string) => void;
  onLogout: () => void;
  onOpenMobileMenu: () => void;
  waiverGateLocked?: boolean;
  portalConfig?: PortalConfig;
}

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  schedule: 'Schedule',
  techniques: 'Videos & Technique Library',
  news: 'Academy News',
  belts: 'Curriculum',
  waivers: 'Digital Waivers',
  family: 'Family Accounts',
  messages: 'Messages & AI Coach',
  gear: 'Online Store',
  'membership-store': 'Online Store',
  profile: 'Athlete Profile',
  'admin-athletes': 'Admin · Athletes Roster',
  'admin-classes': 'Admin · Classes & Attendance',
  'admin-messages': 'Admin · Message Archive',
  'admin-videos': 'Admin · Video Library',
  'admin-curriculum': 'Admin · Curriculum',
  'admin-news': 'Admin · News',
  'admin-waivers': 'Admin · Waivers',
  'admin-memberships': 'Admin · Memberships & Pricing',
  'admin-gear': 'Admin · Gear Shop',
  'admin-datasheets': 'Admin · Backend Data Sheets',
  'admin-settings': 'Admin · System Settings',
};

export const Navbar: React.FC<NavbarProps> = ({
  currentUser,
  activeTab,
  setActiveTab,
  onLogout,
  onOpenMobileMenu,
  waiverGateLocked = false,
  portalConfig,
}) => {
  const isPrivileged = currentUser.role === 'coach' || currentUser.role === 'admin';

  return (
    <header className="wtx-topbar bg-zinc-900/95 backdrop-blur-md border-b border-zinc-800 sticky top-0 z-20 h-16 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      {/* Left: Mobile Sidebar Toggle + Current Section Indicator */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="lg:hidden p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors"
          aria-label="Open menu"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="min-w-0"><div className="wtx-brand">{portalConfig?.menuLogoUrl && <img src={portalConfig.menuLogoUrl} alt="WTXC academy patch" />}<div><div className="wtx-wordmark">WTXC <strong>BJJ</strong></div><div className="wtx-motto">TRAIN · FIGHT · SURVIVE</div></div></div><div className="flex items-center gap-2.5 min-w-0">
          <span className="wtx-section-label text-[11px] sm:text-xs text-white truncate">
            {TAB_LABELS[activeTab] || 'Academy Portal'}
          </span>
          {waiverGateLocked && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-600/20 border border-red-600/40 text-red-300 text-[10px] font-mono font-bold uppercase tracking-wider">
              Signature Required
            </span>
          )}
          {currentUser.role === 'admin' && !waiverGateLocked && (
            <button
              type="button"
              onClick={() => setActiveTab('admin-athletes')}
              className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-600/15 border border-red-600/30 text-red-400 text-[10px] font-mono font-bold uppercase tracking-wider hover:bg-red-600/25 transition-colors"
            >
              <Shield className="w-3 h-3" />
              <span>admin</span>
            </button>
          )}
          {currentUser.role === 'coach' && !waiverGateLocked && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-800 border border-zinc-700 text-zinc-300 text-[10px] font-mono font-bold uppercase tracking-wider">
              Coach
            </span>
          )}
          {currentUser.role === 'guardian' && !waiverGateLocked && (
            <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono font-bold uppercase tracking-wider">
              Guardian
            </span>
          )}
        </div>
      </div>

      </div>
      {/* Right: Install App, Profile Info & Direct Logout */}
      <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
        <PWAInstallButton
          menuLogoUrl={portalConfig?.menuLogoUrl}
          shortName={portalConfig?.academyContact?.shortName || 'WTXC'}
        />
        <div className="flex items-center gap-2.5 bg-zinc-800/90 border border-zinc-700/60 rounded-xl px-3 py-1.5 select-none">
          <img
            src={currentUser.avatarUrl}
            alt={currentUser.name}
            className="w-7 h-7 rounded-full object-cover"
          />
          <div className="hidden sm:block text-left">
            <div className="text-xs font-bold text-white truncate max-w-[150px]">
              {currentUser.name}
            </div>
            <div className="text-[10px] text-amber-400 font-mono font-bold">
              {isNoBeltRankUser(currentUser)
                ? currentUser.role === 'guardian'
                  ? 'Guardian Account'
                  : 'No Membership Tier'
                : `${currentUser.belt} Belt${currentUser.status === 'pending_approval' ? ' (Trial - Pending)' : ''}`}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onLogout();
          }}
          title="Sign out"
          className="p-2 rounded-xl bg-zinc-800 hover:bg-red-600/20 text-zinc-400 hover:text-red-400 border border-zinc-700 transition-colors"
        >
          <LogOut className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
