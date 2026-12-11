import React, { useState } from 'react';
import { TrainingLog } from '../types';
import { FileText, Plus, Calendar, Users, Award, X } from 'lucide-react';

interface TrainingJournalProps {
  logs: TrainingLog[];
  onAddLog: (log: TrainingLog) => void;
}

export const TrainingJournal: React.FC<TrainingJournalProps> = ({ logs, onAddLog }) => {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [partner, setPartner] = useState('');
  const [roundCount, setRoundCount] = useState(5);
  const [submissionsGot, setSubmissionsGot] = useState(2);
  const [submissionsGiven, setSubmissionsGiven] = useState(1);
  const [focusArea, setFocusArea] = useState('Guard Passing');
  const [notes, setNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!partner.trim() || !notes.trim()) return;

    const newLog: TrainingLog = {
      id: `log-${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      partner,
      roundCount: Number(roundCount),
      submissionsGot: Number(submissionsGot),
      submissionsGiven: Number(submissionsGiven),
      focusArea,
      notes,
    };

    onAddLog(newLog);
    setIsModalOpen(false);
    setPartner('');
    setNotes('');
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-wide text-white">Sparring & Training Journal</h1>
          <p className="text-xs text-zinc-400 mt-1">Record your training notes, sparring partners, and technical breakthroughs.</p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="px-5 py-3 bg-red-600 hover:bg-red-500 text-white font-black uppercase tracking-wider rounded-xl text-xs transition-colors flex items-center gap-2 shadow-lg shadow-red-600/30"
        >
          <Plus className="w-4 h-4" />
          <span>New Training Log</span>
        </button>
      </div>

      {/* Logs List */}
      <div className="space-y-4">
        {logs.map((log) => (
          <div key={log.id} className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-zinc-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 font-black text-sm font-mono">
                  {log.roundCount}R
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white uppercase tracking-wide">Partner: {log.partner}</h3>
                  <div className="text-xs text-zinc-400 font-mono flex items-center gap-2 mt-0.5">
                    <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                    <span>{log.date}</span>
                    <span>·</span>
                    <span className="text-red-400 font-bold">{log.focusArea}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs font-mono">
                <span className="px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold">
                  {log.submissionsGot} Submissions Caught
                </span>
                <span className="px-2.5 py-1 rounded-md bg-zinc-800 text-zinc-400">
                  {log.submissionsGiven} Given Up
                </span>
              </div>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed bg-zinc-950/60 p-4 rounded-xl border border-zinc-800 font-mono">
              {log.notes}
            </p>
          </div>
        ))}
      </div>

      {logs.length === 0 && (
        <div className="text-center py-12 bg-zinc-900 border border-zinc-800 rounded-2xl">
          <p className="text-sm text-zinc-400">No training logs recorded yet. Start tracking your mat sessions!</p>
        </div>
      )}

      {/* Add Log Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-6 relative shadow-2xl">
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>

            <h2 className="text-lg font-black uppercase tracking-wide text-white mb-4">Log Training Session</h2>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">Sparring Partner / Instructor</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Coach Jerimie Fry / David R."
                  value={partner}
                  onChange={(e) => setPartner(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">Rounds</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={roundCount}
                    onChange={(e) => setRoundCount(Number(e.target.value))}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-red-600 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">Subs Caught</label>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    value={submissionsGot}
                    onChange={(e) => setSubmissionsGot(Number(e.target.value))}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-red-600 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">Subs Given</label>
                  <input
                    type="number"
                    min="0"
                    max="20"
                    value={submissionsGiven}
                    onChange={(e) => setSubmissionsGiven(Number(e.target.value))}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-red-600 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">Primary Focus Area</label>
                <select
                  value={focusArea}
                  onChange={(e) => setFocusArea(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-red-600"
                >
                  <option value="Guard Passing">Guard Passing</option>
                  <option value="Guard Retention">Guard Retention</option>
                  <option value="Takedowns & Wrestling">Takedowns & Wrestling</option>
                  <option value="Submissions & Escapes">Submissions & Escapes</option>
                  <option value="Open Mat Sparring">Open Mat Sparring</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1">Detailed Notes & Takeaways</label>
                <textarea
                  required
                  rows={4}
                  placeholder="What positions did you struggle with? What techniques clicked?"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-sm text-white placeholder-zinc-600 focus:outline-none focus:border-red-600 resize-none font-mono text-xs"
                />
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-colors shadow-lg shadow-red-600/30"
                >
                  Save Log
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
