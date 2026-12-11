import { MembershipStoreCategory, MembershipTierConfig } from '../types';

export const VALID_MEMBERSHIP_STORE_CATEGORIES: MembershipStoreCategory[] = [
  'guardian',
  'enforcer',
  'punch',
  'college',
  'responder',
  'other',
];

export const MEMBERSHIP_ADMIN_TABS: Array<{
  id: 'all' | MembershipStoreCategory;
  label: string;
}> = [
  { id: 'all', label: 'All Memberships' },
  { id: 'guardian', label: 'Guardian' },
  { id: 'enforcer', label: 'Enforcer' },
  { id: 'punch', label: 'Punch Card' },
  { id: 'college', label: 'College Students' },
  { id: 'responder', label: 'Responder / Military' },
  { id: 'other', label: 'Day Pass & Other' },
];

export const MEMBERSHIP_CATEGORY_LABELS: Record<MembershipStoreCategory, string> = {
  guardian: 'Guardian',
  enforcer: 'Enforcer',
  punch: 'Punch Card',
  college: 'College Students',
  responder: 'Responder / Military',
  other: 'Day Pass & Other',
};

export function sanitizeMembershipCategories(
  raw: unknown
): MembershipStoreCategory[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<MembershipStoreCategory>();
  const out: MembershipStoreCategory[] = [];
  for (const item of raw) {
    const norm = String(item || '').trim().toLowerCase() as MembershipStoreCategory;
    if (
      VALID_MEMBERSHIP_STORE_CATEGORIES.includes(norm) &&
      !seen.has(norm)
    ) {
      seen.add(norm);
      out.push(norm);
    }
    if (out.length >= 10) break;
  }
  return out;
}

export function getDefaultMembershipCategories(
  typeName: string
): MembershipStoreCategory[] {
  const lc = String(typeName || '').trim().toLowerCase();
  if (!lc) return ['other'];
  if (lc.includes('day pass')) return ['other'];
  if (lc.includes('punch')) return ['punch'];
  if (lc.includes('college')) return ['guardian', 'college'];
  if (lc.includes('responder') || lc.includes('military')) return ['guardian', 'responder'];
  if (
    lc.includes('guardian') ||
    lc.includes('1 yr') ||
    lc.includes('1-yr') ||
    lc.includes('commitment')
  ) {
    return ['guardian'];
  }
  if (
    lc.includes('enforcer') ||
    lc.includes('month-to-month') ||
    lc.includes('unlimited')
  ) {
    return ['enforcer'];
  }
  return ['other'];
}

export function getEffectiveMembershipCategories(
  cfg: Pick<MembershipTierConfig, 'type' | 'storeCategories'>
): MembershipStoreCategory[] {
  if (Array.isArray(cfg.storeCategories)) {
    return sanitizeMembershipCategories(cfg.storeCategories) ?? [];
  }
  return getDefaultMembershipCategories(cfg.type);
}
