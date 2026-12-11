import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  User,
} from 'firebase/auth';
import { auth, calendarGoogleProvider } from '../firebase';
import { ClassSession, UserProfile } from '../types';

export const DEFAULT_GOOGLE_CALENDAR_ID =
  '4dfba25700b2af350f378f45d364ef170d3e5ec6a87ccad261b7c9bb030949a5@group.calendar.google.com';

// Strict in-memory token cache (never stored in localStorage or sessionStorage)
let cachedCalendarAccessToken: string | null = null;
let cachedCalendarAccountEmail: string | null = null;
let isConnectingCalendar = false;

onAuthStateChanged(auth, (user) => {
  if (!user && !isConnectingCalendar) {
    cachedCalendarAccessToken = null;
    cachedCalendarAccountEmail = null;
  }
});

export function clearCalendarAccessToken(): void {
  cachedCalendarAccessToken = null;
  cachedCalendarAccountEmail = null;
}

export function getCachedCalendarAccessToken(): string | null {
  return cachedCalendarAccessToken;
}

export function getCachedCalendarAccountEmail(): string | null {
  return cachedCalendarAccountEmail;
}

export async function connectGoogleCalendarAccount(): Promise<{
  user: User;
  accessToken: string;
  email: string;
}> {
  isConnectingCalendar = true;
  try {
    let result;
    const current = auth.currentUser;
    const hasGoogleProvider = Boolean(
      current?.providerData?.some((p) => p.providerId === 'google.com')
    );

    if (current && hasGoogleProvider) {
      try {
        result = await reauthenticateWithPopup(current, calendarGoogleProvider);
      } catch (err: any) {
        if (err?.code === 'auth/user-mismatch') {
          result = await signInWithPopup(auth, calendarGoogleProvider);
        } else {
          throw err;
        }
      }
    } else {
      result = await signInWithPopup(auth, calendarGoogleProvider);
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google did not return a Calendar access token. Please allow Google Calendar access in the popup and try again.'
      );
    }

    cachedCalendarAccessToken = credential.accessToken;
    cachedCalendarAccountEmail = result.user.email || current?.email || '';
    return {
      user: result.user,
      accessToken: credential.accessToken,
      email: cachedCalendarAccountEmail,
    };
  } finally {
    isConnectingCalendar = false;
  }
}

export interface GoogleCalendarSummary {
  id: string;
  summary: string;
  description?: string;
  primary?: boolean;
  accessRole: string;
  timeZone?: string;
}

export interface CalendarVerificationResult {
  linked: boolean;
  writable: boolean;
  calendarId: string;
  summary?: string;
  accessRole?: string;
  timeZone?: string;
  error?: string;
}

export interface GoogleCalendarEventItem {
  id: string;
  summary: string;
  description?: string;
  htmlLink?: string;
  start?: { dateTime?: string; date?: string; timeZone?: string };
  end?: { dateTime?: string; date?: string; timeZone?: string };
}

async function calendarApiFetch<T = any>(
  url: string,
  accessToken: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });

  if (res.status === 401) {
    cachedCalendarAccessToken = null;
    throw new Error('Google Calendar session expired. Please reconnect your Google account.');
  }

  if (res.status === 204) {
    return {} as T;
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data?.error?.message || `Google Calendar API error (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export async function listUserGoogleCalendars(
  accessToken: string
): Promise<GoogleCalendarSummary[]> {
  const data = await calendarApiFetch<{ items?: any[] }>(
    'https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader',
    accessToken
  );
  const items = Array.isArray(data?.items) ? data.items : [];
  return items.map((item) => ({
    id: String(item.id || ''),
    summary: String(item.summaryOverride || item.summary || item.id || 'Untitled Calendar'),
    description: item.description ? String(item.description) : undefined,
    primary: Boolean(item.primary),
    accessRole: String(item.accessRole || 'reader'),
    timeZone: item.timeZone ? String(item.timeZone) : undefined,
  }));
}

export async function verifyGoogleCalendarLink(
  accessToken: string,
  calendarId: string
): Promise<CalendarVerificationResult> {
  const trimmedId = (calendarId || 'primary').trim() || 'primary';
  try {
    const calendars = await listUserGoogleCalendars(accessToken);
    const matched = calendars.find(
      (c) => c.id === trimmedId || (trimmedId === 'primary' && c.primary)
    );
    if (matched) {
      const writable = matched.accessRole === 'owner' || matched.accessRole === 'writer';
      return {
        linked: true,
        writable,
        calendarId: matched.id,
        summary: matched.summary,
        accessRole: matched.accessRole,
        timeZone: matched.timeZone,
        ...(writable
          ? {}
          : {
              error: `Connected as "${matched.accessRole}" (read-only). Make sure this Google account has "Make changes to events" permission on this calendar.`,
            }),
      };
    }

    // Fallback direct metadata check in case calendar is shared without appearing in calendarList
    const direct = await calendarApiFetch<any>(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(trimmedId)}`,
      accessToken
    );
    return {
      linked: true,
      writable: true,
      calendarId: String(direct.id || trimmedId),
      summary: String(direct.summary || trimmedId),
      accessRole: 'writer',
      timeZone: direct.timeZone ? String(direct.timeZone) : undefined,
    };
  } catch (err: any) {
    return {
      linked: false,
      writable: false,
      calendarId: trimmedId,
      error:
        err?.message ||
        'Could not access this Calendar ID with the connected Google account. Make sure this Google account owns or has edit access to the calendar.',
    };
  }
}

