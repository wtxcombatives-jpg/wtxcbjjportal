import { UserProfile, MembershipTierConfig, MembershipPricingOption } from '../types';

export interface FamilyPricingAssignment {
  userId: string;
  userName: string;
  tierLabel: string;
  spotNumber: number; // 1, 2, 3, 4+
  spotLabel: '1st' | '2nd' | '3rd' | '4th+';
  ageGroup: 'adult' | 'youth';
  amount: number;
  interval: 'week' | 'month' | 'year' | 'one_time';
  intervalCount: number;
  stripePriceId?: string;
  isFree: boolean;
  familyMemberIds: string[];
}

export const GUARDIAN_LADDER_MONTHLY: Record<'adult' | 'youth', number[]> = {
  adult: [180, 120, 50, 0],
  youth: [150, 100, 20, 0],
};

export const RESPONDER_LADDER_MONTHLY: Record<'adult' | 'youth', number[]> = {
  adult: [160, 110, 50, 0],
  youth: [160, 80, 50, 0],
};

export function normalizeFamilyTier(tier?: string): 'guardian' | 'responder' | null {
  const lc = String(tier || '').trim().toLowerCase();
  if (lc === 'guardian') {
    return 'guardian';
  }
  if (
    lc === 'responder / military service member' ||
    lc === 'responder / military'
  ) {
    return 'responder';
  }
  return null;
}

export function isFamilyDiscountTier(tier?: string): boolean {
  return normalizeFamilyTier(tier) !== null;
}

export function parseDateOfBirthParts(
  dobRaw?: string
): { year: number; month: number; day: number } | null {
  const dob = String(dobRaw || '').trim();
  if (!dob) return null;
  const isoMatch = dob.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return {
      year: Number(isoMatch[1]),
      month: Number(isoMatch[2]),
      day: Number(isoMatch[3]),
    };
  }
  const slashMatch = dob.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (slashMatch) {
    return {
      year: Number(slashMatch[3]),
      month: Number(slashMatch[1]),
      day: Number(slashMatch[2]),
    };
  }
  const dt = new Date(dob);
  if (!isNaN(dt.getTime())) {
    return {
      year: dt.getFullYear(),
      month: dt.getMonth() + 1,
      day: dt.getDate(),
    };
  }
  return null;
}

export function getExactAgeYears(dobRaw?: string): number | null {
  const parts = parseDateOfBirthParts(dobRaw);
  if (!parts || !parts.year || !parts.month || !parts.day) return null;
  const now = new Date();
  let age = now.getFullYear() - parts.year;
  const currentMonth = now.getMonth() + 1;
  const currentDay = now.getDate();
  if (currentMonth < parts.month || (currentMonth === parts.month && currentDay < parts.day)) {
    age--;
  }
  return age;
}

export function resolveMemberAgeGroup(user: UserProfile): 'adult' | 'youth' {
  const exactAge = getExactAgeYears(user.dateOfBirth);
  if (exactAge !== null) {
    return exactAge < 18 ? 'youth' : 'adult';
  }
  if (user.familyAgeGroup === 'youth' || user.familyAgeGroup === 'adult') {
    return user.familyAgeGroup;
  }
  const mem = String(user.membershipType || '').toLowerCase();
  if (mem.includes('youth') || mem.includes('child') || mem.includes('kid')) {
    return 'youth';
  }
  return 'adult';
}

export function isYouthAthlete(user: {
  dateOfBirth?: string;
  familyAgeGroup?: string;
  membershipType?: string;
}): boolean {
  const exactAge = getExactAgeYears(user.dateOfBirth);
  if (exactAge !== null) {
    return exactAge <= 15;
  }
  if (user.familyAgeGroup === 'youth') return true;
  const mem = String(user.membershipType || '').toLowerCase();
  return mem.includes('youth') || mem.includes('child') || mem.includes('kid');
}

export function parseJoinTimestampMs(user: UserProfile): number {
  const ca = String(user.createdAt || '').trim();
  const jd = String(user.joinedDate || '').trim();

  if (jd && jd.toLowerCase() !== 'recent') {
    const parsed = new Date(jd).getTime();
    if (!isNaN(parsed) && parsed > 0) return parsed;
  }
  if (ca) {
    const parsedCa = new Date(ca).getTime();
    if (!isNaN(parsedCa) && parsedCa > 0) return parsedCa;
  }
  return Number.MAX_SAFE_INTEGER;
}

