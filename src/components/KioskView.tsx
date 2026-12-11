import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Delete,
  Flame,
  KeyRound,
  RotateCcw,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import { ClassSession, KioskConfig, PortalConfig, UserProfile } from '../types';
import { DEFAULT_KIOSK_CONFIG, sanitizeSafeImageUrl } from '../services/firestoreSheets';
import {
  extractAthleteFirstName,
  formatKioskAthleteName,
  verifyKioskCode,
} from '../utils/kioskCode';

interface KioskViewProps {
  users: UserProfile[];
  classes: ClassSession[];
  portalConfig: PortalConfig;
  onKioskCheckIn: (params: {
    classSession: ClassSession;
    dateKey: string;
    athlete: UserProfile;
    athleteLabel: string;
  }) => Promise<void>;
  onExitKiosk: () => void;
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

function formatKioskErrorMessage(err: any): string {
  const raw = String(err?.message || 'Unable to complete kiosk check-in. Please try again.');
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.toLowerCase().includes('permission')) {
        return 'Permission denied while recording attendance. Ask staff to verify tablet sign-in.';
      }
      if (parsed.error.toLowerCase().includes('offline')) {
        return 'Connection is offline. Check Wi-Fi and try again.';
      }
      return parsed.error;
    }
  } catch {
    // plain text message
  }
  return raw;
}

interface ConfirmationState {
  athleteLabel: string;
  classTitle: string;
  classTime: string;
  dateLabel: string;
  checkedInAt: string;
}

