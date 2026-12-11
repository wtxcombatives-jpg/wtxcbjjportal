import React, { useState } from 'react';
import { Clock, ChevronUp, ChevronDown, Check, X, Sparkles } from 'lucide-react';

interface TimePickerWheelProps {
  value: string; // e.g. "6:00 PM - 7:00 PM"
  onChange: (timeStr: string) => void;
  onClose: () => void;
}

export const TimePickerWheel: React.FC<TimePickerWheelProps> = ({
  value,
  onChange,
  onClose,
}) => {
  const parseTimeStr = (str: string) => {
    try {
      const parts = str.split(' - ');
      const parseSingle = (s: string, defaultH: number, defaultAmPm: 'AM' | 'PM') => {
        const match = (s || '').trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
        if (!match) return { h: defaultH, m: 0, ampm: defaultAmPm };
        let h = parseInt(match[1], 10);
        const m = parseInt(match[2], 10);
        const ampm = match[3].toUpperCase();
        return {
          h: isNaN(h) || h < 1 || h > 12 ? defaultH : h,
          m: isNaN(m) ? 0 : m,
          ampm: ampm === 'AM' ? ('AM' as const) : ('PM' as const),
        };
      };
      const start = parseSingle(parts[0], 6, 'PM');
      const end = parseSingle(parts[1], 7, 'PM');
      return { start, end };
    } catch {
      return {
        start: { h: 6, m: 0, ampm: 'PM' as const },
        end: { h: 7, m: 0, ampm: 'PM' as const },
      };
    }
  };

  const initial = parseTimeStr(value || '6:00 PM - 7:00 PM');
  const [startH, setStartH] = useState(initial.start.h);
  const [startM, setStartM] = useState(initial.start.m);
  const [startAmPm, setStartAmPm] = useState<'AM' | 'PM'>(initial.start.ampm);

  const [endH, setEndH] = useState(initial.end.h);
  const [endM, setEndM] = useState(initial.end.m);
  const [endAmPm, setEndAmPm] = useState<'AM' | 'PM'>(initial.end.ampm);

  const [activeTab, setActiveTab] = useState<'start' | 'end'>('start');
  const [mode, setMode] = useState<'wheel' | 'type'>('wheel');
  const [textInput, setTextInput] = useState(value || '6:00 PM - 7:00 PM');

  const hours = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const minutes = [0, 15, 30, 45];

  const fmtMin = (m: number) => String(m).padStart(2, '0');

  const currentFormatted = `${startH}:${fmtMin(startM)} ${startAmPm} - ${endH}:${fmtMin(endM)} ${endAmPm}`;

  const handleApply = () => {
    if (mode === 'type') {
      onChange(textInput.trim() || '6:00 PM - 7:00 PM');
    } else {
      onChange(currentFormatted);
    }
    onClose();
  };

  // Duration Helper: add minutes to Start and set End
  const applyDurationFromStart = (addMinutes: number) => {
    let start24 = startH % 12;
    if (startAmPm === 'PM') start24 += 12;
    const totalMinutes = start24 * 60 + startM + addMinutes;
    const newTotal = (totalMinutes + 24 * 60) % (24 * 60);

    const end24 = Math.floor(newTotal / 60);
    const endMinutes = newTotal % 60;
    const newAmPm: 'AM' | 'PM' = end24 >= 12 ? 'PM' : 'AM';
    let newH = end24 % 12;
    if (newH === 0) newH = 12;

    setEndH(newH);
    // snap to nearest 15 or exact
    setEndM(endMinutes);
    setEndAmPm(newAmPm);
  };

  const shiftHour = (which: 'start' | 'end', dir: number) => {
    if (which === 'start') {
      const idx = hours.indexOf(startH);
      const nextIdx = (idx + dir + hours.length) % hours.length;
      setStartH(hours[nextIdx]);
    } else {
      const idx = hours.indexOf(endH);
      const nextIdx = (idx + dir + hours.length) % hours.length;
      setEndH(hours[nextIdx]);
    }
  };

  const shiftMin = (which: 'start' | 'end', dir: number) => {
    if (which === 'start') {
      let nextM = startM + dir * 15;
      if (nextM >= 60) nextM = 0;
      if (nextM < 0) nextM = 45;
      setStartM(nextM);
    } else {
      let nextM = endM + dir * 15;
      if (nextM >= 60) nextM = 0;
      if (nextM < 0) nextM = 45;
      setEndM(nextM);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-5 sm:p-6 relative shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-red-600/15 border border-red-500/30 flex items-center justify-center text-red-500">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-black uppercase tracking-wide text-white">
                Class Time Picker
              </h3>
              <p className="text-[11px] text-zinc-400">
                Click hour, minutes &amp; AM/PM or type custom range
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Preview Display Card */}
        <div className="bg-zinc-950 border border-red-600/30 rounded-xl p-3.5 flex items-center justify-between shadow-inner">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 font-bold">
              Scheduled Class Window
            </div>
            <div className="text-base sm:text-lg font-black font-mono text-white tracking-wide">
              {mode === 'type' ? textInput || '6:00 PM - 7:00 PM' : currentFormatted}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setStartH(6);
                setStartM(0);
                setStartAmPm('PM');
                setEndH(7);
                setEndM(0);
                setEndAmPm('PM');
                setTextInput('6:00 PM - 7:00 PM');
              }}
              title="Reset to default 6:00 PM - 7:00 PM"
              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-300 font-mono"
            >
              Default (6-7 PM)
            </button>
          </div>
        </div>

        {/* Mode Toggle: Wheel Picker vs Type In */}
        <div className="flex items-center bg-zinc-950 p-1 rounded-xl border border-zinc-800">
          <button
            type="button"
            onClick={() => setMode('wheel')}
            className={`flex-1 py-1.5 text-xs font-bold uppercase rounded-lg transition-colors ${
              mode === 'wheel' ? 'bg-red-600 text-white shadow' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Click &amp; Wheel Picker
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('type');
              setTextInput(currentFormatted);
            }}
            className={`flex-1 py-1.5 text-xs font-bold uppercase rounded-lg transition-colors ${
              mode === 'type' ? 'bg-red-600 text-white shadow' : 'text-zinc-400 hover:text-white'
            }`}
          >
            Type Custom Time
          </button>
        </div>

        {mode === 'wheel' ? (
          <div className="space-y-4">
            {/* Quick Duration Shortcuts */}
            <div className="flex items-center justify-between gap-2 p-2 rounded-xl bg-zinc-950/70 border border-zinc-800/80">
              <span className="text-[10px] font-mono uppercase text-zinc-400 font-bold flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-red-500" /> Duration:
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyDurationFromStart(60)}
                  className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200"
                >
                  1 Hour (Default)
                </button>
                <button
                  type="button"
                  onClick={() => applyDurationFromStart(90)}
                  className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200"
                >
                  1.5 Hours
                </button>
                <button
                  type="button"
                  onClick={() => applyDurationFromStart(45)}
                  className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-bold text-zinc-200"
                >
                  45 Mins
                </button>
              </div>
            </div>

            {/* Start / End Time Switcher Tabs */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('start')}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  activeTab === 'start'
                    ? 'bg-red-600/10 border-red-600/50 shadow-sm'
                    : 'bg-zinc-950 border-zinc-800/80 hover:border-zinc-700'
                }`}
              >
                <div className="text-[10px] font-mono uppercase font-bold text-zinc-400">
                  Step 1: Start Time
                </div>
                <div className="text-base font-black font-mono text-red-400">
                  {startH}:{fmtMin(startM)} {startAmPm}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('end')}
                className={`p-2.5 rounded-xl border text-left transition-all ${
                  activeTab === 'end'
                    ? 'bg-emerald-600/10 border-emerald-600/50 shadow-sm'
                    : 'bg-zinc-950 border-zinc-800/80 hover:border-zinc-700'
                }`}
              >
                <div className="text-[10px] font-mono uppercase font-bold text-zinc-400">
                  Step 2: End Time
                </div>
                <div className="text-base font-black font-mono text-emerald-400">
                  {endH}:{fmtMin(endM)} {endAmPm}
                </div>
              </button>
            </div>

            {/* Wheel & Click Selector for Selected Step */}
            {activeTab === 'start' ? (
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-red-400 tracking-wider">
                    Adjust Start Time
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400">
                    Currently:{' '}
                    <strong className="text-white">
                      {startH}:{fmtMin(startM)} {startAmPm}
                    </strong>
                  </span>
                </div>

                {/* Counter / Wheel Rows with Up/Down buttons */}
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  {/* Hour Wheel */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 flex flex-col items-center justify-between">
                    <button
                      type="button"
                      onClick={() => shiftHour('start', 1)}
                      className="p-1 text-zinc-400 hover:text-white"
                      title="Next hour"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <span className="text-2xl font-black text-white font-mono my-1">{startH}</span>
                    <button
                      type="button"
                      onClick={() => shiftHour('start', -1)}
                      className="p-1 text-zinc-400 hover:text-white"
                      title="Previous hour"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] uppercase font-bold text-zinc-500 mt-1">Hour</span>
                  </div>

                  {/* Minute Wheel */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 flex flex-col items-center justify-between">
                    <button
                      type="button"
                      onClick={() => shiftMin('start', 1)}
                      className="p-1 text-zinc-400 hover:text-white"
                      title="Next 15 min"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <span className="text-2xl font-black text-white font-mono my-1">
                      {fmtMin(startM)}
                    </span>
                    <button
                      type="button"
                      onClick={() => shiftMin('start', -1)}
                      className="p-1 text-zinc-400 hover:text-white"
                      title="Previous 15 min"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] uppercase font-bold text-zinc-500 mt-1">
                      Minute
                    </span>
                  </div>

                  {/* AM / PM Toggle */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 flex flex-col items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setStartAmPm(startAmPm === 'AM' ? 'PM' : 'AM')}
                      className="p-1 text-zinc-400 hover:text-white"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <span className="text-2xl font-black text-red-400 font-mono my-1">
                      {startAmPm}
                    </span>
                    <button
                      type="button"
                      onClick={() => setStartAmPm(startAmPm === 'AM' ? 'PM' : 'AM')}
                      className="p-1 text-zinc-400 hover:text-white"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] uppercase font-bold text-zinc-500 mt-1">
                      AM / PM
                    </span>
                  </div>
                </div>

                {/* Click and Select Hour (1-12) */}
                <div>
                  <div className="text-[10px] font-mono uppercase text-zinc-400 font-bold mb-1.5">
                    Click to Select Hour:
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
                    {hours.map((h) => (
                      <button
                        key={`start-h-${h}`}
                        type="button"
                        onClick={() => setStartH(h)}
                        className={`py-1.5 rounded-lg font-mono text-xs font-bold transition-all ${
                          startH === h
                            ? 'bg-red-600 text-white shadow-sm font-black'
                            : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                        }`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Click and Select Minutes & AM/PM */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-zinc-400 font-bold mb-1.5">
                      Click Minute:
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {minutes.map((m) => (
                        <button
                          key={`start-m-${m}`}
                          type="button"
                          onClick={() => setStartM(m)}
                          className={`py-1.5 rounded-lg font-mono text-xs font-bold transition-all ${
                            startM === m
                              ? 'bg-red-600 text-white shadow-sm font-black'
                              : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                          }`}
                        >
                          :{fmtMin(m)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase text-zinc-400 font-bold mb-1.5">
                      Click AM / PM:
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setStartAmPm('AM')}
                        className={`py-1.5 rounded-lg font-mono text-xs font-bold transition-all ${
                          startAmPm === 'AM'
                            ? 'bg-red-600 text-white shadow-sm font-black'
                            : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                        }`}
                      >
                        AM
                      </button>
                      <button
                        type="button"
                        onClick={() => setStartAmPm('PM')}
                        className={`py-1.5 rounded-lg font-mono text-xs font-bold transition-all ${
                          startAmPm === 'PM'
                            ? 'bg-red-600 text-white shadow-sm font-black'
                            : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                        }`}
                      >
                        PM
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase text-emerald-400 tracking-wider">
                    Adjust End Time
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400">
                    Currently:{' '}
                    <strong className="text-white">
                      {endH}:{fmtMin(endM)} {endAmPm}
                    </strong>
                  </span>
                </div>

                {/* Counter / Wheel Rows with Up/Down buttons */}
                <div className="grid grid-cols-3 gap-2.5 text-center">
                  {/* Hour Wheel */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 flex flex-col items-center justify-between">
                    <button
                      type="button"
                      onClick={() => shiftHour('end', 1)}
                      className="p-1 text-zinc-400 hover:text-white"
                      title="Next hour"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <span className="text-2xl font-black text-white font-mono my-1">{endH}</span>
                    <button
                      type="button"
                      onClick={() => shiftHour('end', -1)}
                      className="p-1 text-zinc-400 hover:text-white"
                      title="Previous hour"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] uppercase font-bold text-zinc-500 mt-1">Hour</span>
                  </div>

                  {/* Minute Wheel */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 flex flex-col items-center justify-between">
                    <button
                      type="button"
                      onClick={() => shiftMin('end', 1)}
                      className="p-1 text-zinc-400 hover:text-white"
                      title="Next 15 min"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <span className="text-2xl font-black text-white font-mono my-1">
                      {fmtMin(endM)}
                    </span>
                    <button
                      type="button"
                      onClick={() => shiftMin('end', -1)}
                      className="p-1 text-zinc-400 hover:text-white"
                      title="Previous 15 min"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] uppercase font-bold text-zinc-500 mt-1">
                      Minute
                    </span>
                  </div>

                  {/* AM / PM Toggle */}
                  <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-2 flex flex-col items-center justify-between">
                    <button
                      type="button"
                      onClick={() => setEndAmPm(endAmPm === 'AM' ? 'PM' : 'AM')}
                      className="p-1 text-zinc-400 hover:text-white"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <span className="text-2xl font-black text-emerald-400 font-mono my-1">
                      {endAmPm}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEndAmPm(endAmPm === 'AM' ? 'PM' : 'AM')}
                      className="p-1 text-zinc-400 hover:text-white"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <span className="text-[10px] uppercase font-bold text-zinc-500 mt-1">
                      AM / PM
                    </span>
                  </div>
                </div>

                {/* Click and Select Hour (1-12) */}
                <div>
                  <div className="text-[10px] font-mono uppercase text-zinc-400 font-bold mb-1.5">
                    Click to Select Hour:
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
                    {hours.map((h) => (
                      <button
                        key={`end-h-${h}`}
                        type="button"
                        onClick={() => setEndH(h)}
                        className={`py-1.5 rounded-lg font-mono text-xs font-bold transition-all ${
                          endH === h
                            ? 'bg-emerald-600 text-white shadow-sm font-black'
                            : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                        }`}
                      >
                        {h}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Click and Select Minutes & AM/PM */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="text-[10px] font-mono uppercase text-zinc-400 font-bold mb-1.5">
                      Click Minute:
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {minutes.map((m) => (
                        <button
                          key={`end-m-${m}`}
                          type="button"
                          onClick={() => setEndM(m)}
                          className={`py-1.5 rounded-lg font-mono text-xs font-bold transition-all ${
                            endM === m
                              ? 'bg-emerald-600 text-white shadow-sm font-black'
                              : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                          }`}
                        >
                          :{fmtMin(m)}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] font-mono uppercase text-zinc-400 font-bold mb-1.5">
                      Click AM / PM:
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEndAmPm('AM')}
                        className={`py-1.5 rounded-lg font-mono text-xs font-bold transition-all ${
                          endAmPm === 'AM'
                            ? 'bg-emerald-600 text-white shadow-sm font-black'
                            : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                        }`}
                      >
                        AM
                      </button>
                      <button
                        type="button"
                        onClick={() => setEndAmPm('PM')}
                        className={`py-1.5 rounded-lg font-mono text-xs font-bold transition-all ${
                          endAmPm === 'PM'
                            ? 'bg-emerald-600 text-white shadow-sm font-black'
                            : 'bg-zinc-900 text-zinc-300 hover:bg-zinc-800 border border-zinc-800'
                        }`}
                      >
                        PM
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3 bg-zinc-950 border border-zinc-800 rounded-xl p-4">
            <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300">
              Type Class Time Range
            </label>
            <input
              type="text"
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
              placeholder="e.g. 6:00 PM - 7:00 PM"
              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-red-600"
            />
            <p className="text-[11px] text-zinc-500">
              Type any formatted time range, e.g. <span className="font-mono text-zinc-400">6:00 PM - 7:00 PM</span> or <span className="font-mono text-zinc-400">12:00 PM - 1:00 PM</span>.
            </p>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-2 border-t border-zinc-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-white uppercase tracking-wider"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleApply}
            className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-black text-white uppercase tracking-wider shadow-lg shadow-red-600/30 flex items-center gap-1.5"
          >
            <Check className="w-4 h-4" />
            <span>Apply Time</span>
          </button>
        </div>
      </div>
    </div>
  );
};