export function computeFamilyGroups(users: UserProfile[]): string[][] {
  const activeUsers = users.filter((u) => u.status === 'active' && u.membershipType !== 'None');
  const parentMap = new Map<string, string>();

  activeUsers.forEach((u) => {
    if (!parentMap.has(u.id)) parentMap.set(u.id, u.id);
  });

  const find = (id: string): string => {
    let root = id;
    while (root !== parentMap.get(root)) {
      root = parentMap.get(root) || root;
    }
    let curr = id;
    while (curr !== root) {
      const nxt = parentMap.get(curr)!;
      parentMap.set(curr, root);
      curr = nxt;
    }
    return root;
  };

  const union = (id1: string, id2: string) => {
    const r1 = find(id1);
    const r2 = find(id2);
    if (r1 !== r2) {
      parentMap.set(r2, r1);
    }
  };

  activeUsers.forEach((u) => {
    const gIds = Array.isArray(u.guardianIds) ? u.guardianIds : [];
    const mIds = Array.isArray(u.managedAthleteIds) ? u.managedAthleteIds : [];
    const rels = [...gIds, ...mIds];
    rels.forEach((relId) => {
      if (parentMap.has(relId)) {
        union(u.id, relId);
      }
    });
  });

  const groupMap = new Map<string, string[]>();
  activeUsers.forEach((u) => {
    const root = find(u.id);
    const list = groupMap.get(root) || [];
    list.push(u.id);
    groupMap.set(root, list);
  });

  return Array.from(groupMap.values());
}

export function computeFamilyPricingForUsers(
  allUsers: UserProfile[],
  membershipConfigs: MembershipTierConfig[]
): Map<string, FamilyPricingAssignment> {
  const result = new Map<string, FamilyPricingAssignment>();
  const familyGroups = computeFamilyGroups(allUsers);

  const configMap = new Map<string, MembershipTierConfig>();
  membershipConfigs.forEach((c) => {
    configMap.set(c.type.trim().toLowerCase(), c);
  });

  familyGroups.forEach((memberIds) => {
    const groupUsers = allUsers.filter((u) => memberIds.includes(u.id));

    // Group groupUsers by normalized family tier (each tier ladder counts independently within the family)
    const byTier = new Map<string, UserProfile[]>();
    groupUsers.forEach((u) => {
      const normTier = normalizeFamilyTier(u.membershipType);
      if (!normTier) return; // Non-family tiers use standard pricing
      const list = byTier.get(normTier) || [];
      list.push(u);
      byTier.set(normTier, list);
    });

    byTier.forEach((tierUsers, normTier) => {
      // Sort oldest join date first. Tie-break: Adult before Youth, then ID.
      const sorted = [...tierUsers].sort((a, b) => {
        const timeA = parseJoinTimestampMs(a);
        const timeB = parseJoinTimestampMs(b);
        if (timeA !== timeB) return timeA - timeB;

        const ageA = resolveMemberAgeGroup(a);
        const ageB = resolveMemberAgeGroup(b);
        if (ageA !== ageB) {
          return ageA === 'adult' ? -1 : 1;
        }
        return a.id.localeCompare(b.id);
      });

      const ladder = normTier === 'guardian' ? GUARDIAN_LADDER_MONTHLY : RESPONDER_LADDER_MONTHLY;
      const canonicalTierName =
        normTier === 'guardian' ? 'Guardian' : 'Responder / Military Service Member';
      const tierConfig = configMap.get(canonicalTierName.toLowerCase());

      sorted.forEach((u, idx) => {
        const spotIndex = Math.min(idx, 3); // 0, 1, 2, 3 (for 4th+)
        const spotNumber = spotIndex + 1;
        const spotLabel = (
          spotIndex === 0 ? '1st' : spotIndex === 1 ? '2nd' : spotIndex === 2 ? '3rd' : '4th+'
        ) as '1st' | '2nd' | '3rd' | '4th+';
        const ageGroup = resolveMemberAgeGroup(u);
        const amount = ladder[ageGroup][spotIndex];
        const isFree = amount === 0;

        // Find corresponding Stripe Price ID from tierConfig pricingOptions if available
        let stripePriceId = tierConfig?.stripePriceId;
        if (tierConfig?.pricingOptions && tierConfig.pricingOptions.length > 0) {
          const spotTag = spotLabel.replace('+', '');
          const exactSpotAndAge = tierConfig.pricingOptions.find((opt) => {
            const optLabel = opt.label.toLowerCase();
            if (spotNumber >= 4) {
              return opt.amount === 0 || optLabel.includes('4th');
            }
            const matchesSpot = optLabel.includes(spotTag);
            const matchesAge =
              opt.ageGroup === ageGroup || optLabel.includes(ageGroup);
            return matchesSpot && matchesAge;
          });
          const bySpotOnly = tierConfig.pricingOptions.find((opt) => {
            const optLabel = opt.label.toLowerCase();
            return spotNumber >= 4 ? opt.amount === 0 : optLabel.includes(spotTag);
          });
          const byExactAmount = tierConfig.pricingOptions.find(
            (opt) =>
              Math.round(Number(opt.amount) * 100) === Math.round(amount * 100) &&
              opt.interval === 'month'
          );
          const chosen = exactSpotAndAge || byExactAmount || bySpotOnly;
          if (chosen?.stripePriceId) {
            stripePriceId = chosen.stripePriceId;
          }
        }

        result.set(u.id, {
          userId: u.id,
          userName: u.name,
          tierLabel: canonicalTierName,
          spotNumber,
          spotLabel,
          ageGroup,
          amount,
          interval: 'month',
          intervalCount: 1,
          stripePriceId,
          isFree,
          familyMemberIds: sorted.map((x) => x.id),
        });
      });
    });
  });

  return result;
}

