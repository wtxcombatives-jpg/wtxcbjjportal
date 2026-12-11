import React, { useEffect, useMemo, useState } from 'react';
import { ClassSession, UserProfile } from '../types';
import { isNoBeltRankUser } from '../utils/menuPermissions';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  Users,
  X,
} from 'lucide-react';

interface GuardianClassReservationModalProps {
  isOpen: boolean;
  classSession: ClassSession | null;
  athletes: UserProfile[];
  allClasses?: ClassSession[];
  onClose: () => void;
  onConfirm: (selectedAthleteIds: string[], candidateAthleteIds: string[]) => Promise<void>;
  onNavigateTab?: (tab: string) => void;
}

export const GuardianClassReservationModal: React.FC<GuardianClassReservationModalProps> = ({
  isOpen,
  classSession,
  athletes,
  allClasses = [],
  onClose,
  onConfirm,
  onNavigateTab,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const initialReservedIds = useMemo(() => {
    if (!classSession) return [];
    const bookedSet = new Set(classSession.bookedUserIds || []);
    return athletes.filter((a) => bookedSet.has(a.id)).map((a) => a.id);
  }, [classSession, athletes]);

  useEffect(() => {
    if (!isOpen || !classSession) return;
    setSelectedIds(initialReservedIds);
    setErrorMsg(null);
    setSaving(false);
  }, [isOpen, classSession?.id, initialReservedIds]);

  if (!isOpen || !classSession) return null;

  const candidateIds = athletes.map((a) => a.id);
  const selectedSet = new Set(selectedIds);
  const allSelected = athletes.length > 0 && athletes.every((a) => selectedSet.has(a.id));

  const nonCandidateBookedCount = Math.max(
    (classSession.bookedUserIds || []).filter((id) => !candidateIds.includes(id)).length,
    Math.max(0, (classSession.bookedCount || 0) - initialReservedIds.length)
  );
  const maxAllowedForGuardian = Math.max(0, (classSession.capacity || 30) - nonCandidateBookedCount);
  const overCapacity = selectedIds.length > maxAllowedForGuardian;
  const nothingToSubmit = selectedIds.length === 0 && initialReservedIds.length === 0;

  const toggleSelectAll = () => {
    setErrorMsg(null);
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(candidateIds);
    }
  };

  const toggleAthlete = (athleteId: string) => {
    setErrorMsg(null);
    setSelectedIds((prev) =>
      prev.includes(athleteId) ? prev.filter((id) => id !== athleteId) : [...prev, athleteId]
    );
  };

  const getAthleteNotice = (ath: UserProfile): string | null => {
    const mType = String(ath.membershipType || '').trim();
    const mLower = mType.toLowerCase();
    if (mLower === 'none') {
      return 'Membership set to None';
    }
    if (mLower === 'trial member') {
      const trialStartRaw = ath.trialStartDate || ath.joinedDate;
      if (trialStartRaw) {
        const dt = new Date(trialStartRaw);
        if (!Number.isNaN(dt.getTime())) {
          const days = Math.floor((Date.now() - dt.getTime()) / (1000 * 60 * 60 * 24));
          if (days >= 7) return '7-day trial ended';
        }
      }
    }
    if (mLower.includes('punch card')) {
      const usedCount = allClasses.filter((c) => (c.bookedUserIds || []).includes(ath.id)).length;
      if (usedCount >= 4 && !initialReservedIds.includes(ath.id)) {
        return `Punch card 4/4 reserved`;
      }
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving || nothingToSubmit || overCapacity) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await onConfirm(selectedIds, candidateIds);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to save class reservations. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-6 relative shadow-2xl space-y-5 max-h-[90vh] flex flex-col"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          aria-label="Close reservation menu"
          className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Header */}
        <div className="space-y-2 pr-8">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-red-600/15 text-red-400 border border-red-600/30">
              {classSession.type} · {classSession.classDate || classSession.day}
            </span>
            <span className="text-[10px] font-mono text-zinc-400 flex items-center gap-1">
              <Clock className="w-3 h-3 text-red-500" />
              <span>{classSession.time}</span>
            </span>
          </div>
          <h2 className="text-lg font-black uppercase tracking-wide text-white">
            Select Student Athletes
          </h2>
          <p className="text-xs text-zinc-400">
            Choose which athlete{athletes.length === 1 ? '' : 's'} under your guardianship will attend{' '}
            <strong className="text-zinc-200">{classSession.title}</strong>.
          </p>
        </div>

        {athletes.length === 0 ? (
          <div className="p-5 rounded-xl bg-zinc-950 border border-zinc-800 text-center space-y-3">
            <Users className="w-7 h-7 text-zinc-500 mx-auto" />
            <div className="text-xs font-bold text-white">No Student Athletes Linked</div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Your guardian profile has no linked student athletes yet. Add or link an athlete to reserve mat spots for them.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onNavigateTab('family');
                  }}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider"
                >
                  Open Family Tab
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Select All Toggle when guardian has multiple students */}
            {athletes.length > 1 && (
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-black uppercase tracking-wider text-white">
                    Select All Students
                  </div>
                  <div className="text-[11px] font-mono text-zinc-400">
                    {selectedIds.length} of {athletes.length} athlete{athletes.length === 1 ? '' : 's'} selected
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={allSelected}
                  onClick={toggleSelectAll}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                    allSelected ? 'bg-red-600' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200 ${
                      allSelected ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            {/* Athlete Checklist */}
            <div className="space-y-2.5 overflow-y-auto pr-1 max-h-[42vh]">
              {athletes.map((ath) => {
                const isChecked = selectedSet.has(ath.id);
                const wasReserved = initialReservedIds.includes(ath.id);
                const showBelt = !isNoBeltRankUser(ath);
                const notice = getAthleteNotice(ath);
                const initials =
                  ath.name
                    ?.split(' ')
                    .map((n) => n[0])
                    .join('')
                    .slice(0, 2)
                    .toUpperCase() || 'ST';

                return (
                  <button
                    key={ath.id}
                    type="button"
                    onClick={() => toggleAthlete(ath.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                      isChecked
                        ? 'bg-red-600/10 border-red-500/60 shadow-sm'
                        : 'bg-zinc-950 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          isChecked
                            ? 'bg-red-600 border-red-500 text-white'
                            : 'bg-zinc-900 border-zinc-700 text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </div>

                      {ath.avatarUrl &&
                      (ath.avatarUrl.startsWith('http') || ath.avatarUrl.startsWith('data:')) ? (
                        <img
                          src={ath.avatarUrl}
                          alt={ath.name}
                          className="w-9 h-9 rounded-lg object-cover border border-zinc-700 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs font-black text-zinc-200 shrink-0">
                          {initials}
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-black text-white truncate">{ath.name}</span>
                          {showBelt && (
                            <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300">
                              {ath.belt}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-400 truncate mt-0.5">
                          {ath.membershipType || 'Trial Member'}
                        </div>
                        {notice && (
                          <div className="text-[10px] font-mono text-amber-400 mt-0.5">
                            {notice}
                          </div>
                        )}
                      </div>
                    </div>

                    {wasReserved && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold uppercase shrink-0">
                        Reserved
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {overCapacity && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  Only {maxAllowedForGuardian} open mat spot{maxAllowedForGuardian === 1 ? '' : 's'} left in this class. Please select fewer athletes.
                </span>
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-600/15 border border-red-600/40 text-red-300 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-red-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Footer */}
            <div className="pt-3 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="text-[11px] font-mono text-zinc-400 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                <span>
                  {Math.max(0, (classSession.capacity || 30) - nonCandidateBookedCount - selectedIds.length)} spots left after save
                </span>
              </div>

              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={saving}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold uppercase tracking-wider transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || nothingToSubmit || overCapacity}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/25 disabled:opacity-50 transition-colors"
                >
                  {saving
                    ? 'Saving...'
                    : selectedIds.length === 0 && initialReservedIds.length > 0
                    ? 'Clear Reservations'
                    : `Reserve Class (${selectedIds.length})`}
                </button>
              </div>
            </div>
          </>
        )}
      </form>
    </div>
  );
};