export async function listUpcomingCalendarEvents(
  accessToken: string,
  calendarId: string
): Promise<GoogleCalendarEventItem[]> {
  const targetId = encodeURIComponent((calendarId || 'primary').trim() || 'primary');
  const timeMin = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const data = await calendarApiFetch<{ items?: GoogleCalendarEventItem[] }>(
    `https://www.googleapis.com/calendar/v3/calendars/${targetId}/events?singleEvents=true&orderBy=startTime&maxResults=25&timeMin=${encodeURIComponent(timeMin)}`,
    accessToken
  );
  return Array.isArray(data?.items) ? data.items : [];
}

function parseTime12hTo24h(raw: string): { hour: number; minute: number } | null {
  const m = raw.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return null;
  let hour = parseInt(m[1], 10);
  const minute = parseInt(m[2] || '0', 10);
  const mer = (m[3] || '').toUpperCase();
  if (mer === 'PM' && hour < 12) hour += 12;
  if (mer === 'AM' && hour === 12) hour = 0;
  return {
    hour: Math.max(0, Math.min(23, hour)),
    minute: Math.max(0, Math.min(59, minute)),
  };
}

function parseClassTimeRange(timeStr: string): {
  startHour: number;
  startMin: number;
  endHour: number;
  endMin: number;
} {
  const parts = String(timeStr || '6:00 PM - 7:00 PM')
    .split(/[-–]/)
    .map((p) => p.trim());
  const start = parseTime12hTo24h(parts[0] || '') || { hour: 18, minute: 0 };
  const parsedEnd = parts[1] ? parseTime12hTo24h(parts[1]) : null;
  if (parsedEnd) {
    return {
      startHour: start.hour,
      startMin: start.minute,
      endHour: parsedEnd.hour,
      endMin: parsedEnd.minute,
    };
  }
  const endTotal = start.hour * 60 + start.minute + 60;
  return {
    startHour: start.hour,
    startMin: start.minute,
    endHour: Math.floor(endTotal / 60) % 24,
    endMin: endTotal % 60,
  };
}

const WEEKDAY_TO_INDEX: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

const WEEKDAY_TO_RRULE: Record<string, string> = {
  Sunday: 'SU',
  Monday: 'MO',
  Tuesday: 'TU',
  Wednesday: 'WE',
  Thursday: 'TH',
  Friday: 'FR',
  Saturday: 'SA',
};

function formatDateYmd(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatLocalRfc3339(dateYmd: string, hour: number, minute: number): string {
  const [y, m, d] = dateYmd.split('-').map((n) => parseInt(n, 10));
  const local = new Date(y, (m || 1) - 1, d || 1, hour, minute, 0, 0);
  const offsetMin = -local.getTimezoneOffset();
  const sign = offsetMin >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMin);
  const offH = String(Math.floor(absOffset / 60)).padStart(2, '0');
  const offM = String(absOffset % 60).padStart(2, '0');
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return `${dateYmd}T${hh}:${mm}:00${sign}${offH}:${offM}`;
}

function resolveStartDateYmd(cls: ClassSession): string {
  if (cls.classDate && /^\d{4}-\d{2}-\d{2}$/.test(cls.classDate.trim())) {
    return cls.classDate.trim();
  }
  const targetDow = WEEKDAY_TO_INDEX[cls.day] ?? 1;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = (targetDow - today.getDay() + 7) % 7;
  const next = new Date(today);
  next.setDate(today.getDate() + diff);
  return formatDateYmd(next);
}

