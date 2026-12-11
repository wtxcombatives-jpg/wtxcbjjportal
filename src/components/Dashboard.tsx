import React, { useState, useMemo } from 'react';
import {
  UserProfile,
  ClassSession,
  Announcement,
  DashboardBannerConfig,
} from '../types';
import { sanitizeSafeImageUrl } from '../services/firestoreSheets';
import { isNoBeltRankUser } from '../utils/menuPermissions';
import {
  Calendar,
  CalendarCheck,
  Award,
  Flame,
  Clock,
  Users,
  ChevronLeft,
  ChevronRight,
  Megaphone,
  ArrowRight,
  X,
} from 'lucide-react';

interface DashboardProps {
  currentUser: UserProfile;
  classes: ClassSession[];
  announcements: Announcement[];
  setActiveTab: (tab: string) => void;
  unsignedWaiversCount: number;
  bannerConfig?: DashboardBannerConfig;
  onToggleBooking?: (id: string) => void;
}

const BeltBar: React.FC<{ belt: UserProfile['belt']; stripes: number }> = ({
  belt,
  stripes,
}) => {
  const beltTheme: Record<string, { bg: string; sleeve: string; border: string }> = {
    White: { bg: 'bg-zinc-200', sleeve: 'bg-zinc-900', border: 'border-zinc-300' },
    Grey: { bg: 'bg-zinc-500', sleeve: 'bg-zinc-900', border: 'border-zinc-600' },
    Yellow: { bg: 'bg-yellow-400', sleeve: 'bg-zinc-900', border: 'border-yellow-500' },
    Orange: { bg: 'bg-orange-500', sleeve: 'bg-zinc-900', border: 'border-orange-600' },
    Green: { bg: 'bg-emerald-600', sleeve: 'bg-zinc-900', border: 'border-emerald-700' },
    Blue: { bg: 'bg-blue-600', sleeve: 'bg-zinc-900', border: 'border-blue-700' },
    Purple: { bg: 'bg-purple-600', sleeve: 'bg-zinc-900', border: 'border-purple-700' },
    Brown: { bg: 'bg-amber-800', sleeve: 'bg-zinc-900', border: 'border-amber-900' },
    Black: { bg: 'bg-zinc-950', sleeve: 'bg-red-600', border: 'border-zinc-800' },
  };
  const theme = beltTheme[belt] || beltTheme.White;
  return (
    <div
      className={`h-4 w-20 rounded-sm border flex overflow-hidden shadow-xs shrink-0 ${theme.bg} ${theme.border}`}
      title={`${belt} Belt · ${stripes} stripes`}
    >
      <div className="flex-1" />
      <div className={`w-6 h-full ${theme.sleeve} flex items-center justify-evenly px-0.5`}>
        {Array.from({ length: Math.min(stripes, 4) }).map((_, i) => (
          <div key={i} className="w-0.5 h-2.5 bg-white rounded-xs" />
        ))}
      </div>
    </div>
  );
};

function getWeekDays(offsetWeeks: number) {
  const now = new Date();
  const dayOfWeek = now.getDay(); // 0=Sun..6=Sat
  const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(now.getDate() + diffToMon + offsetWeeks * 7);

  const dayNames = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dowLabels = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  const monthShorts = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

  const days = dayNames.map((fullDay, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const isToday = d.toDateString() === now.toDateString();
    return {
      dow: dowLabels[i],
      fullDay,
      num: d.getDate(),
      monthShort: monthShorts[d.getMonth()],
      isToday,
    };
  });

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const startLabel = monday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const endLabel = sunday.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });

  return {
    label: `${startLabel} – ${endLabel}`,
    days,
  };
}

