import React, { useState } from 'react';
import {
  UserProfile,
  ClassSession,
  StripeTransaction,
  MembershipTierConfig,
  MembershipType,
  DashboardBannerConfig,
} from '../types';
import { sanitizeSafeImageUrl } from '../services/firestoreSheets';
import {
  Users,
  Plus,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  CreditCard,
  AlertTriangle,
  ArrowRight,
  UserPlus,
  DollarSign,
} from 'lucide-react';

interface AcademyDashboardProps {
  users: UserProfile[];
  classes: ClassSession[];
  transactions: StripeTransaction[];
  membershipConfigs: MembershipTierConfig[];
  unsignedWaiversCount: number;
  bannerConfig?: DashboardBannerConfig;
  onNavigate: (tab: string) => void;
  onOpenAddMember: () => void;
  onAddTransaction: (txn: StripeTransaction) => void;
  onUpdateMember?: (
    userId: string,
    patch: { membershipType?: MembershipType }
  ) => Promise<any> | void;
}

const WEEK_PRESETS = [
  {
    label: 'Nov 30 – Dec 6, 2026',
    month: 'December 2026',
    days: [
      { dow: 'MON', num: 30, fullDay: 'Monday', isToday: false },
      { dow: 'TUE', num: 1, fullDay: 'Tuesday', isToday: true },
      { dow: 'WED', num: 2, fullDay: 'Wednesday', isToday: false },
      { dow: 'THU', num: 3, fullDay: 'Thursday', isToday: false },
      { dow: 'FRI', num: 4, fullDay: 'Friday', isToday: false },
      { dow: 'SAT', num: 5, fullDay: 'Saturday', isToday: false },
      { dow: 'SUN', num: 6, fullDay: 'Sunday', isToday: false },
    ],
  },
  {
    label: 'Dec 7 – Dec 13, 2026',
    month: 'December 2026',
    days: [
      { dow: 'MON', num: 7, fullDay: 'Monday', isToday: false },
      { dow: 'TUE', num: 8, fullDay: 'Tuesday', isToday: false },
      { dow: 'WED', num: 9, fullDay: 'Wednesday', isToday: false },
      { dow: 'THU', num: 10, fullDay: 'Thursday', isToday: false },
      { dow: 'FRI', num: 11, fullDay: 'Friday', isToday: false },
      { dow: 'SAT', num: 12, fullDay: 'Saturday', isToday: false },
      { dow: 'SUN', num: 13, fullDay: 'Sunday', isToday: false },
    ],
  },
];