export function buildGoogleCalendarEventPayload(
  cls: ClassSession,
  allUsers: UserProfile[],
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago'
) {
  const dateYmd = resolveStartDateYmd(cls);
  const { startHour, startMin, endHour, endMin } = parseClassTimeRange(cls.time);
  const startDt = formatLocalRfc3339(dateYmd, startHour, startMin);
  const endDt = formatLocalRfc3339(dateYmd, endHour, endMin);

  const bookedIds = Array.isArray(cls.bookedUserIds) ? cls.bookedUserIds : [];
  const registeredNames = bookedIds.map((uid) => {
    const u = allUsers.find((usr) => usr.id === uid);
    return u ? `${u.name} (${u.belt} Belt)` : uid;
  });

  const descriptionLines = [
    `Class Type: ${cls.type}`,
    `Instructor: ${cls.instructor}`,
    `Capacity: ${bookedIds.length}/${cls.capacity} reserved`,
    ...(cls.price && cls.price > 0 ? [`Event Fee: $${cls.price.toFixed(2)}`] : []),
    ...(cls.techniqueTitle ? [`Technique Taught: ${cls.techniqueTitle}`] : []),
    '',
    'Registered Athletes:',
    ...(registeredNames.length > 0
      ? registeredNames.map((n, i) => `${i + 1}. ${n}`)
      : ['No athletes registered yet.']),
    '',
    `WTX Portal Class ID: ${cls.id}`,
  ];

  const isRecurring = !cls.classDate;
  const rruleDay = WEEKDAY_TO_RRULE[cls.day] || 'MO';

  return {
    summary: cls.techniqueTitle
      ? `${cls.title} (${cls.type}) — ${cls.techniqueTitle}`
      : `${cls.title} (${cls.type})`,
    location: cls.mats || 'West Texas Combatives',
    description: descriptionLines.join('\n'),
    start: {
      dateTime: startDt,
      timeZone,
    },
    end: {
      dateTime: endDt,
      timeZone,
    },
    ...(isRecurring ? { recurrence: [`RRULE:FREQ=WEEKLY;BYDAY=${rruleDay}`] } : {}),
  };
}

export async function upsertClassOnGoogleCalendar(params: {
  accessToken: string;
  calendarId: string;
  cls: ClassSession;
  allUsers: UserProfile[];
  timeZone?: string;
}): Promise<{ googleEventId: string; action: 'created' | 'updated'; htmlLink?: string }> {
  const calId = encodeURIComponent((params.calendarId || 'primary').trim() || 'primary');
  const body = buildGoogleCalendarEventPayload(params.cls, params.allUsers, params.timeZone);

  if (params.cls.googleEventId) {
    try {
      const updated = await calendarApiFetch<any>(
        `https://www.googleapis.com/calendar/v3/calendars/${calId}/events/${encodeURIComponent(params.cls.googleEventId)}`,
        params.accessToken,
        {
          method: 'PATCH',
          body: JSON.stringify(body),
        }
      );
      return {
        googleEventId: String(updated.id || params.cls.googleEventId),
        action: 'updated',
        htmlLink: updated.htmlLink ? String(updated.htmlLink) : undefined,
      };
    } catch (err: any) {
      // If the event was removed externally on Google Calendar, recreate it cleanly
      if (!String(err?.message || '').includes('404') && !String(err?.message || '').includes('Not Found')) {
        throw err;
      }
    }
  }

  const created = await calendarApiFetch<any>(
    `https://www.googleapis.com/calendar/v3/calendars/${calId}/events`,
    params.accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );
  return {
    googleEventId: String(created.id),
    action: 'created',
    htmlLink: created.htmlLink ? String(created.htmlLink) : undefined,
  };
}

export async function deleteClassFromGoogleCalendar(params: {
  accessToken: string;
  calendarId: string;
  googleEventId: string;
}): Promise<void> {
  const calId = encodeURIComponent((params.calendarId || 'primary').trim() || 'primary');
  try {
    await calendarApiFetch(
      `https://www.googleapis.com/calendar/v3/calendars/${calId}/events/${encodeURIComponent(params.googleEventId)}`,
      params.accessToken,
      { method: 'DELETE' }
    );
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (msg.includes('404') || msg.includes('410') || msg.includes('Not Found')) {
      return;
    }
    throw err;
  }
}