export const Dashboard: React.FC<DashboardProps> = ({
  currentUser,
  classes,
  announcements,
  setActiveTab,
  unsignedWaiversCount,
  bannerConfig,
  onToggleBooking,
}) => {
  const [weekOffset, setWeekOffset] = useState(0);
  const weekData = useMemo(() => getWeekDays(weekOffset), [weekOffset]);

  const todayName = useMemo(() => {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return names[new Date().getDay()];
  }, []);

  const [selectedDayName, setSelectedDayName] = useState<string>(todayName);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<Announcement | null>(null);

  const safeBannerUrl = sanitizeSafeImageUrl(bannerConfig?.imageUrl || '');

  const nameParts = (currentUser.name || 'WTX Athlete').trim().split(/\s+/);
  const firstNameDisplay = nameParts[0] || '';
  const restNameDisplay = nameParts.slice(1).join(' ');
  const initials = useMemo(() => {
    const f = firstNameDisplay[0] || 'W';
    const l = (restNameDisplay[0] || nameParts[1]?.[0] || '').trim();
    return (f + l).toUpperCase();
  }, [firstNameDisplay, restNameDisplay, nameParts]);

  const upcomingBookedClasses = useMemo(
    () => classes.filter((c) => c.isBooked),
    [classes]
  );

  const consultationClasses = useMemo(
    () =>
      classes.filter(
        (c) =>
          c.isBooked &&
          (c.title.toLowerCase().includes('consult') || c.title.toLowerCase().includes('trial'))
      ),
    [classes]
  );

  const beltRankWeight: Record<UserProfile['belt'], number> = {
    White: 0,
    Grey: 0.25,
    Yellow: 0.5,
    Orange: 0.75,
    Green: 0.9,
    Blue: 1,
    Purple: 2,
    Brown: 3,
    Black: 4,
  };
  const promotionsCount =
    (beltRankWeight[currentUser.belt] || 0) * 4 + (currentUser.stripes || 0);
  const last30DaysEstimate = Math.min(currentUser.attendanceCount || 0, upcomingBookedClasses.length * 4);

  const dayClasses = useMemo(
    () =>
      classes.filter((c) => c.day.toLowerCase() === selectedDayName.toLowerCase()),
    [classes, selectedDayName]
  );

  const visibleWeekClasses = useMemo(() => {
    if (dayClasses.length > 0) return dayClasses;
    return classes;
  }, [dayClasses, classes]);

  const selectedDayMeta = useMemo(
    () =>
      weekData.days.find((d) => d.fullDay.toLowerCase() === selectedDayName.toLowerCase()) ||
      weekData.days[0],
    [weekData, selectedDayName]
  );

  return (
    <div className="space-y-5 pb-12">
      {/* TOP CARD: Consultation Class */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-5 shadow-sm">
        <div className="text-sm font-black text-white tracking-wide">Consultation Class</div>
        {consultationClasses.length > 0 ? (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
            <span>
              <strong className="text-white">{consultationClasses[0].title}</strong> ·{' '}
              {consultationClasses[0].day} at {consultationClasses[0].time}
            </span>
            <span className="font-mono text-zinc-400">{consultationClasses[0].mats}</span>
          </div>
        ) : (
          <p className="text-xs text-zinc-400 mt-1.5">
            No upcoming consultation times are scheduled yet.
          </p>
        )}
      </div>

      {/* HERO BANNER: WELCOME BACK + BELT BAR + LAST SEEN */}
      <div className="relative overflow-hidden bg-zinc-900 border border-zinc-800 border-b-2 border-b-red-600 rounded-2xl p-6 shadow-xl">
        {safeBannerUrl && (
          <>
            <div
              className="absolute inset-0 bg-no-repeat pointer-events-none"
              style={{
                backgroundImage: `url(${safeBannerUrl})`,
                opacity: (bannerConfig?.opacity ?? 35) / 100,
                backgroundSize: `${bannerConfig?.scale ?? 100}%`,
                backgroundPosition: `${bannerConfig?.posX ?? 50}% ${bannerConfig?.posY ?? 50}%`,
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/55 to-zinc-950/40 pointer-events-none" />
          </>
        )}
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            {currentUser.avatarUrl &&
            (currentUser.avatarUrl.startsWith('http') ||
              currentUser.avatarUrl.startsWith('data:')) ? (
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                className="w-16 h-16 rounded-full object-cover border-2 border-zinc-700 bg-zinc-950 shrink-0 shadow"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-zinc-950 border-2 border-zinc-700 flex items-center justify-center text-white font-black text-lg shrink-0 shadow">
                {initials}
              </div>
            )}

            <div className="space-y-1">
              <div className="text-[11px] font-black uppercase tracking-widest text-zinc-400">
                WELCOME BACK
              </div>
              <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide text-white leading-none">
                {firstNameDisplay}{' '}
                {restNameDisplay && <span className="text-red-500">{restNameDisplay}</span>}
              </h1>

              {!isNoBeltRankUser(currentUser) ? (
                <>
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <BeltBar belt={currentUser.belt} stripes={currentUser.stripes} />
                    <span className="text-xs font-bold text-zinc-200">
                      {currentUser.belt} · {currentUser.stripes} stripes
                    </span>
                  </div>

                  <div className="text-[11px] font-mono text-zinc-400 pt-0.5">
                    Last Promotion Date · {currentUser.beltPromotionDate || currentUser.joinedDate || 'Not set'}
                  </div>
                </>
              ) : (
                <div className="text-[11px] font-mono text-zinc-400 pt-1">
                  {currentUser.role === 'guardian' ? 'Guardian Account' : 'No Membership Tier'} · Member Since {currentUser.joinedDate || 'Recent'}
                </div>
              )}
            </div>
          </div>

          <div className="self-start md:self-center">
            <div className="px-3.5 py-1.5 rounded-full bg-zinc-950/90 border border-zinc-700 text-xs font-mono text-zinc-200">
              {currentUser.attendanceCount > 0
                ? `Last Seen · ${currentUser.attendanceCount} classes logged`
                : 'Last Seen · No attendance yet'}
            </div>
          </div>
        </div>
      </div>

      {/* 4 STAT CARDS ROW */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-red-500 shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-black text-white leading-none font-mono">
              {currentUser.attendanceCount}
            </div>
            <div className="text-xs text-zinc-400 mt-1">Classes attended</div>
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-red-500 shrink-0">
            <Flame className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-black text-white leading-none font-mono">
              {last30DaysEstimate}
            </div>
            <div className="text-xs text-zinc-400 mt-1">Last 30 days</div>
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-amber-400 shrink-0">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-black text-white leading-none font-mono">
              {promotionsCount}
            </div>
            <div className="text-xs text-zinc-400 mt-1">Promotions</div>
          </div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 shadow-sm">
          <div className="w-10 h-10 rounded-xl bg-zinc-950 border border-zinc-800 flex items-center justify-center text-emerald-400 shrink-0">
            <CalendarCheck className="w-5 h-5" />
          </div>
          <div>
            <div className="text-2xl font-black text-white leading-none font-mono">
              {upcomingBookedClasses.length}
            </div>
            <div className="text-xs text-zinc-400 mt-1">Upcoming signed up</div>
          </div>
        </div>
      </div>

      {/* TWO-COLUMN SECTION: THIS WEEK (Left) + ANNOUNCEMENTS (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: THIS WEEK */}
        <div className="lg:col-span-8 bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-black uppercase tracking-wider text-white">
              THIS WEEK
            </h2>
            <button
              type="button"
              onClick={() => setActiveTab('schedule')}
              className="text-xs font-bold text-red-400 hover:text-red-300 inline-flex items-center gap-1 transition-colors"
            >
              <span>View full month</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Week Switcher */}
          <div className="flex items-center justify-between gap-4">
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="p-2 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
              aria-label="Previous week"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-mono font-bold text-zinc-200">{weekData.label}</span>
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="p-2 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
              aria-label="Next week"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* 7-Day Selector */}
          <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
            {weekData.days.map((d) => {
              const count = classes.filter(
                (c) => c.day.toLowerCase() === d.fullDay.toLowerCase()
              ).length;
              const isSelected = selectedDayName.toLowerCase() === d.fullDay.toLowerCase();
              return (
                <button
                  key={d.fullDay}
                  type="button"
                  onClick={() => setSelectedDayName(d.fullDay)}
                  className={`rounded-xl py-2.5 px-1 text-center border transition-all ${
                    isSelected
                      ? 'bg-zinc-950 border-red-600 shadow-sm shadow-red-600/20'
                      : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'
                  }`}
                >
                  <div className="text-[10px] font-bold uppercase text-zinc-400 font-mono">
                    {d.dow}
                  </div>
                  <div className="text-sm sm:text-base font-black text-white mt-0.5">{d.num}</div>
                  <div className="text-[10px] font-mono text-zinc-400 mt-0.5">
                    {count > 0 ? `${count} ${count === 1 ? 'class' : 'classes'}` : '–'}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Class Cards for Selected Day / Week */}
          <div className="space-y-3">
            {visibleWeekClasses.length === 0 ? (
              <div className="p-6 rounded-xl bg-zinc-950/70 border border-zinc-800 text-center text-xs text-zinc-400">
                No classes scheduled for {selectedDayName}.
              </div>
            ) : (
              visibleWeekClasses.map((cls) => {
                const cardDay =
                  weekData.days.find(
                    (d) => d.fullDay.toLowerCase() === cls.day.toLowerCase()
                  ) || selectedDayMeta;
                return (
                  <div
                    key={cls.id}
                    className="bg-zinc-950/80 border border-zinc-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:border-zinc-700 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div className="w-14 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-center shrink-0">
                        <div className="text-[10px] font-mono font-bold text-zinc-400 uppercase">
                          {cardDay.dow}
                        </div>
                        <div className="text-lg font-black text-white leading-tight">
                          {cardDay.num}
                        </div>
                        <div className="text-[10px] font-mono text-zinc-500 uppercase">
                          {cardDay.monthShort}
                        </div>
                      </div>

                      <div className="space-y-1.5 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-black text-white">{cls.title}</h3>
                          <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-700 text-[11px] font-bold text-red-400">
                            {cls.type}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-zinc-500" />
                            <span>{cls.time}</span>
                          </span>
                          <span>{cls.instructor}</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-zinc-500" />
                            <span>{cls.bookedCount} on roster</span>
                          </span>
                        </div>

                        <div className="text-[11px] font-mono text-zinc-400">
                          <span className="text-zinc-500">Gear:</span>{' '}
                          <span className="text-zinc-200 font-bold">{cls.type}</span> ·{' '}
                          <span className="text-zinc-400">{cls.mats}</span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0 self-end sm:self-center">
                      {onToggleBooking ? (
                        <button
                          type="button"
                          onClick={() => onToggleBooking(cls.id)}
                          className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                            cls.isBooked
                              ? 'bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/30'
                              : 'bg-red-600 hover:bg-red-500 text-white shadow'
                          }`}
                        >
                          {cls.isBooked ? 'Registered ✓' : 'Pre-Register'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setActiveTab('schedule')}
                          className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider"
                        >
                          Pre-Register
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* RIGHT: ANNOUNCEMENTS (Title + Date only, click to open modal) */}
        <div className="lg:col-span-4 bg-zinc-900 border border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-red-500 shrink-0" />
            <h2 className="text-base font-black uppercase tracking-wider text-white">
              ANNOUNCEMENTS
            </h2>
          </div>

          {announcements.length === 0 ? (
            <p className="text-xs text-zinc-400 py-4">No announcements posted yet.</p>
          ) : (
            <div className="space-y-2.5">
              {announcements.map((ann) => (
                <button
                  key={ann.id}
                  type="button"
                  onClick={() => setSelectedAnnouncement(ann)}
                  className="w-full text-left border-l-2 border-l-red-600 bg-zinc-950/60 hover:bg-zinc-800/70 rounded-r-xl px-3.5 py-2.5 transition-colors group"
                >
                  <div className="text-sm font-bold text-white group-hover:text-red-400 transition-colors line-clamp-2">
                    {ann.title}
                  </div>
                  <div className="text-xs font-mono text-zinc-400 mt-0.5">{ann.date}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ANNOUNCEMENT DETAIL MODAL */}
      {selectedAnnouncement && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSelectedAnnouncement(null)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono text-zinc-400">
                  {selectedAnnouncement.priority === 'urgent' && (
                    <span className="px-2 py-0.5 rounded bg-red-600/20 border border-red-600/40 text-red-400 font-black uppercase">
                      Urgent
                    </span>
                  )}
                  <span>{selectedAnnouncement.date}</span>
                </div>
                <h3 className="text-lg font-black text-white">{selectedAnnouncement.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-zinc-950/70 border border-zinc-800 rounded-xl p-4 text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap">
              {selectedAnnouncement.content}
            </div>

            {Array.isArray(selectedAnnouncement.imageUrls) &&
              selectedAnnouncement.imageUrls.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedAnnouncement.imageUrls.map((imgUrl, idx) => (
                    <img
                      key={`${selectedAnnouncement.id}-modal-img-${idx}`}
                      src={imgUrl}
                      alt={`${selectedAnnouncement.title} ${idx + 1}`}
                      className="w-full max-h-64 object-cover rounded-xl border border-zinc-800"
                    />
                  ))}
                </div>
              )}

            <div className="flex items-center justify-between text-xs text-zinc-500 font-mono pt-1">
              <span>Posted by {selectedAnnouncement.author}</span>
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white font-sans font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
