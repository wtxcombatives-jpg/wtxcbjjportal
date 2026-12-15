import React, { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';
import {
  ClassSession,
  CurriculumProgram,
  PortalIntegrationsConfig,
  UserProfile,
} from '../types';
import {
  CalendarVerificationResult,
  connectGoogleCalendarAccount,
  DEFAULT_GOOGLE_CALENDAR_ID,
  deleteClassFromGoogleCalendar,
  getCachedCalendarAccessToken,
  getCachedCalendarAccountEmail,
  GoogleCalendarEventItem,
  GoogleCalendarSummary,
  listUpcomingCalendarEvents,
  listUserGoogleCalendars,
  upsertClassOnGoogleCalendar,
  verifyGoogleCalendarLink,
} from '../services/googleCalendar';
import { TimePickerWheel } from './TimePickerWheel';
import { isNoBeltRankUser } from '../utils/menuPermissions';
import {
  Clock,
  MapPin,
  User,
  Users,
  Check,
  Plus,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Globe,
  X,
  AlertTriangle,
  Ticket,
  BookOpen,
  Search,
  Calendar,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { CurriculumLessonDropdown } from './CurriculumLessonDropdown';
import { GuardianClassReservationModal } from './GuardianClassReservationModal';

interface ScheduleViewProps {
  currentUser: UserProfile;
  classes: ClassSession[];
  users: UserProfile[];
  managedAthletes?: UserProfile[];
  curriculumPrograms: CurriculumProgram[];
  portalIntegrations?: PortalIntegrationsConfig;
  onSavePortalIntegrations?: (cfg: PortalIntegrationsConfig) => Promise<void>;
  onToggleBooking: (id: string) => void;
  onSaveAthleteBookings?: (
    cls: ClassSession,
    selectedAthleteIds: string[],
    candidateAthleteIds: string[]
  ) => Promise<void>;
  onAddClass?: (cls: ClassSession) => Promise<void>;
  onUpdateClass?: (
    id: string,
    patch: Partial<Omit<ClassSession, 'id' | 'isBooked'>>
  ) => Promise<void>;
  onMarkClassAttendance?: (params: {
    classSession: ClassSession;
    dateKey: string;
    athleteId: string;
    attended: boolean;
    techniqueId?: string;
  }) => Promise<void>;
  onDeleteClass?: (id: string) => Promise<void>;
  onNavigateTab?: (tab: string) => void;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function formatLocalDateKey(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getWeekdayNameFromDateStr(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 'Monday';
  const dt = new Date(y, m - 1, d);
  return WEEKDAY_NAMES[dt.getDay()] || 'Monday';
}

function getNearestDateForWeekday(dayName: string): string {
  const targetIdx = WEEKDAY_NAMES.indexOf(dayName);
  const today = new Date();
  if (targetIdx === -1) return formatLocalDateKey(today);
  const diff = (targetIdx - today.getDay() + 7) % 7;
  const candidate = new Date(today.getFullYear(), today.getMonth(), today.getDate() + diff);
  return formatLocalDateKey(candidate);
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({
  currentUser,
  classes,
  users,
  managedAthletes = [],
  curriculumPrograms,
  portalIntegrations,
  onSavePortalIntegrations,
  onToggleBooking,
  onSaveAthleteBookings,
  onAddClass,
  onUpdateClass,
  onMarkClassAttendance,
  onDeleteClass,
  onNavigateTab,
}) => {
  const isCoachOrAdmin = currentUser.role === 'admin' || currentUser.role === 'coach';
  const isGuardianNoneMember =
    currentUser.role === 'guardian' &&
    (!currentUser.membershipType || currentUser.membershipType.trim().toLowerCase() === 'none');

  const guardianAthletes = React.useMemo(() => {
    const byId = new Map<string, UserProfile>();
    const cleanEmail = String(currentUser.email || '').trim().toLowerCase();
    managedAthletes.forEach((a) => {
      if (a && a.id && a.id !== currentUser.id) byId.set(a.id, a);
    });
    users.forEach((u) => {
      if (
        u &&
        u.id &&
        u.id !== currentUser.id &&
        (u.guardianIds?.includes(currentUser.id) ||
          (cleanEmail &&
            u.guardianIds?.some((g) => String(g).trim().toLowerCase() === cleanEmail)) ||
          currentUser.managedAthleteIds?.includes(u.id))
      ) {
        if (!byId.has(u.id)) byId.set(u.id, u);
      }
    });
    return Array.from(byId.values());
  }, [managedAthletes, users, currentUser.id, currentUser.email, currentUser.managedAthleteIds]);

  const allKnownUsers = React.useMemo(() => {
    const byId = new Map<string, UserProfile>();
    users.forEach((u) => {
      if (u?.id) byId.set(u.id, u);
    });
    guardianAthletes.forEach((a) => {
      if (a?.id && !byId.has(a.id)) byId.set(a.id, a);
    });
    if (currentUser?.id && !byId.has(currentUser.id)) {
      byId.set(currentUser.id, currentUser);
    }
    return Array.from(byId.values());
  }, [users, guardianAthletes, currentUser]);

  const [viewMode, setViewMode] = useState<'cards' | 'calendar'>('calendar');
  const [selectedDay, setSelectedDay] = useState<string>('All');
  const [currentDate, setCurrentDate] = useState(() => new Date());
  const [selectedEventRef, setSelectedEventRef] = useState<{
    classId: string;
    dateKey: string;
  } | null>(null);
  const [guardianBookingClassId, setGuardianBookingClassId] = useState<string | null>(null);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [punchCardLimitModalOpen, setPunchCardLimitModalOpen] = useState(false);
  const [trialExpiredModalOpen, setTrialExpiredModalOpen] = useState(false);
  const [punchCardToast, setPunchCardToast] = useState<string | null>(null);

  // Google Calendar live connection & verification state
  const targetCalendarId =
    portalIntegrations?.googleCalendarId?.trim() || DEFAULT_GOOGLE_CALENDAR_ID;
  const [calendarToken, setCalendarToken] = useState<string | null>(() =>
    getCachedCalendarAccessToken()
  );
  const [calendarEmail, setCalendarEmail] = useState<string | null>(() =>
    getCachedCalendarAccountEmail()
  );
  const [isConnectingCalendar, setIsConnectingCalendar] = useState(false);
  const [isVerifyingCalendar, setIsVerifyingCalendar] = useState(false);
  const [calendarVerification, setCalendarVerification] =
    useState<CalendarVerificationResult | null>(null);
  const [availableCalendars, setAvailableCalendars] = useState<GoogleCalendarSummary[]>([]);
  const [upcomingGoogleEvents, setUpcomingGoogleEvents] = useState<GoogleCalendarEventItem[]>([]);
  const [calendarIdInput, setCalendarIdInput] = useState(targetCalendarId);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [calendarNotice, setCalendarNotice] = useState<string | null>(null);
  const [syncConfirmOpen, setSyncConfirmOpen] = useState(false);
  const [syncingProgress, setSyncingProgress] = useState<{
    current: number;
    total: number;
  } | null>(null);

  // Event modal delete confirmation state
  const [confirmDeleteClass, setConfirmDeleteClass] = useState(false);
  const [alsoDeleteGoogleEvent, setAlsoDeleteGoogleEvent] = useState(true);
  const [deletingClassBusy, setDeletingClassBusy] = useState(false);

  // Attendance marking & reservation removal inside event modal
  const [attendanceSearch, setAttendanceSearch] = useState('');
  const [attendanceBusyUserId, setAttendanceBusyUserId] = useState<string | null>(null);
  const [reservationBusyUserId, setReservationBusyUserId] = useState<string | null>(null);
  const [attendanceNotice, setAttendanceNotice] = useState<string | null>(null);

  // Host Class modal state (for Coach/Admin)
  const [isHostClassOpen, setIsHostClassOpen] = useState(false);
  const [hostTitle, setHostTitle] = useState('Fundamental Combatives');
  const [hostType, setHostType] = useState<ClassSession['type']>('Gi');
  const [hostDate, setHostDate] = useState(() => formatLocalDateKey(new Date()));
  const [hostDay, setHostDay] = useState(() => getWeekdayNameFromDateStr(formatLocalDateKey(new Date())));
  const [hostTime, setHostTime] = useState('6:00 PM - 7:00 PM');
  const [isHostTimePickerOpen, setIsHostTimePickerOpen] = useState(false);
  const [hostInstructor, setHostInstructor] = useState(currentUser.name || 'Academy Coach');
  const [hostCapacity, setHostCapacity] = useState('30');
  const [hostPrice, setHostPrice] = useState('0');
  const [hostProgramId, setHostProgramId] = useState('');
  const [hostTechniqueId, setHostTechniqueId] = useState('');
  const [hostTechniqueTitle, setHostTechniqueTitle] = useState('');
  const [hostProgramId2, setHostProgramId2] = useState('');
  const [hostTechniqueId2, setHostTechniqueId2] = useState('');
  const [hostTechniqueTitle2, setHostTechniqueTitle2] = useState('');
  const [showHostSecondLesson, setShowHostSecondLesson] = useState(false);
  const [hostBusy, setHostBusy] = useState(false);
  const [showEventSecondLesson, setShowEventSecondLesson] = useState(false);

  useEffect(() => {
    setCalendarIdInput(targetCalendarId);
  }, [targetCalendarId]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (usr) => {
      if (!usr) {
        setCalendarToken(null);
        setCalendarEmail(null);
        setCalendarVerification(null);
        setAvailableCalendars([]);
        setUpcomingGoogleEvents([]);
      }
    });
    return () => unsub();
  }, []);

  const loadCalendarReadState = async (token: string, calId: string) => {
    setIsVerifyingCalendar(true);
    setCalendarError(null);
    try {
      const [cals, verification] = await Promise.all([
        listUserGoogleCalendars(token).catch(() => [] as GoogleCalendarSummary[]),
        verifyGoogleCalendarLink(token, calId),
      ]);
      setAvailableCalendars(cals);
      setCalendarVerification(verification);
      if (verification.linked) {
        const events = await listUpcomingCalendarEvents(token, verification.calendarId).catch(
          () => [] as GoogleCalendarEventItem[]
        );
        setUpcomingGoogleEvents(events);
      } else {
        setUpcomingGoogleEvents([]);
      }
      return verification;
    } catch (err: any) {
      const msg = err?.message || 'Unable to verify Google Calendar access.';
      setCalendarError(msg);
      if (msg.toLowerCase().includes('expired')) {
        setCalendarToken(null);
      }
      return null;
    } finally {
      setIsVerifyingCalendar(false);
    }
  };

  useEffect(() => {
    if (!isSyncModalOpen) {
      setSyncConfirmOpen(false);
      return;
    }
    const existingToken = getCachedCalendarAccessToken();
    setCalendarToken(existingToken);
    setCalendarEmail(getCachedCalendarAccountEmail());
    if (existingToken) {
      loadCalendarReadState(existingToken, targetCalendarId);
    }
  }, [isSyncModalOpen]);

  const days = ['All', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const filteredClasses =
    selectedDay === 'All' ? classes : classes.filter((c) => c.day === selectedDay);

  // Month navigation
  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const monthName = currentDate.toLocaleString('default', { month: 'long' }).toUpperCase();

  const handlePrevMonth = () => {
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setCurrentDate(new Date(year, month + 1, 1));
  };

  // Build month grid (Mon-Sun)
  const firstDayOfMonth = new Date(year, month, 1);
  const lastDayOfMonth = new Date(year, month + 1, 0);
  const daysInMonth = lastDayOfMonth.getDate();

  let startingDayIndex = firstDayOfMonth.getDay() - 1;
  if (startingDayIndex === -1) startingDayIndex = 6;

  const calendarCells: {
    dateNum: number | null;
    dateObj?: Date;
    dayName?: string;
    dateKey?: string;
  }[] = [];

  for (let i = 0; i < startingDayIndex; i++) {
    calendarCells.push({ dateNum: null });
  }

  const dayNamesList = [
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
    'Sunday',
  ];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month, d);
    const dayOfWeekIdx = dt.getDay();
    const dayName = dayNamesList[(dayOfWeekIdx + 6) % 7];
    calendarCells.push({
      dateNum: d,
      dateObj: dt,
      dayName,
      dateKey: formatLocalDateKey(dt),
    });
  }

  // Punch card & Trial Member checks
  const isPunchCard =
    currentUser.membershipType === 'Adult Punch Card' ||
    currentUser.membershipType === 'Adult - Punch Card' ||
    currentUser.membershipType === 'Youth Punch Card' ||
    currentUser.membershipType === 'Youth - Punch card';

  const normalizedPunchCardType =
    currentUser.membershipType === 'Youth Punch Card' ||
    currentUser.membershipType === 'Youth - Punch card'
      ? 'Youth Punch Card'
      : 'Adult Punch Card';

  const bookedThisMonthCount = classes.filter((c) => c.isBooked).length;

  const isTrialMember =
    String(currentUser.membershipType || '').trim().toLowerCase() === 'trial member';
  const trialStart = currentUser.trialStartDate
    ? new Date(currentUser.trialStartDate)
    : new Date(currentUser.joinedDate || Date.now());
  const now = new Date();
  const elapsedDays = Math.max(
    0,
    Math.floor((now.getTime() - trialStart.getTime()) / (1000 * 60 * 60 * 24))
  );
  const isTrialExpired = isTrialMember && elapsedDays >= 7;

  const getReservedGuardianAthletes = (cls: ClassSession): UserProfile[] => {
    const bookedSet = new Set(cls.bookedUserIds || []);
    return guardianAthletes.filter((a) => bookedSet.has(a.id));
  };

  const handleAttemptBooking = (cls: ClassSession) => {
    if (isGuardianNoneMember) {
      setGuardianBookingClassId(cls.id);
      return;
    }

    if (cls.isBooked) {
      onToggleBooking(cls.id);
      return;
    }

    if (isTrialExpired) {
      setTrialExpiredModalOpen(true);
      return;
    }

    if (isPunchCard && bookedThisMonthCount >= 4) {
      setPunchCardLimitModalOpen(true);
      return;
    }

    onToggleBooking(cls.id);

    if (isPunchCard) {
      const nextSession = Math.min(4, bookedThisMonthCount + 1);
      setPunchCardToast(
        `Punch Card Session Logged: ${nextSession}/4 sessions used for this calendar month.`
      );
      setTimeout(() => setPunchCardToast(null), 4000);
    }
  };

  const handleConnectGoogleCalendar = async () => {
    setIsConnectingCalendar(true);
    setCalendarError(null);
    setCalendarNotice(null);
    try {
      const res = await connectGoogleCalendarAccount();
      setCalendarToken(res.accessToken);
      setCalendarEmail(res.email);
      const verification = await loadCalendarReadState(res.accessToken, calendarIdInput);
      if (verification?.linked && verification.writable) {
        setCalendarNotice(
          `Verified linked to "${verification.summary || verification.calendarId}" (${verification.accessRole}).`
        );
      }
    } catch (err: any) {
      setCalendarError(err?.message || 'Failed to connect Google Calendar account.');
    } finally {
      setIsConnectingCalendar(false);
    }
  };

  const handleVerifyAndSaveCalendarId = async () => {
    const trimmed = calendarIdInput.trim() || DEFAULT_GOOGLE_CALENDAR_ID;
    setCalendarError(null);
    setCalendarNotice(null);

    if (!calendarToken) {
      setCalendarError('Connect your Google account first so we can verify access to this Calendar ID.');
      return;
    }

    const verification = await loadCalendarReadState(calendarToken, trimmed);
    if (verification?.linked && onSavePortalIntegrations && portalIntegrations) {
      await onSavePortalIntegrations({
        ...portalIntegrations,
        googleCalendarId: verification.calendarId,
        googleCalendarSummary: verification.summary || '',
      });
      setCalendarNotice(
        `Saved & verified Calendar "${verification.summary || verification.calendarId}".`
      );
    } else if (onSavePortalIntegrations && portalIntegrations && !verification?.linked) {
      setCalendarError(
        verification?.error ||
          'Could not access that Calendar ID with the currently connected Google account.'
      );
    }
  };

  const handleConfirmSyncClasses = async () => {
    if (!calendarToken) {
      setCalendarError('Please sign in with Google Calendar first.');
      setSyncConfirmOpen(false);
      return;
    }
    setSyncConfirmOpen(false);
    setCalendarError(null);
    setCalendarNotice(null);
    setSyncingProgress({ current: 0, total: classes.length });

    let created = 0;
    let updated = 0;
    try {
      for (let i = 0; i < classes.length; i++) {
        const cls = classes[i];
        setSyncingProgress({ current: i + 1, total: classes.length });
        const result = await upsertClassOnGoogleCalendar({
          accessToken: calendarToken,
          calendarId: targetCalendarId,
          cls,
          allUsers: users,
          timeZone: calendarVerification?.timeZone,
        });
        if (result.action === 'created') created += 1;
        else updated += 1;

        if (onUpdateClass && result.googleEventId && result.googleEventId !== cls.googleEventId) {
          await onUpdateClass(cls.id, { googleEventId: result.googleEventId });
        }
      }
      const events = await listUpcomingCalendarEvents(calendarToken, targetCalendarId).catch(
        () => [] as GoogleCalendarEventItem[]
      );
      setUpcomingGoogleEvents(events);
      setCalendarNotice(
        `Sync complete: ${created} created, ${updated} updated on Google Calendar (attendance check-offs excluded).`
      );
    } catch (err: any) {
      const msg = err?.message || 'Google Calendar sync encountered an error.';
      setCalendarError(msg);
      if (msg.toLowerCase().includes('expired')) {
        setCalendarToken(null);
      }
    } finally {
      setSyncingProgress(null);
    }
  };

  const resolveLessonInfo = (programId: string, lessonId: string) => {
    if (!programId || !lessonId) return null;
    const prog = curriculumPrograms.find((p) => p.id === programId);
    if (!prog) return null;
    for (const cat of prog.categories) {
      const found = cat.lessons.find((l) => l.id === lessonId);
      if (found) return { program: prog, category: cat, lesson: found };
    }
    return null;
  };

  const openHostModal = (presetDateKey?: string, presetDayName?: string) => {
    const todayStr = formatLocalDateKey(new Date());
    const targetDate = presetDateKey || todayStr;
    setHostTitle('Fundamental Combatives');
    setHostType('Gi');
    setHostDate(targetDate);
    setHostDay(getWeekdayNameFromDateStr(targetDate));
    setHostTime('6:00 PM - 7:00 PM');
    setIsHostTimePickerOpen(false);
    setHostInstructor(currentUser.name || 'Academy Coach');
    setHostCapacity('30');
    setHostPrice('0');
    setHostProgramId('');
    setHostTechniqueId('');
    setHostTechniqueTitle('');
    setHostProgramId2('');
    setHostTechniqueId2('');
    setHostTechniqueTitle2('');
    setShowHostSecondLesson(false);
    setIsHostClassOpen(true);
  };

  const handleHostClassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onAddClass || !hostTitle.trim()) return;
    setHostBusy(true);
    try {
      const lessonMatch = resolveLessonInfo(hostProgramId, hostTechniqueId);
      const lessonMatch2 = showHostSecondLesson
        ? resolveLessonInfo(hostProgramId2, hostTechniqueId2)
        : null;
      const targetDate = hostDate || formatLocalDateKey(new Date());
      const derivedDay = getWeekdayNameFromDateStr(targetDate);
      const parsedPrice = parseFloat(hostPrice);
      await onAddClass({
        id: `cls-${Date.now()}`,
        title: hostTitle.trim(),
        type: hostType,
        day: derivedDay,
        classDate: targetDate,
        time: hostTime.trim() || '6:00 PM - 7:00 PM',
        instructor: hostInstructor.trim() || 'Academy Coach',
        mats: 'Mat 1 (Main Hall)',
        capacity: parseInt(hostCapacity, 10) || 30,
        ...(isNaN(parsedPrice) || parsedPrice <= 0 ? {} : { price: parsedPrice }),
        bookedCount: 0,
        bookedUserIds: [],
        attendanceByDate: {},
        ...(lessonMatch
          ? {
              curriculumProgramId: lessonMatch.program.id,
              techniqueId: lessonMatch.lesson.id,
              techniqueTitle: lessonMatch.lesson.title,
            }
          : {}),
        ...(lessonMatch2
          ? {
              curriculumProgramId2: lessonMatch2.program.id,
              techniqueId2: lessonMatch2.lesson.id,
              techniqueTitle2: lessonMatch2.lesson.title,
            }
          : {}),
      });
      setIsHostClassOpen(false);
    } finally {
      setHostBusy(false);
    }
  };

  const selectedEventModal = selectedEventRef
    ? classes.find((c) => c.id === selectedEventRef.classId) || null
    : null;

  return (
    <div className="space-y-6 pb-12">
      {/* Toast Alert for Punch Card logging */}
      {punchCardToast && (
        <div className="p-4 rounded-xl bg-cyan-500/20 border border-cyan-500/50 text-cyan-300 flex items-center justify-between text-xs font-bold animate-fadeIn shadow-lg">
          <div className="flex items-center gap-2.5">
            <Ticket className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>{punchCardToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setPunchCardToast(null)}
            className="text-cyan-400 hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {/* Punch Card Monthly Status Bar - Only for Punch Card Members */}
      {isPunchCard && (
        <div className="bg-zinc-900 border border-cyan-500/40 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Ticket className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-black uppercase text-white tracking-wide">
                Monthly Punch Card: {normalizedPunchCardType}
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                Authorized for 4 sessions per month · Warning triggered on 5th reservation
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {[1, 2, 3, 4].map((slot) => {
              const filled = bookedThisMonthCount >= slot;
              return (
                <div
                  key={slot}
                  className={`px-2.5 py-1 rounded-lg border text-xs font-mono font-bold flex items-center gap-1 ${
                    filled
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                      : 'bg-zinc-950 border-zinc-800 text-zinc-500'
                  }`}
                >
                  <span>{slot}/4</span>
                  {filled && <Check className="w-3 h-3 text-cyan-400" />}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Trial Expired Alert Bar */}
      {isTrialExpired && (
        <div className="p-4 rounded-xl bg-zinc-900 border border-red-600/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow">
          <div className="flex items-center gap-2.5 text-xs text-red-300 font-bold">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>
              Your 7-day free trial has expired. Please select a membership or punch card to reserve mat spots.
            </span>
          </div>
          {onNavigateTab && (
            <button
              type="button"
              onClick={() => onNavigateTab('membership-store')}
              className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider shrink-0 transition-colors"
            >
              Online Store →
            </button>
          )}
        </div>
      )}

      {/* Top Header & Actions */}
      <div className="wtx-hero flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            {calendarVerification?.linked && calendarVerification?.writable ? (
              <span className="text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Google Calendar Linked &amp; Verified
              </span>
            ) : calendarToken ? (
              <span className="text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                Google Calendar Needs Verification
              </span>
            ) : (
              <span className="text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded bg-red-600/15 text-red-400 border border-red-600/30">
                Google Calendar Sync
              </span>
            )}
          </div>
          <h1 className="text-2xl font-black uppercase tracking-wide text-white">
            Class Schedule &amp; Mat Booking
          </h1>
          <p className="text-xs text-zinc-400 mt-1 break-all">
            Target Calendar:{' '}
            {portalIntegrations?.googleCalendarSummary ? (
              <span className="text-zinc-200 font-semibold">
                {portalIntegrations.googleCalendarSummary} ·{' '}
              </span>
            ) : null}
            <span className="font-mono text-zinc-300">{targetCalendarId}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {isCoachOrAdmin && onAddClass && (
            <button
              type="button"
              onClick={() => openHostModal()}
              className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/30 transition-colors flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Host Class</span>
            </button>
          )}

          {currentUser.role === 'admin' && (
            <button
              type="button"
              onClick={() => setIsSyncModalOpen(true)}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-black uppercase tracking-wider border border-zinc-700/80 transition-colors flex items-center gap-2 shadow"
            >
              <RefreshCw
                className={`w-4 h-4 text-emerald-400 ${
                  syncingProgress || isVerifyingCalendar ? 'animate-spin' : ''
                }`}
              />
              <span>
                {calendarVerification?.linked ? 'Sync Google Calendar' : 'Connect & Sync Google Calendar'}
              </span>
            </button>
          )}

          <div className="flex items-center bg-zinc-900 border border-zinc-800 rounded-xl p-1">
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-red-600 text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Monthly Calendar
            </button>
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
                viewMode === 'cards'
                  ? 'bg-red-600 text-white shadow'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              Card Grid
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'calendar' ? (
        <div className="wtx-calendar bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6 shadow-sm">
          {/* Month Header */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-white">
              {monthName} {year}
            </h2>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="wtx-weekdays grid grid-cols-7 gap-2 text-center text-xs font-mono font-black text-zinc-400 uppercase tracking-widest pb-2 border-b border-zinc-800">
            <div>Mon</div>
            <div>Tue</div>
            <div>Wed</div>
            <div>Thu</div>
            <div>Fri</div>
            <div>Sat</div>
            <div>Sun</div>
          </div>

          {/* Calendar Day Cells Grid */}
          <div className="grid grid-cols-7 gap-2">
            {calendarCells.map((cell, idx) => {
              if (cell.dateNum === null || !cell.dateKey) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-[110px] bg-zinc-950/40 border border-zinc-800/40 rounded-xl p-2 opacity-35"
                  />
                );
              }

              const dateKey = cell.dateKey;
              const dayClasses = classes.filter((c) =>
                c.classDate ? c.classDate === dateKey : false
              );
              const isToday =
                cell.dateObj?.toDateString() === new Date().toDateString();

              return (
                <div
                  key={`day-${cell.dateNum}`}
                  className={`min-h-[120px] bg-zinc-950 border rounded-xl p-2.5 flex flex-col justify-between transition-all group/cell ${
                    isToday
                      ? 'border-red-600 shadow-lg shadow-red-600/10 bg-red-600/[0.01]'
                      : 'border-zinc-800/80 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-mono font-bold text-zinc-300">
                    <span
                      className={
                        isToday ? 'px-2 py-0.5 rounded bg-red-600 text-white font-black' : ''
                      }
                    >
                      {cell.dateNum}
                    </span>
                    <div className="flex items-center gap-1">
                      {dayClasses.length > 0 && (
                        <span className="text-[10px] text-zinc-500">
                          {dayClasses.length} class{dayClasses.length === 1 ? '' : 'es'}
                        </span>
                      )}
                      {isCoachOrAdmin && onAddClass && (
                        <button
                          type="button"
                          onClick={() => openHostModal(dateKey, cell.dayName)}
                          title={`Host a class on ${dateKey}`}
                          className="p-0.5 rounded bg-zinc-900 hover:bg-red-600 text-zinc-400 hover:text-white opacity-0 group-hover/cell:opacity-100 transition-opacity"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5 mt-2 flex-1">
                    {dayClasses.map((cls) => {
                      const attendedByCurrent = (cls.attendanceByDate?.[dateKey] || []).includes(
                        currentUser.id
                      );
                      const reservedAthletes = isGuardianNoneMember
                        ? getReservedGuardianAthletes(cls)
                        : [];
                      const isBookedVisual = isGuardianNoneMember
                        ? reservedAthletes.length > 0
                        : Boolean(cls.isBooked);
                      return (
                        <button
                          key={cls.id}
                          type="button"
                          onClick={() => {
                            setAttendanceSearch('');
                            setAttendanceNotice(null);
                            setConfirmDeleteClass(false);
                            setSelectedEventRef({ classId: cls.id, dateKey });
                          }}
                          className={`w-full text-left p-1.5 rounded-lg border text-[11px] font-bold transition-all ${
                            attendedByCurrent
                              ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/30'
                              : isBookedVisual
                              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/20'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-200 hover:border-red-600/50 hover:bg-zinc-800'
                          }`}
                          title={`${cls.title}${
                            cls.techniqueTitle ? ` — ${cls.techniqueTitle}` : ''
                          } (${cls.time})`}
                        >
                          <div className="flex items-center justify-between gap-1 font-mono text-[10px] text-red-400 font-bold truncate">
                            <span className="truncate">{cls.time.split(' - ')[0]}</span>
                            {(attendedByCurrent || (isGuardianNoneMember && reservedAthletes.length > 0)) && (
                              <Check className="w-3 h-3 text-emerald-400 shrink-0" />
                            )}
                          </div>
                          <div className="truncate text-white">{cls.title}</div>
                          {cls.techniqueTitle && (
                            <div className="truncate text-[10px] text-blue-400 font-mono mt-0.5">
                              {cls.techniqueTitle}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          {/* Day Filter */}
          <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-zinc-800">
            <span className="text-xs font-black uppercase tracking-wider text-zinc-400 mr-2">
              Day:
            </span>
            {days.map((day) => (
              <button
                key={day}
                type="button"
                onClick={() => setSelectedDay(day)}
                className={`px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-lg transition-colors ${
                  selectedDay === day
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                }`}
              >
                {day}
              </button>
            ))}
          </div>

          {/* Classes Grid */}
          {filteredClasses.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-10 text-center space-y-3">
              <Calendar className="w-8 h-8 text-zinc-500 mx-auto" />
              <h3 className="text-base font-black uppercase tracking-wide text-white">
                No Classes Scheduled{selectedDay !== 'All' ? ` for ${selectedDay}` : ''}
              </h3>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                {isCoachOrAdmin
                  ? 'Add classes manually using Host Class above or click any date on the Monthly Calendar.'
                  : 'Check back soon for updated class times.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredClasses.map((cls) => {
                const reservedAthletes = isGuardianNoneMember
                  ? getReservedGuardianAthletes(cls)
                  : [];
                const cardIsBooked = isGuardianNoneMember
                  ? reservedAthletes.length > 0
                  : Boolean(cls.isBooked);
                return (
                <div
                  key={cls.id}
                  className={`bg-zinc-900 border rounded-2xl p-6 transition-all flex flex-col justify-between shadow-sm ${
                    cardIsBooked
                      ? 'border-red-600/50 bg-red-600/[0.02]'
                      : 'border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-xs font-mono uppercase tracking-wider px-2.5 py-0.5 rounded-md bg-zinc-800 text-red-400 border border-zinc-700/60">
                        {cls.type}
                      </span>
                      <span className="text-xs font-mono font-bold text-zinc-300 bg-zinc-950 px-2.5 py-1 rounded border border-zinc-800">
                        {cls.classDate || cls.day}
                      </span>
                    </div>

                    <h3 className="text-lg font-black uppercase tracking-wide text-white mb-2">
                      {cls.title}
                    </h3>

                    {cls.techniqueTitle && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-600/15 border border-blue-500/30 text-blue-300 text-[11px] font-bold mb-3">
                        <BookOpen className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                        <span className="truncate">{cls.techniqueTitle}</span>
                      </div>
                    )}

                    <div className="space-y-2 text-xs text-zinc-300 mb-6 font-mono">
                      <div className="flex items-center gap-2">
                        <Clock className="w-4 h-4 text-red-500 shrink-0" />
                        <span>{cls.time}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-blue-400 shrink-0" />
                        <span>{cls.instructor}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{cls.mats}</span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-zinc-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAttendanceSearch('');
                        setAttendanceNotice(null);
                        setConfirmDeleteClass(false);
                        setSelectedEventRef({
                          classId: cls.id,
                          dateKey: cls.classDate || getNearestDateForWeekday(cls.day),
                        });
                      }}
                      className="text-xs text-zinc-400 hover:text-white font-mono underline-offset-2 hover:underline"
                    >
                      <span className="text-white font-bold">{cls.bookedCount}</span> / {cls.capacity}{' '}
                      mats
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAttemptBooking(cls)}
                      className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-1.5 ${
                        cardIsBooked
                          ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 hover:bg-emerald-500/30'
                          : 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/30'
                      }`}
                    >
                      {cardIsBooked ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>
                            {isGuardianNoneMember
                              ? `Reserved (${reservedAthletes.length})`
                              : 'Reserved'}
                          </span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" />
                          <span>{isGuardianNoneMember ? 'Reserve Class' : 'Book Mat'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Class Event, Technique & Attendance Modal */}
      {selectedEventModal &&
        selectedEventRef &&
        (() => {
          const dateKey = selectedEventRef.dateKey;
          const attendedIds = new Set(selectedEventModal.attendanceByDate?.[dateKey] || []);
          const bookedIds = new Set(selectedEventModal.bookedUserIds || []);
          const currentUserAttended = attendedIds.has(currentUser.id);
          const bookedUsers = allKnownUsers.filter((u) => bookedIds.has(u.id));
          const modalReservedAthletes = isGuardianNoneMember
            ? getReservedGuardianAthletes(selectedEventModal)
            : [];
          const rosterForStaff = allKnownUsers
            .filter((u) => u.status !== 'suspended' || bookedIds.has(u.id))
            .filter((u) => {
              if (!attendanceSearch.trim()) return true;
              const q = attendanceSearch.toLowerCase();
              return (
                u.name.toLowerCase().includes(q) ||
                u.email.toLowerCase().includes(q) ||
                u.belt.toLowerCase().includes(q)
              );
            })
            .sort((a, b) => {
              const aBooked = bookedIds.has(a.id) ? 0 : 1;
              const bBooked = bookedIds.has(b.id) ? 0 : 1;
              if (aBooked !== bBooked) return aBooked - bBooked;
              return a.name.localeCompare(b.name);
            });

          return (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-xl w-full p-6 relative shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteClass(false);
                    setSelectedEventRef(null);
                  }}
                  className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>

                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-red-600/15 text-red-400 border border-red-600/30">
                      {selectedEventModal.type} · {selectedEventModal.day} · {dateKey}
                    </span>
                    {selectedEventModal.googleEventId ? (
                      <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1">
                        <Globe className="w-3 h-3" />
                        <span>Synced to Google Calendar</span>
                      </span>
                    ) : (
                      <span className="text-[10px] font-mono text-zinc-500 flex items-center gap-1">
                        <Calendar className="w-3 h-3" />
                        <span>Not yet synced to Google Calendar</span>
                      </span>
                    )}
                  </div>
                  <h2 className="text-xl font-black uppercase tracking-wide text-white">
                    {selectedEventModal.title}
                  </h2>
                </div>

                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2 text-xs font-mono text-zinc-300">
                  <div className="flex items-center gap-2">
                    <Clock className="w-4 h-4 text-red-500 shrink-0" />
                    <span>{selectedEventModal.time}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <User className="w-4 h-4 text-blue-400 shrink-0" />
                    <span>Instructor: {selectedEventModal.instructor}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>Location: {selectedEventModal.mats}</span>
                  </div>
                </div>

                {/* Technique Covered Box */}
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-white">
                      <BookOpen className="w-4 h-4 text-blue-400" />
                      <span>Techniques Taught</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5 items-center justify-end">
                      {selectedEventModal.techniqueTitle && (
                        <span className="px-2.5 py-0.5 rounded bg-blue-600/20 border border-blue-500/30 text-blue-300 text-xs font-bold">
                          {selectedEventModal.techniqueTitle}
                        </span>
                      )}
                      {selectedEventModal.techniqueTitle2 && (
                        <span className="px-2.5 py-0.5 rounded bg-purple-600/20 border border-purple-500/30 text-purple-300 text-xs font-bold">
                          {selectedEventModal.techniqueTitle2}
                        </span>
                      )}
                    </div>
                  </div>

                  {!selectedEventModal.techniqueTitle && !selectedEventModal.techniqueTitle2 && (
                    <p className="text-xs text-zinc-400 font-mono">
                      No curriculum technique assigned to this class yet.
                    </p>
                  )}

                  {isCoachOrAdmin && onUpdateClass && (
                    <div className="space-y-3 pt-1">
                      <CurriculumLessonDropdown
                        programId={selectedEventModal.curriculumProgramId || ''}
                        techniqueId={selectedEventModal.techniqueId || ''}
                        techniqueTitle={selectedEventModal.techniqueTitle || ''}
                        curriculumPrograms={curriculumPrograms}
                        label="Curriculum Technique Being Taught (Lesson 1)"
                        slotNumber={1}
                        onSelectProgram={async (progId) => {
                          await onUpdateClass(selectedEventModal.id, {
                            curriculumProgramId: progId,
                            techniqueId: '',
                            techniqueTitle: '',
                          });
                        }}
                        onSelectTechnique={async (techId, techTitle) => {
                          await onUpdateClass(selectedEventModal.id, {
                            techniqueId: techId,
                            techniqueTitle: techTitle,
                          });
                        }}
                      />

                      {(Boolean(selectedEventModal.techniqueId2 || selectedEventModal.curriculumProgramId2) || showEventSecondLesson) ? (
                        <CurriculumLessonDropdown
                          programId={selectedEventModal.curriculumProgramId2 || selectedEventModal.curriculumProgramId || ''}
                          techniqueId={selectedEventModal.techniqueId2 || ''}
                          techniqueTitle={selectedEventModal.techniqueTitle2 || ''}
                          curriculumPrograms={curriculumPrograms}
                          label="Curriculum Technique Being Taught (Second Lesson)"
                          slotNumber={2}
                          onRemoveSlot={async () => {
                            await onUpdateClass(selectedEventModal.id, {
                              curriculumProgramId2: '',
                              techniqueId2: '',
                              techniqueTitle2: '',
                            });
                            setShowEventSecondLesson(false);
                          }}
                          onSelectProgram={async (progId) => {
                            await onUpdateClass(selectedEventModal.id, {
                              curriculumProgramId2: progId,
                              techniqueId2: '',
                              techniqueTitle2: '',
                            });
                          }}
                          onSelectTechnique={async (techId, techTitle) => {
                            await onUpdateClass(selectedEventModal.id, {
                              techniqueId2: techId,
                              techniqueTitle2: techTitle,
                            });
                          }}
                        />
                      ) : (
                        <div className="flex justify-start">
                          <button
                            type="button"
                            onClick={() => setShowEventSecondLesson(true)}
                            className="px-3 py-1.5 rounded-lg border border-dashed border-blue-500/50 hover:border-blue-400 bg-blue-950/20 hover:bg-blue-900/30 text-blue-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-colors"
                          >
                            <span>+ Add Second Lesson</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Member Attendance Status Badge (non-staff view) */}
                {!isCoachOrAdmin && currentUserAttended && (
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>
                      You were marked Attended on {dateKey}
                      {[selectedEventModal.techniqueTitle, selectedEventModal.techniqueTitle2].filter(Boolean).length > 0
                        ? ` — ${[selectedEventModal.techniqueTitle, selectedEventModal.techniqueTitle2].filter(Boolean).map((t) => `"${t}"`).join(' & ')} checked off on your Curriculum.`
                        : '.'}
                    </span>
                  </div>
                )}

                {attendanceNotice && (
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold">
                    {attendanceNotice}
                  </div>
                )}

                {/* Staff Attendance Roster Check-Off OR Member Attendee List */}
                {isCoachOrAdmin ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-2">
                        <Users className="w-4 h-4 text-red-500" />
                        <span>
                          Attendance Check-Off ({attendedIds.size} Attended ·{' '}
                          {selectedEventModal.bookedCount}/{selectedEventModal.capacity} Reserved)
                        </span>
                      </div>
                      <input
                        type="date"
                        value={dateKey}
                        onChange={(e) =>
                          setSelectedEventRef({
                            classId: selectedEventModal.id,
                            dateKey: e.target.value,
                          })
                        }
                        className="bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1 text-[11px] font-mono text-zinc-200"
                      />
                    </div>

                    {selectedEventModal.techniqueTitle ? (
                      <p className="text-[11px] text-blue-300/90 font-mono">
                        Checking an athlete Attended awards +1 check mark to{' '}
                        <strong>{selectedEventModal.techniqueTitle}</strong> on that athlete&apos;s
                        Curriculum only.
                      </p>
                    ) : (
                      <p className="text-[11px] text-amber-400/90 font-mono">
                        Tip: Pick a Technique Taught above before marking attendance so attended
                        athletes get checked off automatically.
                      </p>
                    )}

                    {/* Above: Reserved Students Dropdown with Admin/Coach Remove */}
                    <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                      <div className="text-xs font-black uppercase tracking-wider text-zinc-200 flex items-center justify-between">
                        <span className="flex items-center gap-2">
                          <Users className="w-3.5 h-3.5 text-emerald-400" />
                          <span>Reserved Students ({bookedUsers.length})</span>
                        </span>
                        {bookedUsers.length > 0 && (
                          <span className="text-[10px] font-mono text-emerald-400">
                            Select &amp; remove reservation
                          </span>
                        )}
                      </div>
                      {bookedUsers.length > 0 ? (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <select
                              id="reserved-student-remove-select"
                              defaultValue=""
                              disabled={!onSaveAthleteBookings}
                              className="flex-1 bg-zinc-900 border border-zinc-700 rounded-xl px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-red-600 disabled:opacity-50"
                            >
                              <option value="" disabled>
                                Select reserved student to remove...
                              </option>
                              {bookedUsers.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} ({!isNoBeltRankUser(u) ? `${u.belt} Belt` : 'No Belt'})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!onSaveAthleteBookings}
                              onClick={async () => {
                                const sel = document.getElementById('reserved-student-remove-select') as HTMLSelectElement;
                                const targetId = sel?.value;
                                if (!targetId || !onSaveAthleteBookings) return;
                                const targetAth = bookedUsers.find((u) => u.id === targetId);
                                setReservationBusyUserId(targetId);
                                try {
                                  await onSaveAthleteBookings(selectedEventModal, [], [targetId]);
                                  setAttendanceNotice(
                                    `Removed ${targetAth?.name || 'student'}'s reservation from ${selectedEventModal.title}.`
                                  );
                                  if (sel) sel.value = '';
                                } finally {
                                  setReservationBusyUserId(null);
                                }
                              }}
                              className="px-3.5 py-2 rounded-xl bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/40 text-xs font-black uppercase tracking-wider transition-colors shrink-0 disabled:opacity-50"
                            >
                              Remove Reservation
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-zinc-500 font-mono">
                          No mat reservations for this session yet.
                        </div>
                      )}
                    </div>

                    {/* Athlete Roster & Check-Off Dropdown */}
                    <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-3">
                      <details className="group">
                        <summary className="text-xs font-black uppercase tracking-wider text-white cursor-pointer select-none flex items-center justify-between py-1">
                          <span className="flex items-center gap-2">
                            <Users className="w-3.5 h-3.5 text-blue-400" />
                            <span>Athlete Roster &amp; Check-Off Dropdown ({rosterForStaff.length})</span>
                          </span>
                          <span className="text-[10px] font-mono text-zinc-400 group-open:rotate-180 transition-transform">
                            ▼
                          </span>
                        </summary>

                        <div className="pt-3 space-y-2.5">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5" />
                            <input
                              type="text"
                              placeholder="Search athletes by name, email, belt..."
                              value={attendanceSearch}
                              onChange={(e) => setAttendanceSearch(e.target.value)}
                              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                            />
                          </div>

                          <div className="max-h-56 overflow-y-auto space-y-2 pr-1">
                            {rosterForStaff.map((athlete) => {
                              const isAttended = attendedIds.has(athlete.id);
                              const isBooked = bookedIds.has(athlete.id);
                              const marks = selectedEventModal.techniqueId
                                ? athlete.techniqueProgress?.[selectedEventModal.techniqueId] || 0
                                : 0;
                              const marks2 = selectedEventModal.techniqueId2
                                ? athlete.techniqueProgress?.[selectedEventModal.techniqueId2] || 0
                                : 0;
                              const busy = attendanceBusyUserId === athlete.id;

                              return (
                                <div
                                  key={athlete.id}
                                  className={`flex items-center justify-between text-xs py-2 px-2.5 rounded-lg border ${
                                    isAttended
                                      ? 'bg-emerald-500/10 border-emerald-500/40'
                                      : 'bg-zinc-900 border-zinc-800'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <img
                                      src={athlete.avatarUrl}
                                      alt={athlete.name}
                                      className="w-7 h-7 rounded-full object-cover shrink-0"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-bold text-white truncate">
                                          {athlete.name}
                                        </span>
                                        {isBooked && (
                                          <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                                            Reserved
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10px] font-mono text-zinc-400 truncate">
                                        {!isNoBeltRankUser(athlete) ? `${athlete.belt} Belt` : 'No Belt Rank'}
                                        {selectedEventModal.techniqueId
                                          ? ` · L1 Marks: ${marks}/3`
                                          : ''}
                                        {selectedEventModal.techniqueId2
                                          ? ` · L2 Marks: ${marks2}/3`
                                          : ''}
                                      </div>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {(currentUser.role === 'admin' || currentUser.role === 'coach') && isBooked && onSaveAthleteBookings && (
                                      <button
                                        type="button"
                                        disabled={busy || reservationBusyUserId === athlete.id}
                                        onClick={async () => {
                                          setReservationBusyUserId(athlete.id);
                                          try {
                                            await onSaveAthleteBookings(
                                              selectedEventModal,
                                              [],
                                              [athlete.id]
                                            );
                                            setAttendanceNotice(
                                              `Removed ${athlete.name}'s reservation from ${selectedEventModal.title}.`
                                            );
                                          } finally {
                                            setReservationBusyUserId(null);
                                          }
                                        }}
                                        className="px-2 py-1 rounded-lg text-[11px] font-bold bg-zinc-900 hover:bg-red-600/20 text-red-400 hover:text-red-300 border border-red-500/35 flex items-center gap-1 transition-colors disabled:opacity-50"
                                        title="Remove athlete from class reservation"
                                      >
                                        <X className="w-3 h-3" />
                                        <span>
                                          {reservationBusyUserId === athlete.id
                                            ? 'Removing...'
                                            : 'Remove'}
                                        </span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={
                                        busy ||
                                        reservationBusyUserId === athlete.id ||
                                        !onMarkClassAttendance
                                      }
                                      onClick={async () => {
                                        if (!onMarkClassAttendance) return;
                                        setAttendanceBusyUserId(athlete.id);
                                        try {
                                          await onMarkClassAttendance({
                                            classSession: selectedEventModal,
                                            dateKey,
                                            athleteId: athlete.id,
                                            attended: !isAttended,
                                            techniqueId: selectedEventModal.techniqueId,
                                          });
                                          const titles = [
                                            selectedEventModal.techniqueTitle,
                                            selectedEventModal.techniqueTitle2,
                                          ].filter(Boolean);
                                          setAttendanceNotice(
                                            !isAttended
                                              ? `Marked ${athlete.name} attended${
                                                  titles.length > 0
                                                    ? ` — checked off ${titles.map((t) => `"${t}"`).join(' & ')} on their Curriculum.`
                                                    : '.'
                                                }`
                                              : `Unmarked ${athlete.name} attendance for ${dateKey}.`
                                          );
                                        } finally {
                                          setAttendanceBusyUserId(null);
                                        }
                                      }}
                                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider flex items-center gap-1 shrink-0 transition-colors ${
                                        isAttended
                                          ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400'
                                          : 'bg-zinc-800 hover:bg-red-600 text-zinc-200 hover:text-white border border-zinc-700'
                                      }`}
                                    >
                                      <Check className="w-3 h-3" />
                                      <span>
                                        {busy ? 'Saving...' : isAttended ? 'Attended' : 'Mark Attended'}
                                      </span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                            {rosterForStaff.length === 0 && (
                              <div className="text-center py-6 text-xs text-zinc-500 font-mono">
                                No matching athletes found.
                              </div>
                            )}
                          </div>
                        </div>
                      </details>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-red-500" />
                      <span>
                        Mat Reservations ({selectedEventModal.bookedCount} /{' '}
                        {selectedEventModal.capacity})
                      </span>
                    </div>
                    {bookedUsers.length > 0 && (
                      <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3 max-h-40 overflow-y-auto space-y-1.5">
                        {bookedUsers.map((usr) => (
                          <div
                            key={usr.id}
                            className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-zinc-900 border border-zinc-800"
                          >
                            <span className="font-bold text-white">{usr.name}</span>
                            {!isNoBeltRankUser(usr) && (
                              <span className="text-[10px] font-mono text-amber-400">
                                {usr.belt} Belt
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {confirmDeleteClass && isCoachOrAdmin && onDeleteClass ? (
                  <div className="p-4 rounded-xl bg-red-950/30 border border-red-600/40 space-y-3">
                    <div className="text-xs font-bold text-red-200">
                      Delete &ldquo;{selectedEventModal.title}&rdquo; ({selectedEventModal.day} ·{' '}
                      {selectedEventModal.time}) from the academy schedule?
                    </div>
                    {selectedEventModal.googleEventId && (
                      <div className="text-[11px] text-zinc-300 space-y-1.5">
                        {calendarToken ? (
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={alsoDeleteGoogleEvent}
                              onChange={(e) => setAlsoDeleteGoogleEvent(e.target.checked)}
                              className="rounded border-zinc-700 bg-zinc-900 text-red-600"
                            />
                            <span>
                              Also delete linked event from Google Calendar ({targetCalendarId})
                            </span>
                          </label>
                        ) : (
                          <p className="text-amber-300/90 font-mono">
                            This class has a linked Google Calendar event, but Google Calendar is not
                            connected in this session. Connect via &ldquo;Sync Google Calendar&rdquo;
                            first if you want it removed from Google Calendar automatically.
                          </p>
                        )}
                      </div>
                    )}
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={deletingClassBusy}
                        onClick={() => setConfirmDeleteClass(false)}
                        className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingClassBusy}
                        onClick={async () => {
                          setDeletingClassBusy(true);
                          try {
                            if (
                              alsoDeleteGoogleEvent &&
                              calendarToken &&
                              selectedEventModal.googleEventId
                            ) {
                              await deleteClassFromGoogleCalendar({
                                accessToken: calendarToken,
                                calendarId: targetCalendarId,
                                googleEventId: selectedEventModal.googleEventId,
                              });
                            }
                            await onDeleteClass(selectedEventModal.id);
                            setConfirmDeleteClass(false);
                            setSelectedEventRef(null);
                          } finally {
                            setDeletingClassBusy(false);
                          }
                        }}
                        className="px-4 py-2 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>{deletingClassBusy ? 'Deleting...' : 'Confirm Delete'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-800">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          handleAttemptBooking(selectedEventModal);
                        }}
                        className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-1.5 ${
                          isGuardianNoneMember
                            ? modalReservedAthletes.length > 0
                              ? 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40'
                              : 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/30'
                            : selectedEventModal.isBooked
                            ? 'bg-zinc-800 hover:bg-zinc-700 text-red-400 border border-zinc-700'
                            : 'bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/30'
                        }`}
                      >
                        {isGuardianNoneMember ? (
                          modalReservedAthletes.length > 0 ? (
                            <>
                              <Check className="w-4 h-4 text-emerald-400" />
                              <span>Manage Reservations ({modalReservedAthletes.length})</span>
                            </>
                          ) : (
                            <>
                              <Plus className="w-4 h-4" />
                              <span>Reserve Class</span>
                            </>
                          )
                        ) : selectedEventModal.isBooked ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-400" />
                            <span>Cancel Reservation</span>
                          </>
                        ) : (
                          <>
                            <Plus className="w-4 h-4" />
                            <span>Reserve My Mat</span>
                          </>
                        )}
                      </button>

                      {isCoachOrAdmin && onDeleteClass && (
                        <button
                          type="button"
                          onClick={() => {
                            setAlsoDeleteGoogleEvent(true);
                            setConfirmDeleteClass(true);
                          }}
                          className="px-4 py-2.5 bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-600/40 text-xs font-black uppercase tracking-wider rounded-xl transition-colors"
                        >
                          Delete Class
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteClass(false);
                        setSelectedEventRef(null);
                      }}
                      className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
                    >
                      Close
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })()}

      {/* Host New Class Modal (Coach/Admin) */}
      {isHostClassOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-6 relative shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsHostClassOpen(false)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
            <div>
              <h2 className="text-lg font-black uppercase tracking-wide text-white">
                Host Class Session
              </h2>
              <p className="text-xs text-zinc-400">
                Schedule a class and select the curriculum technique covered so athlete attendance
                checks it off automatically.
              </p>
            </div>

            <form onSubmit={handleHostClassSubmit} className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Class Title
                </label>
                <select
                  value={hostTitle}
                  onChange={(e) => setHostTitle(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-red-600"
                >
                  <option value="Fundamental Combatives">Fundamental Combatives</option>
                  <option value="Advanced Jiu-Jitsu">Advanced Jiu-Jitsu</option>
                  <option value="Special Event">Special Event</option>
                  <option value="Open Mat">Open Mat</option>
                  <option value="Consultation">Consultation</option>
                  <option value="Private Session">Private Session</option>
                </select>
              </div>

              {hostTitle === 'Special Event' && (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-400 mb-1">
                    Special Event Attendance Charge ($ USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    placeholder="e.g. 25"
                    value={hostPrice}
                    onChange={(e) => setHostPrice(e.target.value)}
                    className="w-full bg-zinc-950 border border-amber-500/40 rounded-xl px-3 py-2 text-xs text-amber-300 font-mono focus:outline-none focus:border-amber-500"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Class Date (Required)
                  </label>
                  <input
                    type="date"
                    required
                    value={hostDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setHostDate(val);
                      if (val) setHostDay(getWeekdayNameFromDateStr(val));
                    }}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-mono focus:border-red-600 focus:outline-none"
                  />
                  <span className="text-[10px] text-zinc-500 mt-1 block">
                    Scheduled for this date only (no weekly recurring)
                  </span>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Weekday (Auto from date)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={hostDay}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-300 font-mono disabled:opacity-75"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Class Type
                  </label>
                  <select
                    value={hostType}
                    onChange={(e) => setHostType(e.target.value as ClassSession['type'])}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white"
                  >
                    <option value="Gi">Gi</option>
                    <option value="No-Gi">No-Gi</option>
                    <option value="Mixed">Mixed</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Time (Click to Select)
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsHostTimePickerOpen(true)}
                    className="w-full bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-mono flex items-center justify-between transition-colors text-left"
                  >
                    <span className="truncate font-bold">{hostTime}</span>
                    <Clock className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  </button>
                </div>
              </div>

              {isHostTimePickerOpen && (
                <TimePickerWheel
                  value={hostTime}
                  onChange={(newTime) => setHostTime(newTime)}
                  onClose={() => setIsHostTimePickerOpen(false)}
                />
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Instructor
                  </label>
                  <input
                    type="text"
                    value={hostInstructor}
                    onChange={(e) => setHostInstructor(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                    Capacity
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={hostCapacity}
                    onChange={(e) => setHostCapacity(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white font-mono"
                  />
                </div>
              </div>

              <CurriculumLessonDropdown
                programId={hostProgramId}
                techniqueId={hostTechniqueId}
                techniqueTitle={hostTechniqueTitle}
                curriculumPrograms={curriculumPrograms}
                onSelectProgram={(pId) => {
                  setHostProgramId(pId);
                  setHostTechniqueId('');
                  setHostTechniqueTitle('');
                }}
                onSelectTechnique={(tId, tTitle) => {
                  setHostTechniqueId(tId);
                  setHostTechniqueTitle(tTitle);
                }}
                label="Curriculum Technique Being Taught"
                slotNumber={1}
              />

              {showHostSecondLesson && (
                <CurriculumLessonDropdown
                  programId={hostProgramId2}
                  techniqueId={hostTechniqueId2}
                  techniqueTitle={hostTechniqueTitle2}
                  curriculumPrograms={curriculumPrograms}
                  onSelectProgram={(pId) => {
                    setHostProgramId2(pId);
                    setHostTechniqueId2('');
                    setHostTechniqueTitle2('');
                  }}
                  onSelectTechnique={(tId, tTitle) => {
                    setHostTechniqueId2(tId);
                    setHostTechniqueTitle2(tTitle);
                  }}
                  label="Curriculum Technique Being Taught (Second Lesson)"
                  slotNumber={2}
                  onRemoveSlot={() => {
                    setShowHostSecondLesson(false);
                    setHostProgramId2('');
                    setHostTechniqueId2('');
                    setHostTechniqueTitle2('');
                  }}
                />
              )}

              <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowHostSecondLesson((prev) => {
                      const next = !prev;
                      if (!next) {
                        setHostProgramId2('');
                        setHostTechniqueId2('');
                        setHostTechniqueTitle2('');
                      } else if (!hostProgramId2 && hostProgramId) {
                        setHostProgramId2(hostProgramId);
                      }
                      return next;
                    });
                  }}
                  className="px-3.5 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-blue-500/40 text-blue-300 hover:text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-blue-400" />
                  <span>{showHostSecondLesson ? '— Remove Second Lesson' : '+ Add Second Lesson'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsHostClassOpen(false)}
                    className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white uppercase"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={hostBusy}
                    className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white uppercase shadow-lg shadow-red-600/30 disabled:opacity-50"
                  >
                    {hostBusy ? 'Creating...' : 'Host Class'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Warning Modal: Punch Card 5th Session Attempt */}
      {punchCardLimitModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-amber-500/50 rounded-2xl max-w-md w-full p-6 relative shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black uppercase tracking-wide text-white">
                  Maximum Sessions Attended (4/4)
                </h3>
                <span className="text-xs font-mono text-cyan-400 font-bold">
                  {normalizedPunchCardType}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 leading-relaxed space-y-2">
              <p>
                You have attended the maximum amount of sessions (<strong>4 of 4</strong>)
                authorized for your monthly punch card.
              </p>
              <p className="text-zinc-400">
                The punch card is authorized for 4 sessions per calendar month. To attend additional
                sessions this month, please contact academy administration to purchase additional
                sessions or upgrade your plan.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setPunchCardLimitModalOpen(false)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white uppercase tracking-wider transition-colors"
              >
                Close
              </button>
              <a
                href="mailto:wtxcombatives@gmail.com?subject=Additional%20Punch%20Card%20Sessions%20Request"
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white uppercase tracking-wider text-center transition-colors shadow"
              >
                Contact Admin
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Warning Modal: 7-Day Trial Expired */}
      {trialExpiredModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-red-600/50 rounded-2xl max-w-md w-full p-6 relative shadow-2xl space-y-4 animate-scaleUp">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-red-600/20 border border-red-600/40 flex items-center justify-center text-red-500 shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-black uppercase tracking-wide text-white">
                  7-Day Free Trial Ended
                </h3>
                <span className="text-xs font-mono text-zinc-400">Membership Required</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 leading-relaxed space-y-2">
              <p>
                Your 7-day free trial period has concluded. To continue booking mat sessions,
                please choose a membership plan from our store or speak with academy staff.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2 pt-2 border-t border-zinc-800">
              <button
                type="button"
                onClick={() => setTrialExpiredModalOpen(false)}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white uppercase tracking-wider transition-colors"
              >
                Cancel
              </button>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => {
                    setTrialExpiredModalOpen(false);
                    onNavigateTab('membership-store');
                  }}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white uppercase tracking-wider text-center transition-colors shadow"
                >
                  View Memberships
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Google Calendar Sync & Verification Modal */}
      {isSyncModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 relative shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setIsSyncModalOpen(false)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3 pr-8">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-black uppercase tracking-wide text-white">
                  Google Calendar Link &amp; Sync
                </h2>
                <p className="text-xs text-zinc-400">
                  Verify your Google account access, link the academy Calendar ID, and sync scheduled classes.
                </p>
              </div>
            </div>

            {calendarError && (
              <div className="p-3 rounded-xl bg-red-600/15 border border-red-500/40 text-red-200 text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{calendarError}</span>
              </div>
            )}

            {calendarNotice && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>{calendarNotice}</span>
              </div>
            )}

            {/* Step 1: Google Account Connection */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-bold">
                    1. Google Account Authorization
                  </div>
                  <div className="text-xs text-zinc-200 mt-0.5">
                    {calendarToken ? (
                      <span className="text-emerald-400 font-bold">
                        Connected{calendarEmail ? ` as ${calendarEmail}` : ' for this session'}
                      </span>
                    ) : (
                      <span>
                        Sign in with the Google account that owns or has &ldquo;Make changes to events&rdquo; access on your academy calendar.
                      </span>
                    )}
                  </div>
                </div>

                {!calendarToken ? (
                  <button
                    type="button"
                    disabled={isConnectingCalendar}
                    onClick={handleConnectGoogleCalendar}
                    className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white hover:bg-zinc-100 text-zinc-800 text-xs font-semibold border border-zinc-300 shadow-sm transition-colors disabled:opacity-60"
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
                    <span>{isConnectingCalendar ? 'Connecting...' : 'Sign in with Google'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isConnectingCalendar}
                    onClick={handleConnectGoogleCalendar}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold border border-zinc-700"
                  >
                    Switch Google Account
                  </button>
                )}
              </div>
            </div>

            {/* Step 2: Target Calendar ID & Verification */}
            <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3 text-xs">
              <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-bold">
                2. Target Google Calendar ID &amp; Verification
              </div>

              {availableCalendars.length > 0 && (
                <div>
                  <label className="block text-[10px] font-mono text-zinc-400 mb-1">
                    Pick from your Google Calendars
                  </label>
                  <select
                    value={
                      availableCalendars.some((c) => c.id === calendarIdInput.trim())
                        ? calendarIdInput.trim()
                        : ''
                    }
                    onChange={(e) => {
                      if (e.target.value) setCalendarIdInput(e.target.value);
                    }}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white"
                  >
                    <option value="">-- Custom / Other Calendar ID --</option>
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
                <label className="block text-[10px] font-mono text-zinc-400 mb-1">
                  Google Calendar ID (from Google Calendar &rarr; Settings &rarr; Integrate calendar)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={calendarIdInput}
                    onChange={(e) => setCalendarIdInput(e.target.value)}
                    placeholder="...@group.calendar.google.com or primary"
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs font-mono text-emerald-300 focus:outline-none focus:border-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={!calendarToken || isVerifyingCalendar}
                    onClick={handleVerifyAndSaveCalendarId}
                    className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold border border-zinc-700 disabled:opacity-50 shrink-0 inline-flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>{isVerifyingCalendar ? 'Verifying...' : 'Verify & Save ID'}</span>
                  </button>
                </div>
              </div>

              {calendarVerification && (
                <div
                  className={`p-3 rounded-lg border text-[11px] font-mono ${
                    calendarVerification.linked && calendarVerification.writable
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                      : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                  }`}
                >
                  {calendarVerification.linked ? (
                    <div className="space-y-0.5">
                      <div className="font-bold">
                        Linked: {calendarVerification.summary} ({calendarVerification.accessRole})
                      </div>
                      {calendarVerification.timeZone && (
                        <div className="text-zinc-400">Time zone: {calendarVerification.timeZone}</div>
                      )}
                      {calendarVerification.error && (
                        <div className="text-amber-300 mt-1">{calendarVerification.error}</div>
                      )}
                    </div>
                  ) : (
                    <div>{calendarVerification.error}</div>
                  )}
                </div>
              )}
            </div>

            {/* Step 3: Live Upcoming Google Calendar Events Preview */}
            {calendarVerification?.linked && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-400 font-bold">
                    3. Upcoming Events on Linked Google Calendar ({upcomingGoogleEvents.length})
                  </div>
                </div>
                {upcomingGoogleEvents.length > 0 ? (
                  <div className="max-h-36 overflow-y-auto space-y-1.5">
                    {upcomingGoogleEvents.slice(0, 8).map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-white truncate">{ev.summary}</div>
                          <div className="text-[10px] font-mono text-zinc-400">
                            {ev.start?.dateTime
                              ? new Date(ev.start.dateTime).toLocaleString([], {
                                  month: 'short',
                                  day: 'numeric',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                })
                              : ev.start?.date || ''}
                          </div>
                        </div>
                        {ev.htmlLink && (
                          <a
                            href={ev.htmlLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-zinc-400 hover:text-white shrink-0"
                            title="Open in Google Calendar"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-zinc-500 font-mono">
                    No upcoming events found on this Google Calendar yet. Use Sync below to publish your academy classes.
                  </p>
                )}
              </div>
            )}

            {/* Explicit Confirmation Step Before Writing Events */}
            {syncConfirmOpen ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-3">
                <div className="text-xs font-black uppercase tracking-wide text-amber-200">
                  Confirm Sync to Google Calendar
                </div>
                <p className="text-xs text-zinc-200 leading-relaxed">
                  You are about to sync <strong>{classes.length}</strong> class session(s) to{' '}
                  <strong className="text-white">
                    {calendarVerification?.summary || targetCalendarId}
                  </strong>{' '}
                  ({classes.filter((c) => !c.googleEventId).length} new event(s) to create,{' '}
                  {classes.filter((c) => Boolean(c.googleEventId)).length} existing event(s) to update).
                </p>
                <p className="text-[11px] font-mono text-zinc-400">
                  Includes class title, time/weekly recurrence, instructor, mat room, technique taught, and registered athletes. Attendance check-offs (&ldquo;Mark Attended&rdquo;) are excluded and never trigger notifications.
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSyncConfirmOpen(false)}
                    className="px-4 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmSyncClasses}
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-black uppercase tracking-wider text-white"
                  >
                    Confirm &amp; Sync Now
                  </button>
                </div>
              </div>
            ) : (
              <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={
                    !calendarToken ||
                    !calendarVerification?.writable ||
                    syncingProgress !== null ||
                    classes.length === 0
                  }
                  onClick={() => setSyncConfirmOpen(true)}
                  className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider border border-zinc-700 transition-colors flex items-center gap-2 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-emerald-400 ${
                      syncingProgress ? 'animate-spin' : ''
                    }`}
                  />
                  <span>
                    {syncingProgress
                      ? `Syncing ${syncingProgress.current}/${syncingProgress.total}...`
                      : 'Sync Schedule to Google Calendar'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsSyncModalOpen(false)}
                  className="px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors shadow"
                >
                  Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <GuardianClassReservationModal
        isOpen={Boolean(guardianBookingClassId)}
        classSession={
          guardianBookingClassId
            ? classes.find((c) => c.id === guardianBookingClassId) || null
            : null
        }
        athletes={guardianAthletes}
        allClasses={classes}
        onClose={() => setGuardianBookingClassId(null)}
        onNavigateTab={onNavigateTab}
        onConfirm={async (selectedAthleteIds, candidateAthleteIds) => {
          const targetCls = guardianBookingClassId
            ? classes.find((c) => c.id === guardianBookingClassId) || null
            : null;
          if (!targetCls) return;
          if (onSaveAthleteBookings) {
            await onSaveAthleteBookings(targetCls, selectedAthleteIds, candidateAthleteIds);
          }
        }}
      />
    </div>
  );
};
