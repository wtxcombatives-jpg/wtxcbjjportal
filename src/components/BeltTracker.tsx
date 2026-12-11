import React, { useState } from 'react';
import { BeltRequirementItem } from '../types';
import { Award, CheckCircle2, Circle, Plus } from 'lucide-react';

interface BeltTrackerProps {
  requirements: BeltRequirementItem[];
  onToggleRequirement: (id: string) => void;
  onAddRequirement: (req: BeltRequirementItem) => void;
  canEditCurriculum?: boolean;
}

export const BeltTracker: React.FC<BeltTrackerProps> = ({
  requirements,
  onToggleRequirement,
  onAddRequirement,
  canEditCurriculum = false,
}) => {
  const [newReqText, setNewReqText] = useState('');
  const [newReqCategory, setNewReqCategory] = useState<'Technique' | 'Sparring' | 'Attendance' | 'Mindset'>('Technique');

  const completedCount = requirements.filter(r => r.completed).length;
  const progressPercent = Math.round((completedCount / (requirements.length || 1)) * 100);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReqText.trim()) return;
    const newReq: BeltRequirementItem = {
      id: `req-${Date.now()}`,
      belt: 'Blue',
      requirement: newReqText,
      category: newReqCategory,
      completed: false,
    };
    onAddRequirement(newReq);
    setNewReqText('');
  };

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-2xl font-black uppercase tracking-wide text-white">Belt & Stripe Promotion Tracker</h1>
        <p className="text-xs text-zinc-400 mt-1">Track your progress toward your next stripe and belt grading evaluation.</p>
      </div>

      {/* Progress Overview Card */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
              <Award className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black uppercase tracking-wide text-white">Blue Belt Promotion Checklist</h2>
              <p className="text-xs text-zinc-400 font-mono">WTX Combatives Curriculum Standards</p>
            </div>
          </div>
          <div className="text-right">
            <div className="text-2xl font-black text-red-500 font-mono">{progressPercent}%</div>
            <div className="text-xs text-zinc-400 font-mono">{completedCount} of {requirements.length} completed</div>
          </div>
        </div>

        <div className="w-full bg-zinc-950 rounded-full h-3 overflow-hidden border border-zinc-800">
          <div className="bg-red-600 h-full rounded-full transition-all duration-500" style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      {/* Requirements List */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-sm space-y-4">
        <h3 className="text-sm font-black uppercase tracking-wider text-zinc-300">Promotion Requirements</h3>

        <div className="space-y-3">
          {requirements.map((req) => (
            <div
              key={req.id}
              onClick={() => onToggleRequirement(req.id)}
              className={`p-4 rounded-xl border transition-all flex items-center justify-between cursor-pointer ${req.completed ? 'bg-emerald-500/[0.03] border-emerald-500/30' : 'bg-zinc-950/60 border-zinc-800 hover:border-zinc-700'}`}
            >
              <div className="flex items-center gap-3">
                <button className="text-red-500 focus:outline-none">
                  {req.completed ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 fill-emerald-400/10" />
                  ) : (
                    <Circle className="w-5 h-5 text-zinc-600" />
                  )}
                </button>
                <div>
                  <div className={`text-sm font-bold ${req.completed ? 'text-zinc-400 line-through' : 'text-white'}`}>
                    {req.requirement}
                  </div>
                  <div className="text-xs text-zinc-500 font-mono mt-0.5">Category: {req.category}</div>
                </div>
              </div>

              <span className={`text-xs px-2.5 py-1 rounded-md font-bold uppercase tracking-wider ${req.completed ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-zinc-800 text-zinc-400'}`}>
                {req.completed ? 'Completed' : 'Pending'}
              </span>
            </div>
          ))}
        </div>

        {/* Add curriculum requirement (Coaches & Admins only — saved to backend sheet) */}
        {canEditCurriculum && (
          <form onSubmit={handleAdd} className="pt-4 border-t border-zinc-800 flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              placeholder="Add academy curriculum requirement..."
              value={newReqText}
              onChange={(e) => setNewReqText(e.target.value)}
              className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
            />
            <select
              value={newReqCategory}
              onChange={(e) => setNewReqCategory(e.target.value as any)}
              className="bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-xs text-zinc-300 focus:outline-none focus:border-red-600"
            >
              <option value="Technique">Technique</option>
              <option value="Sparring">Sparring</option>
              <option value="Attendance">Attendance</option>
              <option value="Mindset">Mindset</option>
            </select>
            <button
              type="submit"
              className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white font-black uppercase tracking-wider rounded-xl text-xs transition-colors flex items-center justify-center gap-1.5 shadow-lg shadow-red-600/30"
            >
              <Plus className="w-4 h-4" />
              <span>Add to Curriculum</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