export function previewIncomingFamilyMemberPricing(
  targetUser: UserProfile,
  candidateTier: string,
  allUsers: UserProfile[],
  membershipConfigs: MembershipTierConfig[]
): {
  spotLabel: string;
  amount: number;
  tierLabel: string;
  ageGroup: 'adult' | 'youth';
  stripePriceId?: string;
} | null {
  const normTier = normalizeFamilyTier(candidateTier);
  if (!normTier) return null;

  const dedupedUsers = [
    ...allUsers.filter((u) => u.id !== targetUser.id),
    { ...targetUser, status: 'active' as const },
  ];
  const familyGroups = computeFamilyGroups(dedupedUsers);
  const group =
    familyGroups.find(
      (ids) =>
        ids.includes(targetUser.id) ||
        ids.some(
          (id) =>
            (targetUser.guardianIds || []).includes(id) ||
            (targetUser.managedAthleteIds || []).includes(id)
        )
    ) || [targetUser.id];

  const existingTierUsers = allUsers.filter(
    (u) =>
      group.includes(u.id) &&
      u.id !== targetUser.id &&
      u.status === 'active' &&
      normalizeFamilyTier(u.membershipType) === normTier
  );

  const ageGroup = resolveMemberAgeGroup(targetUser);
  const spotIndex = Math.min(existingTierUsers.length, 3);
  const spotNumber = spotIndex + 1;
  const spotLabel = spotIndex === 0 ? '1st' : spotIndex === 1 ? '2nd' : spotIndex === 2 ? '3rd' : '4th+';
  const ladder = normTier === 'guardian' ? GUARDIAN_LADDER_MONTHLY : RESPONDER_LADDER_MONTHLY;
  const amount = ladder[ageGroup][spotIndex];
  const tierLabel = normTier === 'guardian' ? 'Guardian' : 'Responder / Military Service Member';

  const tierCfg = membershipConfigs.find(
    (c) => c.type.trim().toLowerCase() === tierLabel.toLowerCase()
  );
  let stripePriceId = tierCfg?.stripePriceId;
  if (tierCfg?.pricingOptions && tierCfg.pricingOptions.length > 0) {
    const spotTag = spotLabel.replace('+', '');
    const matched =
      tierCfg.pricingOptions.find((opt) => {
        const optLabel = opt.label.toLowerCase();
        if (spotNumber >= 4) return opt.amount === 0 || optLabel.includes('4th');
        return (
          optLabel.includes(spotTag) &&
          (opt.ageGroup === ageGroup || optLabel.includes(ageGroup))
        );
      }) ||
      tierCfg.pricingOptions.find(
        (opt) => Math.round(Number(opt.amount) * 100) === Math.round(amount * 100)
      );
    if (matched?.stripePriceId) stripePriceId = matched.stripePriceId;
  }

  return { spotLabel, amount, tierLabel, ageGroup, stripePriceId };
}

export function canonicalizeFamilyTierName(
  tier?: string
): 'Guardian' | 'Responder / Military Service Member' {
  return normalizeFamilyTier(tier) === 'responder'
    ? 'Responder / Military Service Member'
    : 'Guardian';
}

export interface LinkedFamilyCandidate {
  userId: string;
  user: UserProfile;
  name: string;
  ageGroup: 'adult' | 'youth';
  joinTimestampMs: number;
  joinedDateLabel: string;
  isAccountHolder: boolean;
  hasLogin: boolean;
  needsFirestoreDoc?: boolean;
}

