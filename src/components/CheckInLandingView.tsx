import React, { useEffect, useState } from 'react';
import { ClassSession, UserProfile } from '../types';
import {
  Clock,
  MapPin,
  User,
  Check,
  CheckCircle2,
  AlertTriangle,
  LogIn,
  Award,
} from 'lucide-react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../firebase';

interface CheckInLandingViewProps {
  currentUser: UserProfile | null;
  classes: ClassSession[];
  onMarkAttendance: (params: {
    classSession: ClassSession;
    dateKey: string;
    athleteId: string;
    attended: boolean;
    techniqueId?: string;
  }) => Promise<any>;
  onNavigateTab: (tab: string) => void;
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

function parseTime12hToMinutes(timeStr: string): number | null {
  const firstPart = timeStr.split(/[-–]/)[0]?.trim() || '';
  const m = firstPart.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!m) return null;
  let hour = parseInt(m[1], 10);
  const minute = parseInt(m[2] || '0', 10);
  const mer = (m[3] || '').toUpperCase();
  if (mer === 'PM' && hour < 12) hour += 12;
  if (mer === 'AM' && hour === 12) hour = 0;
  return hour * 60 + minute;
}

function formatMinutes12h(totalMins: number): string {
  const normalized = ((totalMins % (24 * 60)) + 24 * 60) % (24 * 60);
  const h24 = Math.floor(normalized / 60);
  const mins = normalized % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

function formatCheckInErrorMessage(err: any): string {
  const raw = String(err?.message || 'Failed to record check-in. Please try again.');
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission')) {
        return 'Permission denied while saving check-in. Please sign out and sign back in, or ask a coach to check you in.';
      }
      if (parsed.error.toLowerCase().includes('offline')) {
        return 'Database connection is offline. Please verify your internet connection and Firebase setup.';
      }
      return parsed.error;
    }
  } catch {
    // not JSON
  }
  return raw;
}

