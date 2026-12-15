import React, { useMemo, useState } from 'react';
import {
  CurriculumCategory,
  CurriculumLesson,
  CurriculumProgram,
  UserProfile,
  VideoEntry,
} from '../types';
import { stripLessonPrefixForSearch } from '../data/curriculumSeed';
import { canUserWatchVideo } from '../utils/videoAccess';
import { isNoBeltRankUser } from '../utils/menuPermissions';
import { VideoPlayerModal } from './VideoPlayerModal';
import {
  BookOpen,
  ChevronRight,
  ArrowLeft,
  Search,
  Check,
  Play,
  X,
} from 'lucide-react';

interface CurriculumViewProps {
  currentUser: UserProfile;
  curriculumPrograms: CurriculumProgram[];
  videoEntries?: VideoEntry[];
  onUpdateMemberProgress?: (
    userId: string,
    progress: Record<string, number>
  ) => Promise<void>;
  targetUser?: UserProfile;
  onCloseModal?: () => void;
  isModal?: boolean;
}

interface FlattenedLesson {
  program: CurriculumProgram;
  category: CurriculumCategory;
  lesson: CurriculumLesson;
}

export const CurriculumView: React.FC<CurriculumViewProps> = ({
  currentUser,
  curriculumPrograms,
  videoEntries = [],
  onUpdateMemberProgress,
  targetUser: propTargetUser,
  onCloseModal,
  isModal = false,
}) => {
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewingLesson, setViewingLesson] = useState<FlattenedLesson | null>(null);
  const [playingVideo, setPlayingVideo] = useState<VideoEntry | null>(null);
  const [busySaving, setBusySaving] = useState(false);

  // Member Curriculum view ALWAYS shows the active athlete's own attendance-earned checkmarks.
  // Manual overrides are permitted ONLY when Admin/Coach opens the Roster Athlete modal (isModal).
  const activeAthlete = propTargetUser || currentUser;
  const athleteProgress: Record<string, number> = activeAthlete.techniqueProgress || {};
  const canManualOverride = Boolean(isModal && onUpdateMemberProgress);

  const sortedPrograms = useMemo(
    () => [...curriculumPrograms].sort((a, b) => a.order - b.order),
    [curriculumPrograms]
  );

  const getProgramLessons = (prog: CurriculumProgram): FlattenedLesson[] => {
    const out: FlattenedLesson[] = [];
    const cats = [...(prog.categories || [])].sort((a, b) => a.order - b.order);
    cats.forEach((cat) => {
      const lessons = [...(cat.lessons || [])].sort((a, b) => a.order - b.order);
      lessons.forEach((lesson) => {
        out.push({ program: prog, category: cat, lesson });
      });
    });
    return out;
  };

  const calculateCompletionPercent = (lessons: CurriculumLesson[]): number => {
    if (!lessons || lessons.length === 0) return 0;
    const maxMarks = lessons.length * 3;
    const earnedMarks = lessons.reduce((acc, l) => {
      const marks = Math.min(3, Math.max(0, athleteProgress[l.id] || 0));
      return acc + marks;
    }, 0);
    return Math.min(100, Math.round((earnedMarks / maxMarks) * 100));
  };

  const programGroups = useMemo(() => {
    const fundamentals = sortedPrograms.filter(
      (p) =>
        p.id === 'curriculum-fundamentals' ||
        !p.name.toLowerCase().includes('master')
    );
    const masterClasses = sortedPrograms.filter((p) =>
      p.name.toLowerCase().includes('master')
    );
    const groups: Array<{ groupTitle: string; programs: CurriculumProgram[] }> = [];
    if (fundamentals.length > 0) {
      groups.push({ groupTitle: 'Fundamental Combatives', programs: fundamentals });
    }
    if (masterClasses.length > 0) {
      groups.push({ groupTitle: 'Master Class', programs: masterClasses });
    }
    return groups;
  }, [sortedPrograms]);

  const activeProgram = sortedPrograms.find((p) => p.id === selectedProgramId) || null;

  const allFlattenedLessons = useMemo(
    () => sortedPrograms.flatMap((p) => getProgramLessons(p)),
    [sortedPrograms]
  );

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allFlattenedLessons.filter(
      (item) =>
        item.lesson.title.toLowerCase().includes(q) ||
        item.category.name.toLowerCase().includes(q) ||
        item.program.name.toLowerCase().includes(q) ||
        (item.lesson.description || '').toLowerCase().includes(q)
    );
  }, [allFlattenedLessons, searchQuery]);

  const activeProgramCategories = useMemo(() => {
    if (!activeProgram) return [];
    return [...(activeProgram.categories || [])].sort((a, b) => a.order - b.order);
  }, [activeProgram]);

  const activeProgramDisplayedLessons = useMemo(() => {
    if (!activeProgram) return [];
    if (selectedCategoryId === 'all') {
      return getProgramLessons(activeProgram).sort(
        (a, b) => a.lesson.order - b.lesson.order
      );
    }
    const cat = activeProgramCategories.find((c) => c.id === selectedCategoryId);
    if (!cat) return [];
    return [...(cat.lessons || [])]
      .sort((a, b) => a.order - b.order)
      .map((lesson) => ({ program: activeProgram, category: cat, lesson }));
  }, [activeProgram, activeProgramCategories, selectedCategoryId]);

  const handleToggleCheckmark = async (lessonId: string, slotIndex: number) => {
    if (!canManualOverride || !onUpdateMemberProgress) return;
    const currentCount = athleteProgress[lessonId] || 0;
    const newCount = currentCount === slotIndex ? slotIndex - 1 : slotIndex;
    const updatedProgress: Record<string, number> = {
      ...athleteProgress,
      [lessonId]: newCount,
    };

    setBusySaving(true);
    try {
      await onUpdateMemberProgress(activeAthlete.id, updatedProgress);
    } finally {
      setBusySaving(false);
    }
  };

  const getMatchingVideosForLesson = (lessonTitle: string): VideoEntry[] => {
    const cleanTarget = stripLessonPrefixForSearch(lessonTitle);
    if (!cleanTarget) return [];
    return videoEntries.filter((v) => {
      if (!canUserWatchVideo(activeAthlete, v, isModal)) return false;
      const cleanTech = stripLessonPrefixForSearch(v.techniqueName || '');
      const cleanTitle = stripLessonPrefixForSearch(v.title || '');
      return (
        cleanTech === cleanTarget ||
        (cleanTech.length >= 4 && cleanTarget.includes(cleanTech)) ||
        (cleanTarget.length >= 4 && cleanTech.includes(cleanTarget)) ||
        (cleanTarget.length >= 4 && cleanTitle.includes(cleanTarget))
      );
    });
  };

  return (
    <div className={`space-y-6 ${isModal ? 'p-1' : 'pb-16'}`}>
      {/* Header bar */}
      <div className="wtx-hero flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide text-white">
            {isModal ? `Curriculum — ${activeAthlete.name}` : 'Curriculum'}
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            {isModal
              ? `${!isNoBeltRankUser(activeAthlete) ? `${activeAthlete.belt} Belt · ` : ''}${activeAthlete.attendanceCount || 0} classes attended`
              : `${activeAthlete.name}${!isNoBeltRankUser(activeAthlete) ? ` · ${activeAthlete.belt} Belt` : ''} · ${
                  activeAthlete.attendanceCount || 0
                } classes attended`}
          </p>
        </div>

        {isModal && onCloseModal && (
          <button
            type="button"
            onClick={onCloseModal}
            className="p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white shrink-0 self-start sm:self-center"
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* SCREEN 1: PROGRAMS OVERVIEW */}
      {!activeProgram && (
        <div className="space-y-8">
          {/* Search bar */}
          <div className="relative w-full">
            <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-3.5" />
            <input
              type="text"
              placeholder="Search all curriculum lessons..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-zinc-900/90 border border-zinc-800 rounded-2xl pl-11 pr-4 py-3 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600 transition-colors shadow-sm"
            />
          </div>

          {searchQuery.trim() ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
                <span>
                  Search results for &ldquo;{searchQuery}&rdquo; ({searchResults.length}{' '}
                  {searchResults.length === 1 ? 'lesson' : 'lessons'})
                </span>
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-red-400 hover:underline font-bold"
                >
                  Clear Search
                </button>
              </div>

              <div className="space-y-2">
                {searchResults.map((item, idx) => {
                  const marks = athleteProgress[item.lesson.id] || 0;
                  return (
                    <div
                      key={item.lesson.id}
                      className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-7 h-7 rounded-full bg-black border border-zinc-700 flex items-center justify-center font-bold text-xs text-white shrink-0 font-mono">
                          {idx + 1}
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">
                            {item.lesson.title}
                          </div>
                          <div className="text-[10px] text-zinc-400 font-mono truncate">
                            {item.program.name} · {item.category.name} · {item.program.beltLevel} Belt
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="flex items-center gap-1.5">
                          {[1, 2, 3].map((slot) => {
                            const isChecked = slot <= marks;
                            return (
                              <button
                                key={slot}
                                type="button"
                                disabled={!canManualOverride || busySaving}
                                onClick={() => handleToggleCheckmark(item.lesson.id, slot)}
                                className={`w-6 h-6 rounded-full border transition-all flex items-center justify-center font-bold text-[10px] ${
                                  isChecked
                                    ? 'bg-emerald-500 text-zinc-950 border-emerald-400 shadow-sm shadow-emerald-500/20'
                                    : 'bg-zinc-800/80 text-zinc-600 border-zinc-700/60'
                                } ${
                                  canManualOverride
                                    ? 'cursor-pointer hover:scale-110 active:scale-95'
                                    : 'cursor-default'
                                }`}
                                title={
                                  canManualOverride
                                    ? `Admin: Click to set mark ${slot}`
                                    : `Class Session ${slot}: ${isChecked ? 'Completed' : 'Pending'}`
                                }
                              >
                                {isChecked ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : ''}
                              </button>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={() => setViewingLesson(item)}
                          className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
                          title="View lesson details & videos"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}

                {searchResults.length === 0 && (
                  <div className="text-center py-8 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-500 font-mono">
                    No curriculum lessons found matching your search.
                  </div>
                )}
              </div>
            </div>
          ) : (
            programGroups.map((group) => (
              <div key={group.groupTitle} className="space-y-3">
                <h2 className="text-xs font-black uppercase tracking-widest text-zinc-400 px-1">
                  {group.groupTitle}
                </h2>

                {/* Program Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {group.programs.map((prog) => {
                    const progLessons = prog.categories.flatMap((c) => c.lessons);
                    const progPercent = calculateCompletionPercent(progLessons);
                    return (
                      <div
                        key={prog.id}
                        onClick={() => {
                          setSelectedProgramId(prog.id);
                          setSelectedCategoryId('all');
                        }}
                        className="wtx-feature-card bg-zinc-900 border border-zinc-800 hover:border-red-600/50 rounded-2xl p-5 cursor-pointer transition-all duration-200 group shadow-sm hover:shadow-lg flex flex-col justify-between gap-4"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                            <BookOpen className="w-5 h-5" />
                          </div>
                          <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-white group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
                        </div>

                        <div className="space-y-1.5">
                          <h3 className="text-base font-black uppercase tracking-wide text-white group-hover:text-blue-400 transition-colors">
                            {prog.name}
                          </h3>
                          <div className="text-xs text-zinc-400 font-mono">
                            {prog.categories.length} {prog.categories.length === 1 ? 'Category' : 'Categories'} - {progLessons.length} {progLessons.length === 1 ? 'Lesson' : 'Lessons'} -{' '}
                            <span className="text-blue-400 font-bold">{progPercent}% Completed</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}

          {/* Special Note Banner */}
          <div className="rounded-2xl p-4 bg-red-950/20 border border-red-900/40 text-xs sm:text-sm leading-relaxed text-red-200">
            <span className="text-red-500 font-black uppercase tracking-wider mr-1.5">
              Special Note
            </span>
            Completion of this list does not guarantee belt rank advancement. This is only a visual
            representation of your success through the program. All rank advancements are decided by
            the coaching staff.
          </div>
        </div>
      )}

      {/* SCREEN 2: PROGRAM CATEGORIES & LESSONS VIEW */}
      {activeProgram && (
        <div className="space-y-6">
          <button
            type="button"
            onClick={() => {
              setSelectedProgramId(null);
              setSelectedCategoryId('all');
            }}
            className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All programs</span>
          </button>

          {(() => {
            const progLessons = activeProgram.categories.flatMap((c) => c.lessons);
            const progPercent = calculateCompletionPercent(progLessons);
            return (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900 border border-zinc-800 rounded-2xl p-5">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-2xl font-black uppercase tracking-wide text-white">
                      {activeProgram.name}
                    </h2>
                    {canManualOverride && (
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 font-bold uppercase">
                        Admin Override Active
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono text-zinc-400">
                    {activeProgram.categories.length} {activeProgram.categories.length === 1 ? 'Category' : 'Categories'} - {progLessons.length} {progLessons.length === 1 ? 'Lesson' : 'Lessons'} -{' '}
                    <span className="text-blue-400 font-bold">{progPercent}% Completed</span>
                  </div>
                </div>
                <span className="text-xs font-mono uppercase px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800 text-blue-400 font-bold">
                  {activeProgram.beltLevel} Belt
                </span>
              </div>
            );
          })()}

          {/* Category Filter Pills (Includes custom Admin categories like "Principles") */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black uppercase tracking-wider border transition-colors ${
                selectedCategoryId === 'all'
                  ? 'bg-red-600 text-white border-red-600 shadow'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
              }`}
            >
              All Lessons ({activeProgram.categories.reduce((acc, c) => acc + c.lessons.length, 0)})
            </button>
            {activeProgramCategories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoryId(cat.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors ${
                  selectedCategoryId === cat.id
                    ? 'bg-blue-600 text-white border-blue-600 shadow'
                    : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                }`}
              >
                {cat.name} ({cat.lessons.length})
              </button>
            ))}
          </div>

          {/* Lessons List */}
          <div className="space-y-2">
            {activeProgramDisplayedLessons.map((item, idx) => {
              const currentMarks = athleteProgress[item.lesson.id] || 0;
              return (
                <div
                  key={item.lesson.id}
                  className="wtx-lesson bg-zinc-900/90 hover:bg-zinc-900 border border-zinc-800/80 rounded-xl px-4 py-3 flex items-center justify-between gap-4 transition-all group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-7 h-7 rounded-full bg-black border border-zinc-700 flex items-center justify-center font-black text-xs text-white shrink-0 font-mono">
                      {idx + 1}
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white group-hover:text-blue-400 transition-colors truncate">
                        {item.lesson.title}
                      </div>
                      <div className="text-[10px] text-zinc-400 font-mono truncate">
                        {item.category.name}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3].map((slot) => {
                        const isChecked = slot <= currentMarks;
                        return (
                          <button
                            key={slot}
                            type="button"
                            disabled={busySaving || !canManualOverride}
                            onClick={() => handleToggleCheckmark(item.lesson.id, slot)}
                            className={`w-6 h-6 rounded-full border transition-all flex items-center justify-center font-bold text-[10px] ${
                              isChecked
                                ? 'bg-emerald-500 text-zinc-950 border-emerald-400 shadow-sm shadow-emerald-500/20'
                                : 'bg-zinc-800/80 text-zinc-600 border-zinc-700/60'
                            } ${
                              canManualOverride
                                ? 'cursor-pointer hover:scale-110 active:scale-95 hover:border-zinc-500'
                                : 'cursor-default'
                            }`}
                            title={
                              canManualOverride
                                ? `Admin: Click to set mark ${slot}`
                                : `Attended Session ${slot}: ${isChecked ? 'Completed' : 'Pending'}`
                            }
                          >
                            {isChecked ? <Check className="w-3.5 h-3.5 stroke-[3]" /> : ''}
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => setViewingLesson(item)}
                      className="p-1 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
                      title="View lesson breakdown & instructional videos"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}

            {activeProgramDisplayedLessons.length === 0 && (
              <div className="text-center py-10 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-500 font-mono">
                No lessons registered in this category yet.
              </div>
            )}
          </div>
        </div>
      )}

      {/* LESSON BREAKDOWN & VIDEO MODAL */}
      {viewingLesson &&
        (() => {
          const matchedVideos = getMatchingVideosForLesson(viewingLesson.lesson.title);
          const marks = athleteProgress[viewingLesson.lesson.id] || 0;
          return (
            <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-xl w-full p-6 relative max-h-[90vh] overflow-y-auto shadow-2xl space-y-4">
                <button
                  type="button"
                  onClick={() => setViewingLesson(null)}
                  className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>

                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-blue-600/20 text-blue-400 border border-blue-500/30">
                    {viewingLesson.program.name}
                  </span>
                  <span className="text-xs text-zinc-400 font-mono">
                    · {viewingLesson.category.name} · {viewingLesson.program.beltLevel} Belt
                  </span>
                </div>

                <h3 className="text-xl font-black uppercase tracking-wide text-white">
                  {viewingLesson.lesson.title}
                </h3>

                <div className="flex items-center gap-2 text-xs font-mono text-zinc-300">
                  <span>Attendance Checkmarks:</span>
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 font-bold">
                    {marks} / 3 Completed
                  </span>
                </div>

                {matchedVideos.length > 0 ? (
                  <div className="space-y-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                      Instructional Videos ({matchedVideos.length})
                    </h4>
                    <div className="space-y-2">
                      {matchedVideos.map((vid) => (
                        <button
                          key={vid.id}
                          type="button"
                          onClick={() => setPlayingVideo(vid)}
                          className="w-full p-3 rounded-xl bg-zinc-950 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-600/50 flex items-center justify-between gap-3 text-left transition-all"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-red-600/20 border border-red-600/40 flex items-center justify-center text-red-500 shrink-0">
                              <Play className="w-4 h-4 fill-current ml-0.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">
                                {vid.title}
                              </div>
                              <div className="text-[10px] text-zinc-400 font-mono">
                                {vid.level} · {vid.beltSection}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10px] font-black uppercase text-red-400 shrink-0">
                            Watch →
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-400 font-mono">
                    Overview &amp; coaching details for this curriculum lesson.
                  </div>
                )}

                {viewingLesson.lesson.description && (
                  <div className="space-y-1.5">
                    <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                      Overview &amp; Mechanics
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {viewingLesson.lesson.description}
                    </p>
                  </div>
                )}

                {viewingLesson.lesson.keyDetails &&
                  viewingLesson.lesson.keyDetails.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-zinc-800">
                      <h4 className="text-xs font-black uppercase tracking-wider text-zinc-300">
                        Key Coaching Points
                      </h4>
                      <ul className="space-y-1.5 text-xs text-zinc-400">
                        {viewingLesson.lesson.keyDetails.map((detail, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <span className="text-blue-500 font-bold">•</span>
                            <span>{detail}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setViewingLesson(null)}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-colors"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

      {/* Embedded Video Player Modal */}
      <VideoPlayerModal video={playingVideo} onClose={() => setPlayingVideo(null)} />
    </div>
  );
};