export const AcademyDashboard: React.FC<AcademyDashboardProps> = ({
  users,
  classes,
  transactions,
  membershipConfigs,
  unsignedWaiversCount,
  bannerConfig,
  onNavigate,
  onOpenAddMember,
  onAddTransaction,
  onUpdateMember,
}) => {
  const safeBannerUrl = sanitizeSafeImageUrl(bannerConfig?.imageUrl || '');
  const [weekIdx, setWeekIdx] = useState(0);
  const [selectedDayName, setSelectedDayName] = useState<string>('Tuesday');
  const [financeMonth, setFinanceMonth] = useState<'2026-12' | '2026-11'>('2026-12');
  const [showAddTxn, setShowAddTxn] = useState(false);
  const [txnCustomer, setTxnCustomer] = useState('');
  const [txnType, setTxnType] = useState<StripeTransaction['type']>('Membership');
  const [txnAmount, setTxnAmount] = useState('155');
  const [selectedPlanType, setSelectedPlanType] = useState<MembershipType>('Adult (enforcer) Month-to-Month');

  const activeWeek = WEEK_PRESETS[weekIdx];

  // Filter Stripe transactions for selected month
  const monthTxns = transactions.filter((t) => t.date.startsWith(financeMonth));
  const pendingPayments = monthTxns
    .filter((t) => t.status === 'Pending')
    .reduce((acc, t) => acc + t.amount, 0);
  const membershipPayments = monthTxns
    .filter((t) => (t.type === 'Membership' || t.type === 'Day Pass') && t.status === 'Succeeded')
    .reduce((acc, t) => acc + t.amount, 0);
  const gearSales = monthTxns
    .filter((t) => t.type === 'Gear Sale' && t.status === 'Succeeded')
    .reduce((acc, t) => acc + t.amount, 0);
  const uncategorizedPayments = monthTxns
    .filter((t) => t.type === 'Uncategorized' && t.status === 'Succeeded')
    .reduce((acc, t) => acc + t.amount, 0);
  const refunds = monthTxns
    .filter((t) => t.type === 'Refund' || t.status === 'Refunded')
    .reduce((acc, t) => acc + t.amount, 0);

  const grossStripe = membershipPayments + gearSales + uncategorizedPayments;
  const succeededCount = monthTxns.filter((t) => t.status === 'Succeeded').length;
  const stripeFees = grossStripe > 0 ? grossStripe * 0.029 + succeededCount * 0.3 : 0;
  const totalIncomeAfterAllFees = Math.max(0, grossStripe - stripeFees - refunds);

  // Academy KPI calculations from live roster
  const activeMembers = users.filter((u) => u.status === 'active');
  const trialMembers = users.filter((u) => u.membershipType === 'Trial Member');
  const pendingMembers = users.filter((u) => u.status === 'pending_approval');
  const totalCheckIns = classes.reduce((sum, c) => sum + c.bookedCount, 0);

  // Revenue breakdown from live roster + editable membership pricing
  const breakdownRows = membershipConfigs.map((cfg) => {
    const count = activeMembers.filter((u) => u.membershipType === cfg.type).length;
    const pct = activeMembers.length > 0 ? Math.round((count / activeMembers.length) * 100) : 0;
    const revenue = count * cfg.monthlyTuition;
    return {
      ...cfg,
      count,
      pct,
      revenue,
    };
  });

  const scheduledMonthlyTuition = breakdownRows.reduce((sum, r) => sum + r.revenue, 0);

  // SVG Donut chart segments
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  let runningOffset = 0;
  const donutSegments = breakdownRows
    .filter((r) => r.count > 0)
    .map((r) => {
      const fraction = activeMembers.length > 0 ? r.count / activeMembers.length : 0;
      const strokeLength = fraction * circumference;
      const segment = {
        ...r,
        strokeDasharray: `${strokeLength} ${circumference - strokeLength}`,
        strokeDashoffset: -runningOffset,
      };
      runningOffset += strokeLength;
      return segment;
    });

  const selectedDayClasses = classes.filter(
    (c) => c.day.toLowerCase() === selectedDayName.toLowerCase()
  );

  const handleQuickAddTxn = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(txnAmount);
    if (!txnCustomer.trim() || isNaN(amt) || amt <= 0) return;

    onAddTransaction({
      id: `txn-${Date.now()}`,
      type: txnType,
      amount: amt,
      customerName: txnCustomer.trim(),
      date: `${financeMonth}-01`,
      status: txnType === 'Refund' ? 'Refunded' : 'Succeeded',
    });

    // When stripe shows a purchase made using the member's profile, update their profile membership type
    if ((txnType === 'Membership' || txnType === 'Day Pass') && onUpdateMember) {
      const matchedUser = users.find(
        (u) =>
          u.name.toLowerCase() === txnCustomer.trim().toLowerCase() ||
          u.email.toLowerCase() === txnCustomer.trim().toLowerCase()
      );
      if (matchedUser) {
        let finalMembership: MembershipType = selectedPlanType;
        if (txnType === 'Day Pass') {
          finalMembership = 'Day Pass Visitor';
        }
        onUpdateMember(matchedUser.id, { membershipType: finalMembership });
      }
    }

    setTxnCustomer('');
    setShowAddTxn(false);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Quick Controls Row matching Image 1 */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => onNavigate('admin-athletes')}
          className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 rounded-xl text-xs font-bold text-zinc-200 flex items-center gap-2 transition-colors shadow-sm"
        >
          <Users className="w-4 h-4 text-red-500" />
          <span>Athletes Roster ({users.length})</span>
          {pendingMembers.length > 0 && (
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-400 text-[10px] font-black">
              {pendingMembers.length} Pending
            </span>
          )}
        </button>

        <button
          onClick={onOpenAddMember}
          className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-lg shadow-red-600/25 transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Add Member</span>
        </button>
      </div>

      {/* ACADEMY DASHBOARD Banner */}
      <div className="wtx-hero relative overflow-hidden bg-zinc-900 border border-zinc-800 border-b-2 border-b-red-600 rounded-2xl px-6 py-5 flex items-center justify-between shadow-lg">
        {safeBannerUrl && (
          <>
            <div
              className="absolute inset-0 bg-no-repeat pointer-events-none transition-all"
              style={{
                backgroundImage: `url(${safeBannerUrl})`,
                opacity: (bannerConfig?.opacity ?? 35) / 100,
                backgroundSize: `${bannerConfig?.scale ?? 100}%`,
                backgroundPosition: `${bannerConfig?.posX ?? 50}% ${bannerConfig?.posY ?? 50}%`,
              }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/40 to-transparent pointer-events-none" />
          </>
        )}
        <div className="relative z-10 flex items-center justify-between w-full">
          <h1 className="text-xl sm:text-2xl font-black uppercase tracking-wider text-white">
            Academy Dashboard
          </h1>
          <span className="px-3.5 py-1 rounded-full bg-zinc-950/90 border border-zinc-700 text-xs font-mono font-bold text-zinc-200">
            {financeMonth === '2026-12' ? 'December 2026' : 'November 2026'}
          </span>
        </div>
      </div>

      {/* THIS WEEK Schedule Section */}
      <div className="wtx-calendar bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-black uppercase tracking-widest text-white">THIS WEEK</h2>
          <button
            onClick={() => onNavigate('admin-classes')}
            className="text-xs font-bold text-red-400 hover:text-red-300 flex items-center gap-1 transition-colors"
          >
            <span>View full month</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-4">
          <button
            onClick={() => setWeekIdx((prev) => (prev === 0 ? 1 : 0))}
            className="p-2 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-mono font-bold text-zinc-200">{activeWeek.label}</span>
          <button
            onClick={() => setWeekIdx((prev) => (prev === 1 ? 0 : 1))}
            className="p-2 rounded-full bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-white transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* 7-Day Strip */}
        <div className="grid grid-cols-7 gap-1 sm:gap-2">
          {activeWeek.days.map((d) => {
            const dayCount = classes.filter(
              (c) => c.day.toLowerCase() === d.fullDay.toLowerCase()
            ).length;
            const isSelected = selectedDayName.toLowerCase() === d.fullDay.toLowerCase();
            return (
              <button
                key={d.num}
                onClick={() => setSelectedDayName(d.fullDay)}
                className={`rounded-xl py-2.5 px-1 text-center border transition-all ${
                  d.isToday || isSelected
                    ? 'bg-zinc-950 border-red-600 shadow-sm shadow-red-600/20'
                    : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'
                }`}
              >
                <div className="text-[10px] font-bold uppercase text-zinc-400 font-mono">
                  {d.dow}
                </div>
                <div className="text-base font-black text-white mt-0.5">{d.num}</div>
                <div className="text-[10px] font-mono text-amber-400 mt-0.5">
                  {dayCount > 0 ? `${dayCount} cls` : '–'}
                </div>
              </button>
            );
          })}
        </div>

        {/* Classes for selected day */}
        <div className="pt-2">
          {selectedDayClasses.length === 0 ? (
            <div className="text-center py-4 text-xs text-zinc-500 font-mono">
              No classes scheduled for {selectedDayName}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {selectedDayClasses.map((cls) => (
                <div
                  key={cls.id}
                  onClick={() => onNavigate('admin-classes')}
                  className="bg-zinc-950 border border-zinc-800 hover:border-zinc-700 rounded-xl px-4 py-3 flex items-center justify-between cursor-pointer transition-colors"
                >
                  <div>
                    <div className="text-xs font-black text-white">{cls.title}</div>
                    <div className="text-[11px] font-mono text-zinc-400">
                      {cls.time} · {cls.instructor}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono font-bold px-2 py-1 rounded bg-zinc-900 border border-zinc-800 text-amber-400">
                    {cls.bookedCount}/{cls.capacity}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* MONTHLY STRIPE FINANCE Card */}
      <div className="wtx-feature-card bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-red-500" />
            <h2 className="text-xs font-black uppercase tracking-widest text-white">
              MONTHLY STRIPE FINANCE
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowAddTxn(!showAddTxn)}
              className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 hover:border-red-600/40 text-[11px] font-bold text-amber-400 flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Stripe Sale</span>
            </button>
            <div className="relative flex items-center bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1">
              <CalendarIcon className="w-3.5 h-3.5 text-zinc-400 mr-1.5" />
              <select
                value={financeMonth}
                onChange={(e) => setFinanceMonth(e.target.value as '2026-12' | '2026-11')}
                className="bg-transparent text-xs font-mono text-zinc-200 focus:outline-none cursor-pointer"
              >
                <option value="2026-12" className="bg-zinc-950">December 2026</option>
                <option value="2026-11" className="bg-zinc-950">November 2026</option>
              </select>
            </div>
          </div>
        </div>

        {showAddTxn && (
          <form
            onSubmit={handleQuickAddTxn}
            className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end animate-fadeIn"
          >
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Athlete / Customer
              </label>
              <input
                type="text"
                required
                list="athletes-roster"
                placeholder="Select or enter athlete"
                value={txnCustomer}
                onChange={(e) => setTxnCustomer(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-600"
              />
              <datalist id="athletes-roster">
                {users.map((u) => (
                  <option key={u.id} value={u.name}>
                    {u.email} ({u.membershipType})
                  </option>
                ))}
              </datalist>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Stripe Category
              </label>
              <select
                value={txnType}
                onChange={(e) => {
                  const val = e.target.value as StripeTransaction['type'];
                  setTxnType(val);
                  if (val === 'Day Pass') {
                    setTxnAmount('25');
                  } else if (val === 'Membership') {
                    setTxnAmount('155');
                  }
                }}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-600"
              >
                <option value="Membership">Membership</option>
                <option value="Gear Sale">Gear Sale</option>
                <option value="Day Pass">Day Pass (Visitor)</option>
                <option value="Uncategorized">Uncategorized</option>
                <option value="Refund">Refund</option>
              </select>
            </div>
            {txnType === 'Membership' && (
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                  Plan to Assign
                </label>
                <select
                  value={selectedPlanType}
                  onChange={(e) => {
                    const plan = e.target.value as MembershipType;
                    setSelectedPlanType(plan);
                    if (plan === 'Adult Punch Card') setTxnAmount('120');
                    else if (plan === 'Youth Punch Card') setTxnAmount('95');
                    else if (plan === 'Adult (enforcer) Month-to-Month') setTxnAmount('155');
                    else if (plan === 'Adult (guardian) - 1 yr Commitment') setTxnAmount('135');
                    else if (plan === 'Youth (enforcer) Month-to-Month') setTxnAmount('125');
                    else if (plan === 'Youth (guardian) - 1 yr Commitment') setTxnAmount('105');
                    else if (plan === 'College student') setTxnAmount('115');
                    else if (plan === 'Responder / Military service member') setTxnAmount('125');
                  }}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-600"
                >
                  <option value="Adult (enforcer) Month-to-Month">Adult Month-to-Month ($155)</option>
                  <option value="Adult Punch Card">Adult Punch Card ($120 - 4/mo)</option>
                  <option value="Youth Punch Card">Youth Punch Card ($95 - 4/mo)</option>
                  <option value="Adult (guardian) - 1 yr Commitment">Adult 1-Yr Commitment ($135)</option>
                  <option value="Youth (enforcer) Month-to-Month">Youth Month-to-Month ($125)</option>
                  <option value="Youth (guardian) - 1 yr Commitment">Youth 1-Yr Commitment ($105)</option>
                  <option value="College student">College Student ($115)</option>
                  <option value="Responder / Military service member">Responder / Military ($125)</option>
                </select>
              </div>
            )}
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                Amount (USD)
              </label>
              <input
                type="number"
                step="0.01"
                required
                value={txnAmount}
                onChange={(e) => setTxnAmount(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-red-600"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-lg shadow-sm"
            >
              Record Stripe Sale
            </button>
          </form>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4">
            <div className="text-[11px] font-medium text-zinc-400">Pending payments / deposit</div>
            <div className="text-xl font-black text-amber-400 mt-1 font-mono">
              ${pendingPayments.toFixed(2)}
            </div>
          </div>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4">
            <div className="text-[11px] font-medium text-zinc-400">Completed memberships</div>
            <div className="text-xl font-black text-white mt-1 font-mono">
              ${membershipPayments.toFixed(2)}
            </div>
          </div>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4">
            <div className="text-[11px] font-medium text-zinc-400">Income from gear</div>
            <div className="text-xl font-black text-white mt-1 font-mono">
              ${gearSales.toFixed(2)}
            </div>
          </div>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4">
            <div className="text-[11px] font-medium text-zinc-400">Stripe fees paid</div>
            <div className="text-xl font-black text-zinc-200 mt-1 font-mono">
              ${stripeFees.toFixed(2)}
            </div>
          </div>
          <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 sm:col-span-2 md:col-span-1">
            <div className="text-[11px] font-medium text-zinc-400">Net income after fees</div>
            <div className="text-xl font-black text-emerald-400 mt-1 font-mono">
              ${totalIncomeAfterAllFees.toFixed(2)}
            </div>
          </div>
        </div>

        <p className="text-[10px] text-zinc-500 font-mono">
          USD · Central Time. Collections include any tax charged. Net reflects Stripe fees and refunds. Bank payouts are shown separately. Gym expenses and off-Stripe payments are outside these totals.
        </p>
      </div>

      {/* 6 Academy KPI Cards Row matching Image 1 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <div
          onClick={() => onNavigate('admin-athletes')}
          className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 cursor-pointer transition-colors"
        >
          <Users className="w-4 h-4 text-zinc-400 mb-2" />
          <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            ACTIVE MEMBERS
          </div>
          <div className="text-2xl font-black text-white mt-1 font-mono">
            {activeMembers.length}
          </div>
        </div>

        <div
          onClick={() => onNavigate('admin-athletes')}
          className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 cursor-pointer transition-colors"
        >
          <UserPlus className="w-4 h-4 text-zinc-400 mb-2" />
          <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            TRIAL SIGN-UPS
          </div>
          <div className="text-2xl font-black text-white mt-1 font-mono">
            {pendingMembers.length}
          </div>
          <div className="text-[10px] text-zinc-500 mt-0.5">Pending approval</div>
        </div>

        <div
          onClick={() => onNavigate('admin-athletes')}
          className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 cursor-pointer transition-colors"
        >
          <Users className="w-4 h-4 text-amber-400 mb-2" />
          <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            TOTAL TRIAL MEMBERS
          </div>
          <div className="text-2xl font-black text-amber-400 mt-1 font-mono">
            {trialMembers.length}
          </div>
        </div>

        <div
          onClick={() => onNavigate('admin-classes')}
          className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 cursor-pointer transition-colors"
        >
          <CalendarIcon className="w-4 h-4 text-zinc-400 mb-2" />
          <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            ATTENDANCE THIS MONTH
          </div>
          <div className="text-2xl font-black text-white mt-1 font-mono">{totalCheckIns}</div>
          <div className="text-[10px] text-zinc-500 mt-0.5">Total check-ins</div>
        </div>

        <div
          onClick={() => onNavigate('admin-memberships')}
          className="bg-zinc-900 border border-zinc-800 hover:border-zinc-700 rounded-xl p-4 cursor-pointer transition-colors"
        >
          <DollarSign className="w-4 h-4 text-emerald-400 mb-2" />
          <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            TOTAL TUITION INCOME
          </div>
          <div className="text-2xl font-black text-emerald-400 mt-1 font-mono">
            ${membershipPayments.toFixed(2)}
          </div>
          <div className="text-[10px] text-zinc-500 mt-0.5">Marked paid in Stripe</div>
        </div>

        <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4">
          <AlertTriangle className="w-4 h-4 text-red-500 mb-2" />
          <div className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
            OVERDUE
          </div>
          <div className="text-2xl font-black text-red-500 mt-1 font-mono">$0.00</div>
          <div className="text-[10px] text-zinc-500 mt-0.5">Tuition unmarked as paid</div>
        </div>
      </div>

      {/* REVENUE SUMMARY & MEMBERSHIP BREAKDOWN Card matching Image 1 */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-xs font-black uppercase tracking-widest text-white">
              REVENUE SUMMARY
            </h2>
            <div className="text-3xl font-black text-white mt-2 font-mono">
              ${scheduledMonthlyTuition.toFixed(2)}
            </div>
            <div className="text-xs text-zinc-400 font-mono">
              scheduled tuition for {financeMonth === '2026-12' ? 'December 2026' : 'November 2026'}
            </div>
          </div>

          <button
            onClick={() => onNavigate('admin-memberships')}
            className="px-3.5 py-2 rounded-xl bg-zinc-950 border border-zinc-800 hover:border-red-600/40 text-xs font-bold text-zinc-200 transition-colors"
          >
            Edit Tuition Rates →
          </button>
        </div>

        <div className="pt-4 border-t border-zinc-800 space-y-4">
          <div>
            <h3 className="text-xs font-black uppercase tracking-widest text-white">
              MEMBERSHIP BREAKDOWN
            </h3>
            <p className="text-xs text-zinc-400 font-mono mt-0.5">
              {activeMembers.length} active members
            </p>
          </div>

          <div className="flex flex-col md:flex-row items-start gap-8">
            {/* Donut Chart */}
            <div className="w-32 h-32 shrink-0 relative flex items-center justify-center">
              <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
                <circle
                  cx="50"
                  cy="50"
                  r={radius}
                  fill="transparent"
                  stroke="#27272a"
                  strokeWidth="12"
                />
                {donutSegments.map((seg) => (
                  <circle
                    key={seg.type}
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="transparent"
                    stroke={seg.color}
                    strokeWidth="12"
                    strokeDasharray={seg.strokeDasharray}
                    strokeDashoffset={seg.strokeDashoffset}
                  />
                ))}
              </svg>
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-xl font-black text-white font-mono">
                  {activeMembers.length}
                </span>
              </div>
            </div>

            {/* Membership Breakdown Table */}
            <div className="flex-1 w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-800 text-[11px] font-mono uppercase text-zinc-400">
                    <th className="py-2 pr-4">Membership Type</th>
                    <th className="py-2 px-4 text-right">Monthly Tuition</th>
                    <th className="py-2 pl-4 text-right">Active Members</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 text-xs">
                  {breakdownRows.map((row) => (
                    <tr key={row.type} className="hover:bg-zinc-950/60 transition-colors">
                      <td className="py-2 pr-4 flex items-center gap-2 font-medium text-zinc-200">
                        <span
                          className="w-2.5 h-2.5 rounded-xs shrink-0"
                          style={{ backgroundColor: row.color }}
                        />
                        <span>{row.type}</span>
                      </td>
                      <td className="py-2 px-4 text-right font-mono text-zinc-300">
                        ${row.monthlyTuition.toFixed(2)}
                      </td>
                      <td className="py-2 pl-4 text-right font-mono text-zinc-300">
                        {row.count} ({row.pct}%)
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