export const CheckInLandingView: React.FC<CheckInLandingViewProps> = ({
  currentUser,
  classes,
  onMarkAttendance,
  onNavigateTab,
}) => {
  const [loggingIn, setLoggingIn] = useState(false);
  const [selectedClassId, setSelectedClassId] = useState<string | null>(null);
  const [checkInBusyClassId, setCheckInBusyClassId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowDate(new Date());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const todayDateKey = formatLocalDateKey(nowDate);
  const todayDayName = WEEKDAY_NAMES[nowDate.getDay()] || 'Monday';
  const nowTotalMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();

  // Filter classes scheduled for today (either matching classDate === todayDateKey or weekday === todayDayName)
  const todaysClasses = classes
    .filter((c) => {
      if (c.classDate) return c.classDate === todayDateKey;
      return c.day.toLowerCase() === todayDayName.toLowerCase();
    })
    .map((cls) => {
      const startMin = parseTime12hToMinutes(cls.time) ?? 18 * 60;
      const parts = cls.time.split(/[-–]/).map((p) => p.trim());
      const endMin = parts[1] ? parseTime12hToMinutes(parts[1]) ?? startMin + 75 : startMin + 75;
      return {
        cls,
        startMin,
        endMin: endMin < startMin ? endMin + 24 * 60 : endMin,
      };
    })
    .sort((a, b) => a.startMin - b.startMin);

  const selectedEntry = todaysClasses.find((entry) => entry.cls.id === selectedClassId) || null;

  const handleGoogleSignIn = async () => {
    setLoggingIn(true);
    setNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: any) {
      setNotice({ type: 'error', msg: err?.message || 'Google sign-in failed. Please try again.' });
    } finally {
      setLoggingIn(false);
    }
  };

  const handleCheckIn = async (cls: ClassSession, startMin: number, endMin: number) => {
    if (!currentUser) return;
    setCheckInBusyClassId(cls.id);
    setNotice(null);

    const allowedStartMin = startMin - 60;
    const allowedEndMin = endMin;

    if (nowTotalMinutes < allowedStartMin) {
      setNotice({
        type: 'error',
        msg: `Check-in for "${cls.title}" opens 1 hour before class starts (${formatMinutes12h(
          allowedStartMin
        )}).`,
      });
      setCheckInBusyClassId(null);
      return;
    }

    if (nowTotalMinutes > allowedEndMin) {
      setNotice({
        type: 'error',
        msg: `Check-in for "${cls.title}" has closed (class ended at ${formatMinutes12h(
          allowedEndMin
        )}).`,
      });
      setCheckInBusyClassId(null);
      return;
    }

    try {
      const alreadyAttended = (cls.attendanceByDate?.[todayDateKey] || []).includes(currentUser.id);
      await onMarkAttendance({
        classSession: cls,
        dateKey: todayDateKey,
        athleteId: currentUser.id,
        attended: !alreadyAttended,
        techniqueId: cls.techniqueId,
      });

      setNotice({
        type: 'success',
        msg: alreadyAttended
          ? `Removed check-in for "${cls.title}".`
          : `Checked in for "${cls.title}"! Attendance recorded.`,
      });
    } catch (err: any) {
      setNotice({ type: 'error', msg: formatCheckInErrorMessage(err) });
    } finally {
      setCheckInBusyClassId(null);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col items-center justify-start p-4 sm:p-8 font-sans">
      <div className="w-full max-w-xl space-y-6">
        {/* Academy Header */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl p-6 sm:p-8 text-center space-y-3 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1.5 bg-red-600" />
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-red-600/15 border border-red-600/30 text-red-500 mb-1">
            <Award className="w-6 h-6" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide text-white">
            WTX Combatives QR Check-In
          </h1>
          <p className="text-xs sm:text-sm font-mono text-zinc-400">
            {nowDate.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}
          </p>

          {currentUser ? (
            <div className="pt-2 flex items-center justify-center gap-2 text-xs font-mono text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>
                Signed in as <strong>{currentUser.name}</strong> ({currentUser.belt} Belt)
              </span>
            </div>
          ) : (
            <div className="pt-3">
              <button
                type="button"
                disabled={loggingIn}
                onClick={handleGoogleSignIn}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-white hover:bg-zinc-100 text-zinc-900 text-xs font-bold shadow-lg transition-colors disabled:opacity-60"
              >
                <LogIn className="w-4 h-4 text-red-600" />
                <span>{loggingIn ? 'Signing in...' : 'Sign In with Google to Check In'}</span>
              </button>
            </div>
          )}
        </div>

        {notice && (
          <div
            className={`p-4 rounded-2xl border text-xs font-bold flex items-start gap-3 shadow-lg ${
              notice.type === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-red-600/15 border-red-500/40 text-red-200'
            }`}
          >
            {notice.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            )}
            <span className="leading-relaxed">{notice.msg}</span>
          </div>
        )}

        {/* Today's Classes List */}
        <div className="space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-black uppercase tracking-wider text-zinc-400">
              Today&apos;s Classes ({todaysClasses.length})
            </h2>
            {todaysClasses.length > 0 && currentUser && (
              <span className="text-[11px] font-mono text-zinc-500">
                1. Tap a class &rarr; 2. Tap Check In
              </span>
            )}
          </div>

          {todaysClasses.length === 0 ? (
            <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-8 text-center space-y-3">
              <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-400">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="text-sm font-black uppercase tracking-wide text-amber-200">
                No classes available today
              </div>
              <p className="text-xs text-amber-200/80 font-mono">
                No classes are scheduled for {todayDayName}. Check the full schedule for upcoming sessions.
              </p>
              <button
                type="button"
                onClick={() => onNavigateTab('schedule')}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold"
              >
                View Full Schedule
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {todaysClasses.map(({ cls, startMin, endMin }) => {
                const attended = (cls.attendanceByDate?.[todayDateKey] || []).includes(
                  currentUser?.id || ''
                );
                const isSelected = selectedClassId === cls.id;
                const isBusy = checkInBusyClassId === cls.id;
                const allowedStartMin = startMin - 60;
                const isTooEarly = nowTotalMinutes < allowedStartMin;
                const isEnded = nowTotalMinutes > endMin;

                return (
                  <div
                    key={cls.id}
                    className={`rounded-2xl border transition-all shadow-sm overflow-hidden ${
                      attended
                        ? 'border-emerald-500/60 bg-emerald-950/15'
                        : isSelected
                        ? 'border-red-500 bg-zinc-900 ring-2 ring-red-500/30'
                        : isTooEarly || isEnded
                        ? 'border-zinc-800/70 bg-zinc-900/70 opacity-70'
                        : 'border-zinc-800 bg-zinc-900 hover:border-zinc-600'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedClassId((prev) => (prev === cls.id ? null : cls.id));
                        setNotice(null);
                      }}
                      className="w-full text-left p-5 sm:p-6 space-y-3.5 focus:outline-none"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-mono uppercase px-2.5 py-1 rounded bg-zinc-950 text-red-400 border border-zinc-800 font-bold">
                          {cls.type}
                        </span>
                        <span className="text-xs font-mono font-bold text-zinc-200 flex items-center gap-1.5">
                          <Clock className="w-4 h-4 text-red-500" />
                          <span>{cls.time}</span>
                        </span>
                      </div>

                      <div>
                        <h3 className="text-lg sm:text-xl font-black uppercase tracking-wide text-white">
                          {cls.title}
                        </h3>
                        {cls.techniqueTitle && (
                          <div className="text-xs font-mono text-blue-400 mt-1">
                            Technique: {cls.techniqueTitle}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-zinc-400 pt-1">
                        <div className="flex flex-wrap items-center gap-4">
                          <div className="flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-blue-400" />
                            <span>{cls.instructor}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{cls.mats}</span>
                          </div>
                        </div>
                        <span
                          className={`text-[11px] font-bold ${
                            attended
                              ? 'text-emerald-400'
                              : isTooEarly
                              ? 'text-amber-400'
                              : isEnded
                              ? 'text-zinc-500'
                              : 'text-emerald-400'
                          }`}
                        >
                          {attended
                            ? 'Attended Today'
                            : isTooEarly
                            ? `Opens at ${formatMinutes12h(allowedStartMin)}`
                            : isEnded
                            ? 'Class ended'
                            : isSelected
                            ? 'Selected'
                            : 'Tap to Select'}
                        </span>
                      </div>
                    </button>

                    {isSelected && (
                      <div className="px-5 pb-5 sm:px-6 sm:pb-6 pt-2 border-t border-zinc-800/80 bg-zinc-950/50">
                        {!currentUser ? (
                          <button
                            type="button"
                            disabled={loggingIn}
                            onClick={handleGoogleSignIn}
                            className="w-full py-4 px-6 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-black uppercase tracking-wider shadow-lg shadow-red-600/30 transition-colors"
                          >
                            {loggingIn ? 'Signing in...' : 'Sign In with Google to Check In'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy || (isTooEarly && !attended) || isEnded}
                            onClick={() => handleCheckIn(cls, startMin, endMin)}
                            className={`w-full py-4 px-6 rounded-xl text-sm font-black uppercase tracking-wider transition-all flex items-center justify-center gap-2.5 ${
                              attended
                                ? 'bg-emerald-500 text-zinc-950 hover:bg-emerald-400 shadow-lg shadow-emerald-500/20'
                                : isTooEarly || isEnded
                                ? 'bg-zinc-800 text-zinc-500 cursor-not-allowed border border-zinc-700'
                                : 'bg-red-600 hover:bg-red-500 text-white shadow-xl shadow-red-600/35'
                            }`}
                          >
                            <Check className="w-5 h-5" />
                            <span>
                              {isBusy
                                ? 'Checking In...'
                                : attended
                                ? 'Checked In! (Tap to Undo)'
                                : isTooEarly
                                ? `Opens at ${formatMinutes12h(allowedStartMin)}`
                                : isEnded
                                ? 'Check-In Closed (Class Ended)'
                                : 'Check In'}
                            </span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {todaysClasses.length > 0 && !selectedEntry && (
            <div className="bg-zinc-900/60 border border-dashed border-zinc-800 rounded-2xl p-4 text-center text-xs font-mono text-zinc-400">
              Tap any of today&apos;s classes above, then tap <strong className="text-white">Check In</strong>.
            </div>
          )}
        </div>

        {/* Return to Portal Footer */}
        <div className="pt-4 text-center">
          <button
            type="button"
            onClick={() => onNavigateTab('dashboard')}
            className="text-xs font-mono text-zinc-400 hover:text-white underline underline-offset-4"
          >
            &larr; Return to Full Member Portal
          </button>
        </div>
      </div>
    </div>
  );
};