export function resolveLinkedFamilyCandidates(
  accountHolder: UserProfile,
  allUsers: UserProfile[] = [],
  managedAthletes: UserProfile[] = []
): LinkedFamilyCandidate[] {
  const byId = new Map<string, UserProfile>();
  const holderIds = new Set(
    [accountHolder.id, accountHolder.authUid].filter((v): v is string => Boolean(v && v.trim()))
  );

  const pushUser = (u: UserProfile) => {
    if (!u || !u.id) return;
    if ((u.email || '').trim().toLowerCase() === 'wtxcombatives@gmail.com') return;
    if (!byId.has(u.id)) {
      byId.set(u.id, u);
    }
  };

  pushUser(accountHolder);
  managedAthletes.forEach(pushUser);

  const managedSet = new Set(accountHolder.managedAthleteIds || []);
  allUsers.forEach((u) => {
    if (u.id === accountHolder.id || (u.authUid && holderIds.has(u.authUid))) {
      pushUser(u);
      return;
    }
    const gIds = Array.isArray(u.guardianIds) ? u.guardianIds : [];
    const mIds = Array.isArray(u.managedAthleteIds) ? u.managedAthleteIds : [];
    const isLinked =
      managedSet.has(u.id) ||
      gIds.some((gid) => holderIds.has(gid)) ||
      (accountHolder.guardianIds || []).some((gid) => gid === u.id) ||
      mIds.some((mid) => holderIds.has(mid));
    if (isLinked) {
      pushUser(u);
    }
  });

  // Also include local dependent entries that don't yet match a real users doc by name
  const knownNamesLower = new Set(
    Array.from(byId.values()).map((u) => u.name.trim().toLowerCase())
  );
  const depCandidates: LinkedFamilyCandidate[] = [];
  if (Array.isArray(accountHolder.dependents)) {
    accountHolder.dependents.forEach((dep) => {
      const depName = String(dep.name || `${dep.firstName || ''} ${dep.lastName || ''}`).trim();
      if (!dep.id || !depName) return;
      if (byId.has(dep.id) || knownNamesLower.has(depName.toLowerCase())) return;
      const synthetic: UserProfile = {
        id: dep.id,
        firstName: dep.firstName,
        lastName: dep.lastName,
        name: depName,
        email: '',
        phone: dep.phone || '',
        role: 'member',
        membershipType: (dep.membershipType || 'None') as UserProfile['membershipType'],
        belt: (dep.belt as UserProfile['belt']) || 'White',
        stripes: 0,
        academy: accountHolder.academy || 'WTX Combatives HQ',
        attendanceCount: 0,
        joinedDate: accountHolder.joinedDate || new Date().toISOString().slice(0, 10),
        avatarUrl: dep.photoURL || accountHolder.avatarUrl,
        dateOfBirth: dep.dateOfBirth || '',
        guardianIds: [accountHolder.id],
        status: 'active',
        permissions: accountHolder.permissions,
      };
      depCandidates.push({
        userId: dep.id,
        user: synthetic,
        name: depName,
        ageGroup: dep.dateOfBirth ? resolveMemberAgeGroup(synthetic) : 'youth',
        joinTimestampMs: parseJoinTimestampMs(synthetic),
        joinedDateLabel: synthetic.joinedDate,
        isAccountHolder: false,
        hasLogin: false,
        needsFirestoreDoc: true,
      });
    });
  }

  const realCandidates: LinkedFamilyCandidate[] = Array.from(byId.values()).map((u) => {
    const isAccountHolder =
      u.id === accountHolder.id || Boolean(u.authUid && u.authUid === accountHolder.authUid);
    const hasLogin =
      Boolean(u.authUid && u.authUid.trim()) ||
      Boolean(
        u.email &&
          !u.email.endsWith('@guardian-managed.local') &&
          !u.email.endsWith('@stripe-import.local')
      );
    return {
      userId: u.id,
      user: u,
      name: u.name,
      ageGroup: resolveMemberAgeGroup(u),
      joinTimestampMs: parseJoinTimestampMs(u),
      joinedDateLabel: u.joinedDate || 'Recent',
      isAccountHolder,
      hasLogin,
      needsFirestoreDoc: false,
    };
  });

  return [...realCandidates, ...depCandidates].sort((a, b) => {
    if (a.isAccountHolder !== b.isAccountHolder) return a.isAccountHolder ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export interface FamilyCheckoutSelectionResult {
  canonicalTier: 'Guardian' | 'Responder / Military Service Member';
  sortedAssignments: Array<
    FamilyPricingAssignment & {
      joinedDateLabel: string;
      needsFirestoreDoc?: boolean;
      firstName?: string;
      lastName?: string;
      dateOfBirth?: string;
    }
  >;
  totalMonthlyAmount: number;
}

export function computeFamilyCheckoutSelection(
  selectedMembers: UserProfile[],
  tier: string,
  membershipConfigs: MembershipTierConfig[],
  needsDocIds: Set<string> = new Set()
): FamilyCheckoutSelectionResult {
  const canonicalTier = canonicalizeFamilyTierName(tier);
  const normTier = canonicalTier === 'Guardian' ? 'guardian' : 'responder';
  const ladder = normTier === 'guardian' ? GUARDIAN_LADDER_MONTHLY : RESPONDER_LADDER_MONTHLY;

  const deduped = Array.from(
    new Map(selectedMembers.filter((m) => m && m.id).map((m) => [m.id, m])).values()
  );

  const sorted = [...deduped].sort((a, b) => {
    const timeA = parseJoinTimestampMs(a);
    const timeB = parseJoinTimestampMs(b);
    if (timeA !== timeB) return timeA - timeB;
    const ageA = resolveMemberAgeGroup(a);
    const ageB = resolveMemberAgeGroup(b);
    if (ageA !== ageB) return ageA === 'adult' ? -1 : 1;
    return a.id.localeCompare(b.id);
  });

  const tierCfg = membershipConfigs.find(
    (c) => c.type.trim().toLowerCase() === canonicalTier.toLowerCase()
  );
  const allMemberIds = sorted.map((m) => m.id);

  const sortedAssignments = sorted.map((u, idx) => {
    const spotIndex = Math.min(idx, 3);
    const spotNumber = spotIndex + 1;
    const spotLabel = (
      spotIndex === 0 ? '1st' : spotIndex === 1 ? '2nd' : spotIndex === 2 ? '3rd' : '4th+'
    ) as '1st' | '2nd' | '3rd' | '4th+';
    const ageGroup = resolveMemberAgeGroup(u);
    const amount = ladder[ageGroup][spotIndex];
    const isFree = amount === 0;

    let stripePriceId: string | undefined;
    if (tierCfg?.pricingOptions && tierCfg.pricingOptions.length > 0) {
      const spotTag = spotLabel.replace('+', '');
      const exactSpotAndAge = tierCfg.pricingOptions.find((opt) => {
        const optLabel = opt.label.toLowerCase();
        if (spotNumber >= 4) {
          return Number(opt.amount) === 0 || optLabel.includes('4th');
        }
        const matchesSpot = optLabel.includes(spotTag);
        const matchesAge = opt.ageGroup === ageGroup || optLabel.includes(ageGroup);
        return (
          matchesSpot &&
          matchesAge &&
          Math.round(Number(opt.amount) * 100) === Math.round(amount * 100) &&
          opt.interval === 'month'
        );
      });
      const byExactAmount = tierCfg.pricingOptions.find(
        (opt) =>
          Math.round(Number(opt.amount) * 100) === Math.round(amount * 100) &&
          opt.interval === 'month'
      );
      const chosen = exactSpotAndAge || byExactAmount;
      if (chosen?.stripePriceId && /^price_[a-zA-Z0-9]+$/.test(chosen.stripePriceId)) {
        stripePriceId = chosen.stripePriceId;
      }
    }

    return {
      userId: u.id,
      userName: u.name,
      tierLabel: canonicalTier,
      spotNumber,
      spotLabel,
      ageGroup,
      amount,
      interval: 'month' as const,
      intervalCount: 1,
      ...(stripePriceId ? { stripePriceId } : {}),
      isFree,
      familyMemberIds: allMemberIds,
      joinedDateLabel: u.joinedDate || 'Recent',
      needsFirestoreDoc: needsDocIds.has(u.id),
      firstName: u.firstName,
      lastName: u.lastName,
      dateOfBirth: u.dateOfBirth,
    };
  });

  const totalMonthlyAmount = Number(
    sortedAssignments.reduce((sum, item) => sum + item.amount, 0).toFixed(2)
  );

  return {
    canonicalTier,
    sortedAssignments,
    totalMonthlyAmount,
  };
}

export function computeCustomSaleExpiryDate(startDateIso: string, months: number, days = 0): string {
  const dt = startDateIso ? new Date(startDateIso) : new Date();
  if (isNaN(dt.getTime())) dt.setTime(Date.now());
  dt.setMonth(dt.getMonth() + months);
  if (days > 0) {
    dt.setDate(dt.getDate() + days);
  }
  return dt.toISOString().slice(0, 10);
}
