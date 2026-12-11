import {
  MemberPermissions,
  MembershipTierConfig,
  PortalMenuId,
  UserProfile,
} from '../types';

export const PORTAL_MENU_OPTIONS: Array<{
  id: PortalMenuId;
  label: string;
  permissionKey?: keyof MemberPermissions;
  note?: string;
}> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'schedule', label: 'Schedule', permissionKey: 'scheduleBooking' },
  { id: 'techniques', label: 'Videos', permissionKey: 'videoLibrary' },
  { id: 'news', label: 'News' },
  { id: 'belts', label: 'Curriculum' },
  { id: 'waivers', label: 'Waivers', permissionKey: 'digitalWaivers' },
  { id: 'family', label: 'Family' },
  { id: 'messages', label: 'Messages', permissionKey: 'trainingJournal' },
  { id: 'gear', label: 'Online Store' },
  { id: 'profile', label: 'Profile' },
];

export const VALID_PORTAL_MENU_IDS = PORTAL_MENU_OPTIONS.map((m) => m.id);
const VALID_PORTAL_MENU_SET = new Set<string>([...VALID_PORTAL_MENU_IDS, 'membership-store']);

export function sanitizeAllowedMenus(raw: unknown): PortalMenuId[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<PortalMenuId>();
  const out: PortalMenuId[] = [];
  for (const item of raw) {
    const norm = String(item || '').trim().toLowerCase() as PortalMenuId;
    if (VALID_PORTAL_MENU_SET.has(norm) && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
    if (out.length >= 25) break;
  }
  return out;
}

export function isNoBeltRankUser(
  user?: Pick<UserProfile, 'role' | 'membershipType'> | null
): boolean {
  if (!user) return false;
  const mem = String(user.membershipType || '').trim().toLowerCase();
  if (mem === 'none') return true;
  if (user.role === 'guardian' && !mem) return true;
  return false;
}

export function getDefaultAllowedMenusForTier(
  typeName: string,
  perms?: Partial<MemberPermissions>
): PortalMenuId[] {
  const lower = String(typeName || '').trim().toLowerCase();
  if (lower === 'none') {
    return ['profile', 'schedule', 'news', 'family', 'waivers'];
  }
  const isLimited =
    lower.includes('punch') || lower.includes('day pass') || lower === 'trial member';

  const result: PortalMenuId[] = ['dashboard'];

  if (perms?.scheduleBooking ?? true) {
    result.push('schedule');
  }
  if (perms?.videoLibrary ?? !isLimited) {
    result.push('techniques');
  }
  result.push('news');
  result.push('belts');
  if (perms?.digitalWaivers ?? true) {
    result.push('waivers');
  }
  result.push('family');
  if ((perms?.trainingJournal || perms?.aiCoach) ?? !isLimited) {
    result.push('messages');
  }
  result.push('gear', 'profile', 'membership-store');

  return result;
}

export function getEffectiveAllowedMenus(
  cfg: Pick<MembershipTierConfig, 'type' | 'defaultPermissions' | 'allowedMenus'>
): PortalMenuId[] {
  if (Array.isArray(cfg.allowedMenus)) {
    return sanitizeAllowedMenus(cfg.allowedMenus) ?? [];
  }
  return getDefaultAllowedMenusForTier(cfg.type, cfg.defaultPermissions);
}

export function syncPermissionsFromAllowedMenus(
  basePerms: MemberPermissions,
  allowedMenus: PortalMenuId[]
): MemberPermissions {
  const set = new Set<PortalMenuId>(allowedMenus);
  const canMessage = set.has('messages');
  return {
    ...basePerms,
    videoLibrary: set.has('techniques'),
    scheduleBooking: set.has('schedule'),
    digitalWaivers: set.has('waivers'),
    trainingJournal: canMessage,
    aiCoach: canMessage,
  };
}

export function getUserEffectiveAllowedMenus(
  user: UserProfile,
  membershipConfigs: MembershipTierConfig[] = []
): PortalMenuId[] {
  if (user.role === 'admin') {
    return [...VALID_PORTAL_MENU_IDS];
  }
  if (user.role === 'coach') {
    return ['schedule', 'techniques', 'news', 'belts', 'waivers', 'family', 'messages', 'gear', 'profile'];
  }

  const tierLower = String(user.membershipType || '').trim().toLowerCase();

  // Suspended members lose access to training sections while retaining profile/Online Store visibility
  if (user.status === 'suspended') {
    if (tierLower === 'none' || user.role === 'guardian') {
      return ['profile', 'family'];
    }
    return ['profile', 'gear', 'membership-store'];
  }

  if (tierLower === 'none' || (user.role === 'guardian' && (!tierLower || tierLower === 'none'))) {
    return ['profile', 'schedule', 'news', 'family', 'waivers'];
  }

  if (Array.isArray(user.allowedMenus)) {
    return (sanitizeAllowedMenus(user.allowedMenus) ?? []).filter((id) => id !== 'dashboard');
  }

  const tierCfg = membershipConfigs.find(
    (c) => c.type.trim().toLowerCase() === tierLower
  );
  if (tierCfg && Array.isArray(tierCfg.allowedMenus)) {
    return (sanitizeAllowedMenus(tierCfg.allowedMenus) ?? []).filter((id) => id !== 'dashboard');
  }

  return getDefaultAllowedMenusForTier(user.membershipType, user.permissions).filter(
    (id) => id !== 'dashboard'
  );
}

export function isUserMenuAllowed(
  user: UserProfile,
  menuId: string,
  membershipConfigs: MembershipTierConfig[] = []
): boolean {
  if (menuId === 'dashboard') {
    return user.role === 'admin';
  }
  if (user.role === 'admin' || user.role === 'coach') return true;
  if (!VALID_PORTAL_MENU_SET.has(menuId)) return true;
  const effective = getUserEffectiveAllowedMenus(user, membershipConfigs);
  if (menuId === 'gear' || menuId === 'membership-store') {
    return effective.includes('gear') || effective.includes('membership-store');
  }
  return effective.includes(menuId as PortalMenuId);
}