export const KioskView: React.FC<KioskViewProps> = ({
  users,
  classes,
  portalConfig,
  onKioskCheckIn,
  onExitKiosk,
}) => {
  const [nowDate, setNowDate] = useState<Date>(() => new Date());
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [firstNameQuery, setFirstNameQuery] = useState('');
  const [nameMenuOpen, setNameMenuOpen] = useState(false);
  const [selectedAthleteId, setSelectedAthleteId] = useState<string>('');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [pinDigits, setPinDigits] = useState<string>('');
  const [pinPadOpen, setPinPadOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationState | null>(null);
  const [resetSecondsLeft, setResetSecondsLeft] = useState<number>(30);

  const kioskCfg: KioskConfig = useMemo(
    () => ({
      ...DEFAULT_KIOSK_CONFIG,
      ...(portalConfig.kioskConfig || {}),
    }),
    [portalConfig.kioskConfig]
  );

  const headerLogoUrl = useMemo(() => {
    const customLogo = sanitizeSafeImageUrl(kioskCfg.logoUrl || '');
    if (customLogo) return customLogo;
    return sanitizeSafeImageUrl(portalConfig.menuLogoUrl || '');
  }, [kioskCfg.logoUrl, portalConfig.menuLogoUrl]);

  // QR points directly to /checkin so students sign into today's classes only
  const checkInQrUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://wtxcombatives.com/checkin';
    return `${window.location.origin}/checkin`;
  }, []);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(checkInQrUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#09090b',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [checkInQrUrl]);

  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      setNowDate(new Date());
    }, 15000);
    return () => window.clearInterval(clockTimer);
  }, []);

  const resetKioskForm = () => {
    setConfirmation(null);
    setResetSecondsLeft(30);
    setFirstNameQuery('');
    setNameMenuOpen(false);
    setSelectedAthleteId('');
    setPinDigits('');
    setPinPadOpen(false);
    setErrorMsg(null);
  };

  useEffect(() => {
    if (!confirmation) return;
    setResetSecondsLeft(30);
    const interval = window.setInterval(() => {
      setResetSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          resetKioskForm();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [confirmation]);

  const todayDateKey = formatLocalDateKey(nowDate);
  const todayDayName = WEEKDAY_NAMES[nowDate.getDay()] || 'Monday';
  const nowTotalMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();

  const todaysClasses = useMemo(() => {
    return classes
      .filter((c) => {
        if (c.classDate) return c.classDate === todayDateKey;
        return c.day.toLowerCase() === todayDayName.toLowerCase();
      })
      .map((cls) => {
        const startMin = parseTime12hToMinutes(cls.time) ?? 18 * 60;
        const parts = cls.time.split(/[-–]/).map((p) => p.trim());
        const rawEndMin = parts[1] ? parseTime12hToMinutes(parts[1]) ?? startMin + 75 : startMin + 75;
        const endMin = rawEndMin < startMin ? rawEndMin + 24 * 60 : rawEndMin;
        const openMin = startMin - 60;
        const isOpen = nowTotalMinutes >= openMin && nowTotalMinutes <= endMin;
        const isTooEarly = nowTotalMinutes < openMin;
        const isEnded = nowTotalMinutes > endMin;
        return {
          cls,
          startMin,
          endMin,
          openMin,
          isOpen,
          isTooEarly,
          isEnded,
        };
      })
      .sort((a, b) => a.startMin - b.startMin);
  }, [classes, todayDateKey, todayDayName, nowTotalMinutes]);

  useEffect(() => {
    const current = todaysClasses.find((entry) => entry.cls.id === selectedClassId);
    if (current && current.isOpen) return;
    const firstOpen = todaysClasses.find((entry) => entry.isOpen);
    if (firstOpen) {
      setSelectedClassId(firstOpen.cls.id);
    } else if (!current && todaysClasses[0]) {
      setSelectedClassId(todaysClasses[0].cls.id);
    } else if (todaysClasses.length === 0) {
      setSelectedClassId('');
    }
  }, [todaysClasses, selectedClassId]);

  const activeAthletes = useMemo(() => {
    const query = firstNameQuery.trim().toLowerCase();
    return [...users]
      .filter((u) => u.status !== 'suspended')
      .filter((u) => {
        if (!query) return true;
        const first = extractAthleteFirstName(u).toLowerCase();
        const formatted = formatKioskAthleteName(u).toLowerCase();
        return first.startsWith(query) || first.includes(query) || formatted.includes(query);
      })
      .sort((a, b) => formatKioskAthleteName(a).localeCompare(formatKioskAthleteName(b)));
  }, [users, firstNameQuery]);

  const selectedAthlete = useMemo(() => {
    if (selectedAthleteId) {
      return users.find((u) => u.id === selectedAthleteId) || null;
    }
    const q = firstNameQuery.trim().toLowerCase();
    if (!q) return null;
    const nonSuspended = users.filter((u) => u.status !== 'suspended');
    const exactFirst = nonSuspended.filter(
      (u) => extractAthleteFirstName(u).toLowerCase() === q
    );
    if (exactFirst.length === 1) return exactFirst[0];
    if (activeAthletes.length === 1) return activeAthletes[0];
    return null;
  }, [users, selectedAthleteId, firstNameQuery, activeAthletes]);

  const selectedClassEntry = useMemo(
    () => todaysClasses.find((entry) => entry.cls.id === selectedClassId) || null,
    [todaysClasses, selectedClassId]
  );

  const isDuplicateCheckIn = Boolean(
    selectedAthlete &&
      selectedClassEntry &&
      (selectedClassEntry.cls.attendanceByDate?.[todayDateKey] || []).includes(selectedAthlete.id)
  );

  useEffect(() => {
    if (!pinPadOpen || pinDigits.length < 4) return;
    const t = window.setTimeout(() => {
      setPinPadOpen(false);
    }, 180);
    return () => window.clearTimeout(t);
  }, [pinPadOpen, pinDigits]);

  useEffect(() => {
    if (!pinPadOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        setErrorMsg(null);
        setPinDigits((prev) => (prev.length < 4 ? `${prev}${e.key}` : prev));
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        setErrorMsg(null);
        setPinDigits((prev) => prev.slice(0, -1));
      } else if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault();
        setPinPadOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pinPadOpen]);

  const handlePadDigit = (digit: string) => {
    if (submitting || confirmation) return;
    setErrorMsg(null);
    setPinDigits((prev) => (prev.length < 4 ? `${prev}${digit}` : prev));
  };

  const handlePadBackspace = () => {
    if (submitting || confirmation) return;
    setErrorMsg(null);
    setPinDigits((prev) => prev.slice(0, -1));
  };

  const handlePadClear = () => {
    if (submitting || confirmation) return;
    setErrorMsg(null);
    setPinDigits('');
  };

  const handleConfirmCheckIn = async () => {
    if (submitting || confirmation) return;
    setErrorMsg(null);

    if (todaysClasses.length === 0) {
      setErrorMsg(kioskCfg.noClassesWarning || DEFAULT_KIOSK_CONFIG.noClassesWarning);
      return;
    }

    if (!selectedAthlete) {
      setErrorMsg(
        firstNameQuery.trim() && activeAthletes.length > 1
          ? 'Multiple athletes match that name. Tap your name from the suggestions.'
          : 'Please enter your first name to match your profile.'
      );
      return;
    }

    if (!selectedClassEntry) {
      setErrorMsg('Please select a class from today’s schedule.');
      return;
    }

    if (!selectedClassEntry.isOpen) {
      setErrorMsg(
        selectedClassEntry.isTooEarly
          ? `Check-in for "${selectedClassEntry.cls.title}" opens at ${formatMinutes12h(
              selectedClassEntry.openMin
            )} (1 hour before class).`
          : `Check-in for "${selectedClassEntry.cls.title}" has closed for today.`
      );
      return;
    }

    if (isDuplicateCheckIn) {
      setErrorMsg(
        `${formatKioskAthleteName(selectedAthlete)} is already checked in for "${
          selectedClassEntry.cls.title
        }" today.`
      );
      return;
    }

    if (pinDigits.length !== 4) {
      setErrorMsg('Please tap the 4-Digit Kiosk Code field and enter your 4-digit PIN.');
      return;
    }

    if (!selectedAthlete.kioskCodeHash) {
      setErrorMsg(
        'No Kiosk Code is set for this profile yet. Set your 4-digit Kiosk Code in your Member Portal Profile or ask staff.'
      );
      setPinDigits('');
      return;
    }

    setSubmitting(true);
    try {
      const matches = await verifyKioskCode(
        pinDigits,
        selectedAthlete.id,
        selectedAthlete.kioskCodeHash
      );

      if (!matches) {
        setErrorMsg('Incorrect 4-digit Kiosk Code. Please try again.');
        setPinDigits('');
        return;
      }

      const athleteLabel = formatKioskAthleteName(selectedAthlete);
      await onKioskCheckIn({
        classSession: selectedClassEntry.cls,
        dateKey: todayDateKey,
        athlete: selectedAthlete,
        athleteLabel,
      });

      const checkedAt = new Date();
      setPinDigits('');
      setConfirmation({
        athleteLabel,
        classTitle: selectedClassEntry.cls.title,
        classTime: selectedClassEntry.cls.time,
        dateLabel: checkedAt.toLocaleDateString('en-US', {
          weekday: 'long',
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        checkedInAt: checkedAt.toLocaleTimeString('en-US', {
          hour: 'numeric',
          minute: '2-digit',
        }),
      });
    } catch (err: any) {
      setErrorMsg(formatKioskErrorMessage(err));
      setPinDigits('');
    } finally {
      setSubmitting(false);
    }
  };

  const noClassesWarningText =
    kioskCfg.noClassesWarning.trim() || DEFAULT_KIOSK_CONFIG.noClassesWarning;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col font-sans select-none">
      {/* Centered Top Header with Menu Logo + "Attendance Kiosk Check In" */}
      <header className="relative border-b border-zinc-800/90 bg-zinc-900/60 px-5 sm:px-8 py-5">
        <button
          type="button"
          onClick={onExitKiosk}
          className="absolute right-4 sm:right-8 top-4 sm:top-5 px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-300 hover:text-white flex items-center gap-1.5 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Staff Portal</span>
        </button>

        <div className="max-w-2xl mx-auto flex flex-col items-center text-center gap-2.5">
          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-zinc-950 border border-zinc-800 flex items-center justify-center overflow-hidden shadow-lg">
            {headerLogoUrl ? (
              <img
                src={headerLogoUrl}
                alt={kioskCfg.title || 'Attendance Kiosk Check In'}
                className="w-full h-full object-contain p-1.5"
              />
            ) : (
              <Flame className="w-8 h-8 text-red-500" />
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide text-white text-balance">
            {kioskCfg.title || DEFAULT_KIOSK_CONFIG.title}
          </h1>

          <p className="text-xs font-mono text-zinc-400 tabular-nums">
            {nowDate.toLocaleDateString('en-US', {
              weekday: 'long',
              month: 'long',
              day: 'numeric',
              year: 'numeric',
            })}{' '}
            ·{' '}
            {nowDate.toLocaleTimeString('en-US', {
              hour: 'numeric',
              minute: '2-digit',
            })}
          </p>
        </div>
      </header>

      {/* Main Unified Split Frame with Thin Dividing Line */}
      <div className="flex-1 p-5 sm:p-8 max-w-7xl w-full mx-auto flex flex-col justify-center">
        <div className="bg-zinc-900 border border-zinc-800 rounded-3xl shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          {/* LEFT SECTION: QR Code (with thin dividing line on right/bottom) */}
          <section className="lg:col-span-5 p-6 sm:p-8 flex flex-col items-center justify-between text-center gap-6 border-b lg:border-b-0 lg:border-r border-zinc-800">
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white">
                {kioskCfg.leftTitle || DEFAULT_KIOSK_CONFIG.leftTitle}
              </h2>
              {kioskCfg.leftSubtitle && (
                <p className="text-sm text-zinc-400 max-w-sm mx-auto leading-relaxed">
                  {kioskCfg.leftSubtitle}
                </p>
              )}
            </div>

            <div className="bg-white rounded-3xl p-5 sm:p-6 shadow-xl border border-zinc-800/30">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt="QR code for today's class check-in"
                  className="w-56 h-56 sm:w-64 sm:h-64 object-contain"
                />
              ) : (
                <div className="w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center text-xs font-mono text-zinc-600">
                  Generating QR Code...
                </div>
              )}
            </div>

            <div className="w-full space-y-3">
              {todaysClasses.length === 0 && (
                <div className="p-3.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center justify-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{noClassesWarningText}</span>
                </div>
              )}
              <div className="bg-zinc-950 border border-zinc-800 rounded-2xl px-4 py-3 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  Today&apos;s Class Check-In Link
                </div>
                <div className="text-xs font-mono text-zinc-300 break-all">{checkInQrUrl}</div>
              </div>
            </div>
          </section>

          {/* RIGHT SECTION: Student Data Fill Form & Class Selector */}
          <section className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
            {confirmation ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6 py-6">
                <div className="w-20 h-20 rounded-3xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-500/10">
                  <CheckCircle2 className="w-11 h-11" />
                </div>

                <div className="space-y-2">
                  <div className="text-xs font-black uppercase tracking-widest text-emerald-400">
                    Attendance Confirmed
                  </div>
                  <h2 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
                    Welcome, {confirmation.athleteLabel}
                  </h2>
                  <p className="text-base text-zinc-300">
                    You are checked in for{' '}
                    <span className="font-bold text-white">{confirmation.classTitle}</span>.
                  </p>
                </div>

                <div className="w-full max-w-md bg-zinc-950 border border-zinc-800 rounded-2xl p-5 grid grid-cols-2 gap-4 text-left">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      Date
                    </div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      {confirmation.dateLabel}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      Checked In At
                    </div>
                    <div className="text-sm font-bold text-emerald-400 font-mono tabular-nums mt-0.5">
                      {confirmation.checkedInAt}
                    </div>
                  </div>
                  <div className="col-span-2 pt-2 border-t border-zinc-800/80">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      Class Session
                    </div>
                    <div className="text-sm font-bold text-white mt-0.5">
                      {confirmation.classTitle} · {confirmation.classTime}
                    </div>
                  </div>
                </div>

                <div className="space-y-3 pt-2">
                  <div className="text-xs font-mono text-zinc-400 tabular-nums">
                    Screen automatically resets in{' '}
                    <span className="text-white font-bold">{resetSecondsLeft}s</span>
                  </div>
                  <button
                    type="button"
                    onClick={resetKioskForm}
                    className="px-6 py-3.5 rounded-2xl bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-sm font-black uppercase tracking-wider inline-flex items-center gap-2 transition-colors"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Check In Next Athlete</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-4">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white">
                      {kioskCfg.rightTitle || DEFAULT_KIOSK_CONFIG.rightTitle}
                    </h2>
                    {kioskCfg.rightSubtitle && (
                      <p className="text-xs text-zinc-400 mt-0.5">{kioskCfg.rightSubtitle}</p>
                    )}
                  </div>
                  {(selectedAthleteId || pinDigits || firstNameQuery) && (
                    <button
                      type="button"
                      onClick={resetKioskForm}
                      className="px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold text-zinc-300 flex items-center gap-1.5"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset</span>
                    </button>
                  )}
                </div>

                {todaysClasses.length === 0 && (
                  <div className="p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-sm font-bold flex items-center gap-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                    <span>
                      {noClassesWarningText} ({todayDayName})
                    </span>
                  </div>
                )}

                {errorMsg && (
                  <div className="p-3.5 rounded-2xl bg-red-600/15 border border-red-500/40 text-red-200 text-xs sm:text-sm font-bold flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                {/* Clean 3-Field Fill Form: Today's Class, First Name, 4-Digit Kiosk Code */}
                <div className="space-y-4">
                  {/* 1. Today's Class */}
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-zinc-300">
                      <CalendarClock className="w-3.5 h-3.5 text-red-500" />
                      <span>Today&apos;s Class</span>
                    </label>
                    <select
                      value={selectedClassId}
                      disabled={todaysClasses.length === 0}
                      onChange={(e) => {
                        setSelectedClassId(e.target.value);
                        setErrorMsg(null);
                      }}
                      className="w-full min-h-[50px] bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 text-sm font-bold text-white focus:outline-none focus:border-red-600 disabled:opacity-60"
                    >
                      {todaysClasses.length === 0 ? (
                        <option value="">No classes available ({todayDayName})</option>
                      ) : (
                        todaysClasses.map((entry) => {
                          const statusNote = entry.isOpen
                            ? 'Open'
                            : entry.isTooEarly
                            ? `Opens ${formatMinutes12h(entry.openMin)}`
                            : 'Ended';
                          return (
                            <option
                              key={entry.cls.id}
                              value={entry.cls.id}
                              disabled={!entry.isOpen}
                            >
                              {entry.cls.title} ({entry.cls.time}) — {statusNote}
                            </option>
                          );
                        })
                      )}
                    </select>
                  </div>

                  {/* 2. First Name (with compact dropdown suggestions only while typing) */}
                  <div className="space-y-1.5 relative">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-zinc-300">
                        <Search className="w-3.5 h-3.5 text-red-500" />
                        <span>First Name</span>
                      </label>
                      {selectedAthlete && (
                        <span className="text-xs font-bold text-emerald-400">
                          {formatKioskAthleteName(selectedAthlete)}
                        </span>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        type="text"
                        value={firstNameQuery}
                        onFocus={() => {
                          if (firstNameQuery.trim().length > 0 && !selectedAthleteId) {
                            setNameMenuOpen(true);
                          }
                        }}
                        onBlur={() => {
                          window.setTimeout(() => setNameMenuOpen(false), 160);
                        }}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFirstNameQuery(val);
                          setSelectedAthleteId('');
                          setNameMenuOpen(val.trim().length > 0);
                          setErrorMsg(null);
                        }}
                        placeholder="Enter your first name..."
                        className="w-full min-h-[50px] bg-zinc-950 border border-zinc-800 rounded-xl px-4 pr-10 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                      />
                      {firstNameQuery && (
                        <button
                          type="button"
                          aria-label="Clear first name"
                          onClick={() => {
                            setFirstNameQuery('');
                            setSelectedAthleteId('');
                            setNameMenuOpen(false);
                            setErrorMsg(null);
                          }}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-lg text-zinc-500 hover:text-white"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    {nameMenuOpen && firstNameQuery.trim().length > 0 && !selectedAthleteId && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-30 bg-zinc-950 border border-zinc-700 rounded-xl shadow-2xl max-h-48 overflow-y-auto divide-y divide-zinc-800/80">
                        {activeAthletes.length === 0 ? (
                          <div className="px-4 py-3 text-xs font-mono text-zinc-500">
                            No matching athlete found.
                          </div>
                        ) : (
                          activeAthletes.slice(0, 8).map((athlete) => {
                            const label = formatKioskAthleteName(athlete);
                            return (
                              <button
                                key={athlete.id}
                                type="button"
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => {
                                  setSelectedAthleteId(athlete.id);
                                  setFirstNameQuery(label);
                                  setNameMenuOpen(false);
                                  setErrorMsg(null);
                                }}
                                className="w-full px-4 py-3 text-left flex items-center justify-between hover:bg-zinc-900 text-sm font-bold text-zinc-100 transition-colors"
                              >
                                <span>{label}</span>
                                <span className="text-[11px] font-mono text-zinc-500">
                                  {athlete.belt}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* 3. 4-Digit Kiosk Code Fill Form (opens PIN pad modal on click) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-zinc-300">
                        <KeyRound className="w-3.5 h-3.5 text-red-500" />
                        <span>4-Digit Kiosk Code</span>
                      </label>
                      {pinDigits.length > 0 && (
                        <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                          {pinDigits.length} / 4
                        </span>
                      )}
                    </div>

                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setPinPadOpen(true);
                        }}
                        className={`w-full min-h-[50px] bg-zinc-950 border rounded-xl px-4 py-3 flex items-center justify-between text-left transition-colors focus:outline-none ${
                          pinPadOpen
                            ? 'border-red-600'
                            : pinDigits.length === 4
                            ? 'border-emerald-500/60 hover:border-emerald-400'
                            : 'border-zinc-800 hover:border-zinc-700'
                        }`}
                      >
                        {pinDigits.length === 0 ? (
                          <span className="text-sm text-zinc-500">
                            Tap to enter 4-digit PIN...
                          </span>
                        ) : (
                          <div className="flex items-center gap-3">
                            {[0, 1, 2, 3].map((slot) => (
                              <span
                                key={slot}
                                className={`w-3 h-3 rounded-full transition-colors ${
                                  slot < pinDigits.length ? 'bg-white' : 'bg-zinc-800'
                                }`}
                              />
                            ))}
                            <span className="text-xs font-mono text-zinc-400 ml-1">
                              {pinDigits.length === 4 ? 'Code entered (tap to edit)' : 'Tap to finish code'}
                            </span>
                          </div>
                        )}
                        <KeyRound className="w-4 h-4 text-zinc-500 shrink-0" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="pt-2 space-y-2.5">
                  {isDuplicateCheckIn && selectedAthlete && selectedClassEntry && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold text-center">
                      {formatKioskAthleteName(selectedAthlete)} is already checked in for{' '}
                      {selectedClassEntry.cls.title} today.
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={
                      submitting ||
                      todaysClasses.length === 0 ||
                      !selectedAthlete ||
                      !selectedClassEntry ||
                      !selectedClassEntry.isOpen ||
                      isDuplicateCheckIn ||
                      pinDigits.length !== 4
                    }
                    onClick={handleConfirmCheckIn}
                    className="w-full min-h-[54px] py-3.5 px-6 rounded-2xl bg-red-600 hover:bg-red-500 disabled:bg-zinc-800 disabled:text-zinc-500 text-white text-sm font-black uppercase tracking-wider shadow-lg shadow-red-600/25 flex items-center justify-center gap-2 transition-all"
                  >
                    <UserCheck className="w-5 h-5" />
                    <span>
                      {submitting
                        ? 'Checking In...'
                        : selectedAthlete
                        ? `Confirm Check-In (${formatKioskAthleteName(selectedAthlete)})`
                        : 'Confirm Check-In'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Popup PIN Code Pad Modal (opens when clicking the PIN fill form) */}
      {pinPadOpen && !confirmation && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPinPadOpen(false)}
        >
          <div
            className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-3xl p-6 space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-black uppercase tracking-wide text-white flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-red-500" />
                  <span>Enter Kiosk PIN</span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {selectedAthlete
                    ? `Enter 4-digit code for ${formatKioskAthleteName(selectedAthlete)}`
                    : 'Enter your 4-digit member kiosk code'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close PIN pad"
                onClick={() => setPinPadOpen(false)}
                className="p-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-3">
              {[0, 1, 2, 3].map((slot) => {
                const filled = slot < pinDigits.length;
                return (
                  <div
                    key={slot}
                    className={`h-14 rounded-2xl border flex items-center justify-center transition-colors ${
                      filled
                        ? 'bg-red-600/15 border-red-500'
                        : 'bg-zinc-950 border-zinc-800'
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full transition-transform ${
                        filled ? 'bg-white scale-100' : 'bg-zinc-800 scale-75'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={submitting}
                  onClick={() => handlePadDigit(digit)}
                  className="h-14 rounded-2xl bg-zinc-950 hover:bg-zinc-800 active:scale-95 border border-zinc-800 text-xl font-black text-white tabular-nums transition-all disabled:opacity-50"
                >
                  {digit}
                </button>
              ))}
              <button
                type="button"
                disabled={submitting}
                onClick={handlePadClear}
                className="h-14 rounded-2xl bg-zinc-950 hover:bg-zinc-800 active:scale-95 border border-zinc-800 text-xs font-black uppercase tracking-wider text-zinc-400 hover:text-white transition-all disabled:opacity-50"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => handlePadDigit('0')}
                className="h-14 rounded-2xl bg-zinc-950 hover:bg-zinc-800 active:scale-95 border border-zinc-800 text-xl font-black text-white tabular-nums transition-all disabled:opacity-50"
              >
                0
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handlePadBackspace}
                aria-label="Backspace"
                className="h-14 rounded-2xl bg-zinc-950 hover:bg-zinc-800 active:scale-95 border border-zinc-800 text-zinc-300 hover:text-white flex items-center justify-center transition-all disabled:opacity-50"
              >
                <Delete className="w-5 h-5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setPinPadOpen(false)}
              className="w-full py-3 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-black uppercase tracking-wider transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
