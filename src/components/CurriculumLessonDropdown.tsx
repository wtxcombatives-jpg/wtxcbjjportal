import React, { useState, useRef, useEffect, useMemo } from 'react';
import { CurriculumProgram, CurriculumLesson } from '../types';
import { BookOpen, ChevronDown, Search, X, Check, Trash2 } from 'lucide-react';

export function parseLessonNumber(title: string, fallbackOrder: number = 0): number {
  const match = title.match(/Lesson\s*(\d+)/i);
  if (match) {
    return parseInt(match[1], 10);
  }
  return fallbackOrder;
}

export interface FlattenedLessonItem {
  programId: string;
  programName: string;
  categoryId: string;
  categoryName: string;
  lesson: CurriculumLesson;
  lessonNumber: number;
}

export interface CurriculumLessonDropdownProps {
  programId: string;
  techniqueId: string;
  techniqueTitle?: string;
  curriculumPrograms: CurriculumProgram[];
  onSelectProgram: (progId: string) => void;
  onSelectTechnique: (techId: string, techTitle: string) => void;
  label?: string;
  slotNumber?: 1 | 2;
  onRemoveSlot?: () => void;
  className?: string;
}

export const CurriculumLessonDropdown: React.FC<CurriculumLessonDropdownProps> = ({
  programId,
  techniqueId,
  techniqueTitle,
  curriculumPrograms,
  onSelectProgram,
  onSelectTechnique,
  label,
  slotNumber = 1,
  onRemoveSlot,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const activeProgram = useMemo(
    () => curriculumPrograms.find((p) => p.id === programId) || null,
    [curriculumPrograms, programId]
  );

  // Flatten and sort lessons in strict order from Lesson 1: to the last lesson
  const allOrderedLessons = useMemo(() => {
    if (!activeProgram) return [];
    const items: FlattenedLessonItem[] = [];

    const categories = [...activeProgram.categories].sort(
      (a, b) => (a.order ?? 0) - (b.order ?? 0)
    );

    categories.forEach((cat) => {
      cat.lessons.forEach((les, idx) => {
        const num = parseLessonNumber(les.title, les.order ?? idx + 1);
        items.push({
          programId: activeProgram.id,
          programName: activeProgram.name,
          categoryId: cat.id,
          categoryName: cat.name,
          lesson: les,
          lessonNumber: num,
        });
      });
    });

    // Sort strictly from Lesson 1 to the last lesson in that section
    items.sort((a, b) => {
      if (a.lessonNumber !== b.lessonNumber) {
        return a.lessonNumber - b.lessonNumber;
      }
      return (a.lesson.order ?? 0) - (b.lesson.order ?? 0);
    });

    return items;
  }, [activeProgram]);

  // Real-time search filter matching Technique Name (e.g., "Armbar")
  const filteredLessons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return allOrderedLessons;

    return allOrderedLessons.filter((item) => {
      const fullTitle = item.lesson.title.toLowerCase();
      const catName = item.categoryName.toLowerCase();
      // Match technique name inside or outside the "Lesson X:" prefix
      return fullTitle.includes(q) || catName.includes(q);
    });
  }, [allOrderedLessons, searchQuery]);

  // Click outside to close
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Focus search input on open
  useEffect(() => {
    if (isOpen && searchInputRef.current) {
      searchInputRef.current.focus();
    }
  }, [isOpen]);

  const selectedLessonItem = useMemo(() => {
    if (!techniqueId) return null;
    return allOrderedLessons.find((l) => l.lesson.id === techniqueId) || null;
  }, [allOrderedLessons, techniqueId]);

  const displayTitle =
    techniqueTitle || selectedLessonItem?.lesson.title || 'Select Lesson Taught...';

  return (
    <div
      ref={dropdownRef}
      className={`p-3 rounded-xl bg-zinc-950 border border-zinc-800 space-y-2.5 transition-all ${className}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-blue-400">
          <BookOpen className="w-3.5 h-3.5 text-blue-400" />
          <span>
            {label ||
              (slotNumber === 2
                ? 'Curriculum Technique Being Taught (Second Lesson)'
                : 'Curriculum Technique Being Taught')}
          </span>
        </div>
        {slotNumber === 2 && onRemoveSlot && (
          <button
            type="button"
            onClick={onRemoveSlot}
            className="text-[10px] font-bold text-red-400 hover:text-red-300 uppercase flex items-center gap-1 transition-colors"
            title="Remove second lesson"
          >
            <Trash2 className="w-3 h-3" />
            <span>Remove</span>
          </button>
        )}
      </div>

      <div className="space-y-2">
        {/* Step 1: Program Selector */}
        <div>
          <label className="block text-[9px] font-mono uppercase tracking-wider text-zinc-500 mb-1">
            Curriculum Program
          </label>
          <select
            value={programId}
            onChange={(e) => {
              const nextProgId = e.target.value;
              onSelectProgram(nextProgId);
              onSelectTechnique('', '');
              setSearchQuery('');
            }}
            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-white focus:outline-none focus:border-red-600"
          >
            <option value="">General Class (Optional — No Technique Link)</option>
            {curriculumPrograms.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.beltLevel} Belt)
              </option>
            ))}
          </select>
        </div>

        {/* Step 2: Searchable Lesson Dropdown with Search Bar at Top */}
        <div>
          <label className="block text-[9px] font-mono uppercase tracking-wider text-zinc-500 mb-1">
            Technique Covered (Ordered Lesson 1 to Last)
          </label>

          <div className="relative">
            <button
              type="button"
              disabled={!programId}
              onClick={() => setIsOpen((prev) => !prev)}
              className="w-full bg-zinc-900 hover:bg-zinc-850 disabled:opacity-50 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-white font-medium flex items-center justify-between gap-2 text-left transition-colors"
            >
              <span className={`truncate ${techniqueId ? 'font-bold text-white' : 'text-zinc-400'}`}>
                {programId ? displayTitle : 'Pick a Curriculum Program first'}
              </span>
              <ChevronDown
                className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform ${
                  isOpen ? 'rotate-180 text-white' : ''
                }`}
              />
            </button>

            {/* Dropdown Menu Container */}
            {isOpen && programId && (
              <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-zinc-900 border border-zinc-700 rounded-xl shadow-2xl overflow-hidden divide-y divide-zinc-800 animate-scaleUp">
                {/* Search Bar at the Top */}
                <div className="p-2.5 bg-zinc-950 border-b border-zinc-800 sticky top-0 z-10">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-2.5" />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search lesson by technique name (e.g. Armbar)..."
                      className="w-full bg-zinc-900 border border-zinc-700 rounded-lg pl-9 pr-8 py-1.5 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-600 font-mono"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-2 text-zinc-400 hover:text-white"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Lesson List in Order from Lesson 1 to Last */}
                <div className="max-h-64 overflow-y-auto divide-y divide-zinc-800/60 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectTechnique('', '');
                      setIsOpen(false);
                      setSearchQuery('');
                    }}
                    className="w-full px-3 py-2 text-left text-xs font-mono text-zinc-400 hover:bg-zinc-800 hover:text-white rounded-lg flex items-center justify-between"
                  >
                    <span>None (Clear Lesson Selection)</span>
                    {!techniqueId && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                  </button>

                  {filteredLessons.length === 0 ? (
                    <div className="px-3 py-4 text-center text-xs font-mono text-zinc-500">
                      No lessons found matching &ldquo;{searchQuery}&rdquo;.
                    </div>
                  ) : (
                    filteredLessons.map((item) => {
                      const isSelected = item.lesson.id === techniqueId;
                      return (
                        <button
                          key={item.lesson.id}
                          type="button"
                          onClick={() => {
                            onSelectTechnique(item.lesson.id, item.lesson.title);
                            setIsOpen(false);
                            setSearchQuery('');
                          }}
                          className={`w-full px-3 py-2 text-left rounded-lg transition-colors flex items-center justify-between gap-2 ${
                            isSelected
                              ? 'bg-blue-600/20 text-white font-bold border border-blue-500/40'
                              : 'text-zinc-200 hover:bg-zinc-800/90 hover:text-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              {item.lesson.title}
                            </div>
                            <div className="text-[10px] font-mono text-zinc-400 mt-0.5 truncate">
                              {item.programName} &middot; {item.categoryName}
                            </div>
                          </div>
                          {isSelected && (
                            <Check className="w-4 h-4 text-blue-400 shrink-0" />
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
