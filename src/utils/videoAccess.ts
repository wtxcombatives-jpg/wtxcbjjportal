import {
  UserProfile,
  VideoAccessGroup,
  VideoBeltSection,
  VideoEntry,
  VideoProgram,
  VideoSkillLevel,
} from '../types';

export const VIDEO_ACCESS_GROUP_OPTIONS: Array<{
  id: VideoAccessGroup;
  label: string;
  helper?: string;
}> = [
  { id: 'ADMIN', label: 'ADMIN' },
  { id: 'Coaches', label: 'Coaches' },
  {
    id: 'Guardian',
    label: 'Guardian',
    helper:
      'Includes College Student, OG College Student, & Responder / Military Service Members',
  },
  { id: 'Enforcer', label: 'Enforcer' },
  { id: 'Punch Card', label: 'Punch Card' },
];

export const VALID_VIDEO_ACCESS_GROUPS = new Set<VideoAccessGroup>([
  'ADMIN',
  'Coaches',
  'Guardian',
  'Enforcer',
  'Punch Card',
]);

export function sanitizeVideoAccessGroups(raw: unknown): VideoAccessGroup[] {
  if (!Array.isArray(raw)) return [];
  const out: VideoAccessGroup[] = [];
  const seen = new Set<VideoAccessGroup>();
  for (const entry of raw) {
    const val = String(entry || '').trim() as VideoAccessGroup;
    if (VALID_VIDEO_ACCESS_GROUPS.has(val) && !seen.has(val)) {
      seen.add(val);
      out.push(val);
    }
    if (out.length >= 10) break;
  }
  return out;
}

export function getUserVideoAccessGroups(user: UserProfile): VideoAccessGroup[] {
  const groups = new Set<VideoAccessGroup>();
  const membershipLower = String(user.membershipType || '').trim().toLowerCase();

  if (user.role === 'admin' || membershipLower.includes('admin')) {
    groups.add('ADMIN');
  }
  if (user.role === 'coach' || membershipLower.includes('coach')) {
    groups.add('Coaches');
  }

  // Guardian status covers Guardian plans + College Student, OG College Student, & Responder / Military Service Members
  if (
    membershipLower.includes('guardian') ||
    membershipLower.includes('college') ||
    membershipLower.includes('responder') ||
    membershipLower.includes('military')
  ) {
    groups.add('Guardian');
  }

  if (membershipLower.includes('enforcer')) {
    groups.add('Enforcer');
  }

  if (membershipLower.includes('punch')) {
    groups.add('Punch Card');
  }

  return Array.from(groups);
}

export function canUserWatchVideo(
  user: UserProfile,
  video: Pick<VideoEntry, 'allowedMemberships'>,
  isAdminManageView = false
): boolean {
  if (isAdminManageView) return true;
  const allowed = video.allowedMemberships;
  if (!Array.isArray(allowed) || allowed.length === 0) {
    return true;
  }
  const userGroups = getUserVideoAccessGroups(user);
  return allowed.some((group) => userGroups.includes(group));
}

export function sanitizeSafeVideoUrl(rawUrl: string): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.slice(0, 1000);
  }
  return '';
}

export function extractYouTubeId(rawUrl: string): string | null {
  const safe = sanitizeSafeVideoUrl(rawUrl);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'youtu.be') {
      const id = url.pathname.replace(/^\//, '').split('/')[0];
      return id || null;
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (v) return v;
      const parts = url.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function extractVimeoId(rawUrl: string): string | null {
  const safe = sanitizeSafeVideoUrl(rawUrl);
  if (!safe) return null;
  try {
    const url = new URL(safe);
    const host = url.hostname.replace(/^www\./, '').toLowerCase();
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const parts = url.pathname.split('/').filter(Boolean);
      const numeric = parts.find((p) => /^\d+$/.test(p));
      return numeric || null;
    }
  } catch {
    return null;
  }
  return null;
}

export function getVideoThumbnailUrl(rawUrl: string): string | null {
  const ytId = extractYouTubeId(rawUrl);
  if (ytId) {
    return `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
  }
  return null;
}

export function getEmbeddableVideoInfo(rawUrl: string): {
  kind: 'youtube' | 'vimeo' | 'direct' | 'external';
  src: string;
} {
  const safe = sanitizeSafeVideoUrl(rawUrl);
  if (!safe) return { kind: 'external', src: '' };

  const ytId = extractYouTubeId(safe);
  if (ytId) {
    return {
      kind: 'youtube',
      src: `https://www.youtube.com/embed/${ytId}?rel=0`,
    };
  }

  const vimeoId = extractVimeoId(safe);
  if (vimeoId) {
    return {
      kind: 'vimeo',
      src: `https://player.vimeo.com/video/${vimeoId}`,
    };
  }

  if (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(safe)) {
    return { kind: 'direct', src: safe };
  }

  return { kind: 'external', src: safe };
}

export function getProgramDefaultClassification(
  program?: Pick<VideoProgram, 'id' | 'name'> | null
): {
  level: VideoSkillLevel;
  beltSection: VideoBeltSection;
  badgeText: string;
  tone: 'white' | 'blue';
} | null {
  if (!program) return null;
  const idLower = String(program.id || '').toLowerCase();
  const nameLower = String(program.name || '').toLowerCase();

  if (idLower === 'prog-fundamental-combatives' || nameLower.includes('fundamental')) {
    return {
      level: 'Beginner',
      beltSection: 'White belt',
      badgeText: 'White Belt · Beginner',
      tone: 'white',
    };
  }

  if (idLower.startsWith('prog-master-class') || nameLower.includes('master class')) {
    return {
      level: 'Advanced',
      beltSection: 'Blue belt',
      badgeText: 'Blue Belt · Advanced',
      tone: 'blue',
    };
  }

  return null;
}
