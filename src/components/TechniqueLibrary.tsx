import React, { useState, useMemo } from 'react';
import {
  UserProfile,
  VideoAccessGroup,
  VideoBeltSection,
  VideoCategoryItem,
  VideoEntry,
  VideoProgram,
  VideoSkillLevel,
  VideoTechniqueItem,
} from '../types';
import {
  canUserWatchVideo,
  getProgramDefaultClassification,
  getVideoThumbnailUrl,
} from '../utils/videoAccess';
import { VideoPlayerModal } from './VideoPlayerModal';
import {
  Search,
  Layers,
  Film,
  ChevronRight,
  ArrowLeft,
  Play,
  Plus,
  X,
} from 'lucide-react';

interface TechniqueLibraryProps {
  currentUser: UserProfile;
  programs: VideoProgram[];
  categories: VideoCategoryItem[];
  videoTechniques: VideoTechniqueItem[];
  videos: VideoEntry[];
  onCreateProgram?: (program: VideoProgram) => Promise<void>;
}

export const TechniqueLibrary: React.FC<TechniqueLibraryProps> = ({
  currentUser,
  programs,
  categories,
  videoTechniques,
  videos,
  onCreateProgram,
}) => {
  const isPrivileged = currentUser.role === 'admin' || currentUser.role === 'coach';

  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedTechniqueId, setSelectedTechniqueId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [playingVideo, setPlayingVideo] = useState<VideoEntry | null>(null);

  // Admin top "+ Add Category" modal state
  const [isAddProgramOpen, setIsAddProgramOpen] = useState(false);
  const [newProgramName, setNewProgramName] = useState('');
  const [newProgramDesc, setNewProgramDesc] = useState('');
  const [savingProgram, setSavingProgram] = useState(false);
  const [programError, setProgramError] = useState<string | null>(null);

  const sortedPrograms = useMemo(
    () => [...programs].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [programs]
  );

  const selectedProgram = useMemo(
    () => sortedPrograms.find((p) => p.id === selectedProgramId) || null,
    [sortedPrograms, selectedProgramId]
  );

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) || null,
    [categories, selectedCategoryId]
  );

  const selectedTechnique = useMemo(
    () => videoTechniques.find((t) => t.id === selectedTechniqueId) || null,
    [videoTechniques, selectedTechniqueId]
  );

  const visibleVideosByTechnique = useMemo(() => {
    const map = new Map<string, VideoEntry[]>();
    const sorted = [...videos].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
    for (const v of sorted) {
      if (!canUserWatchVideo(currentUser, v, false)) continue;
      const list = map.get(v.techniqueId) || [];
      list.push(v);
      map.set(v.techniqueId, list);
    }
    return map;
  }, [videos, currentUser]);

  const categoriesInSelectedProgram = useMemo(() => {
    if (!selectedProgram) return [];
    return categories
      .filter((c) => c.programId === selectedProgram.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [categories, selectedProgram]);

  const techniquesInSelectedCategory = useMemo(() => {
    if (!selectedCategory) return [];
    return videoTechniques
      .filter((t) => t.categoryId === selectedCategory.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [videoTechniques, selectedCategory]);

  const videosInSelectedTechnique = useMemo(() => {
    if (!selectedTechnique) return [];
    return visibleVideosByTechnique.get(selectedTechnique.id) || [];
  }, [visibleVideosByTechnique, selectedTechnique]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return videoTechniques
      .filter((t) => t.name.toLowerCase().includes(q))
      .slice(0, 40)
      .map((t) => {
        const prog = sortedPrograms.find((p) => p.id === t.programId);
        const cat = categories.find((c) => c.id === t.categoryId);
        const vids = visibleVideosByTechnique.get(t.id) || [];
        return { tech: t, program: prog, category: cat, videoCount: vids.length };
      });
  }, [searchQuery, videoTechniques, sortedPrograms, categories, visibleVideosByTechnique]);

  const handleCreateTopCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreateProgram || !newProgramName.trim()) return;
    setSavingProgram(true);
    setProgramError(null);
    try {
      const slug = newProgramName
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60);
      await onCreateProgram({
        id: `prog-${slug || Date.now()}-${Date.now().toString().slice(-4)}`,
        name: newProgramName.trim(),
        description: newProgramDesc.trim() || undefined,
        order: sortedPrograms.length + 1,
      });
      setNewProgramName('');
      setNewProgramDesc('');
      setIsAddProgramOpen(false);
    } catch (err: any) {
      setProgramError(err?.message || 'Failed to save category');
    } finally {
      setSavingProgram(false);
    }
  };

  const resetToAllPrograms = () => {
    setSelectedProgramId(null);
    setSelectedCategoryId(null);
    setSelectedTechniqueId(null);
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Top Header */}
      <div className="wtx-hero flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-wide text-white">
            VIDEO LIBRARY
          </h1>
          <p className="text-xs sm:text-sm text-zinc-400 mt-1">
            Pick a program, then a category, then a technique to watch its videos.
          </p>
        </div>

        {isPrivileged && onCreateProgram && (
          <button
            type="button"
            onClick={() => setIsAddProgramOpen(true)}
            className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 self-start sm:self-auto transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Category</span>
          </button>
        )}
      </div>

      {/* LEVEL 1: PROGRAMS + SEARCH */}
      {!selectedProgram && (
        <div className="space-y-5">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search techniques..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-10 pr-9 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-2.5 text-zinc-500 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {searchQuery.trim() ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden divide-y divide-zinc-800">
              {searchResults.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-400">
                  No techniques found matching &ldquo;{searchQuery.trim()}&rdquo;.
                </div>
              ) : (
                searchResults.map(({ tech, program, category, videoCount }, idx) => (
                  <button
                    key={tech.id}
                    type="button"
                    onClick={() => {
                      setSelectedProgramId(tech.programId);
                      setSelectedCategoryId(tech.categoryId);
                      setSelectedTechniqueId(tech.id);
                    }}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-zinc-800/70 transition-colors text-left"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-zinc-950 border border-zinc-700 text-xs font-black text-white flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-white truncate">{tech.name}</div>
                        <div className="text-xs text-zinc-400 truncate mt-0.5">
                          {program?.name || 'Program'} · {category?.name || 'Category'}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-zinc-400 shrink-0">
                      <span>
                        {videoCount} {videoCount === 1 ? 'video' : 'videos'}
                      </span>
                      <ChevronRight className="w-4 h-4 text-zinc-500" />
                    </div>
                  </button>
                ))
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sortedPrograms.map((prog) => {
                const catCount = categories.filter((c) => c.programId === prog.id).length;
                const techCount = videoTechniques.filter((t) => t.programId === prog.id).length;
                const classification = getProgramDefaultClassification(prog);
                return (
                  <button
                    key={prog.id}
                    type="button"
                    onClick={() => {
                      setSelectedProgramId(prog.id);
                      setSelectedCategoryId(null);
                      setSelectedTechniqueId(null);
                    }}
                    className="bg-zinc-900 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-600/50 border-t-2 border-t-red-600 rounded-2xl p-5 text-left transition-all flex items-center justify-between gap-4 group shadow-sm"
                  >
                    <div className="space-y-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
                        <Layers className="w-4 h-4" />
                      </div>
                      <div className="space-y-1">
                        <h2 className="text-base font-black uppercase tracking-wide text-white group-hover:text-red-400 transition-colors truncate">
                          {prog.name}
                        </h2>
                        {classification && (
                          <div>
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-bold tracking-wide uppercase ${
                                classification.tone === 'blue'
                                  ? 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                                  : 'bg-zinc-950 border-zinc-700 text-zinc-200'
                              }`}
                            >
                              {classification.badgeText}
                            </span>
                          </div>
                        )}
                        <p className="text-xs text-zinc-400">
                          {catCount} {catCount === 1 ? 'category' : 'categories'} · {techCount}{' '}
                          {techCount === 1 ? 'technique' : 'techniques'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-zinc-500 group-hover:text-red-400 shrink-0 transition-colors" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 2: CATEGORIES INSIDE PROGRAM */}
      {selectedProgram && !selectedCategory && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={resetToAllPrograms}
            className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All programs</span>
          </button>

          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-black uppercase tracking-wide text-white">
              {selectedProgram.name}
            </h2>
            {(() => {
              const classification = getProgramDefaultClassification(selectedProgram);
              if (!classification) return null;
              return (
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-bold tracking-wide uppercase ${
                    classification.tone === 'blue'
                      ? 'bg-blue-500/15 border-blue-500/35 text-blue-300'
                      : 'bg-zinc-950 border-zinc-700 text-zinc-200'
                  }`}
                >
                  {classification.badgeText}
                </span>
              );
            })()}
          </div>

          {categoriesInSelectedProgram.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center text-sm text-zinc-400">
              No categories added to {selectedProgram.name} yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {categoriesInSelectedProgram.map((cat) => {
                const techCount = videoTechniques.filter((t) => t.categoryId === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setSelectedCategoryId(cat.id);
                      setSelectedTechniqueId(null);
                    }}
                    className="bg-zinc-900 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-600/50 border-t-2 border-t-red-600 rounded-2xl p-5 text-left transition-all flex items-center justify-between gap-4 group shadow-sm"
                  >
                    <div className="space-y-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
                        <Film className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-base font-black uppercase tracking-wide text-white group-hover:text-red-400 transition-colors">
                          {cat.name}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {techCount} {techCount === 1 ? 'technique' : 'techniques'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-zinc-500 group-hover:text-red-400 shrink-0 transition-colors" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 3: TECHNIQUES INSIDE CATEGORY */}
      {selectedProgram && selectedCategory && !selectedTechnique && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => {
              setSelectedCategoryId(null);
              setSelectedTechniqueId(null);
            }}
            className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{selectedProgram.name}</span>
          </button>

          <h2 className="text-2xl font-black uppercase tracking-wide text-white">
            {selectedCategory.name}
          </h2>

          {techniquesInSelectedCategory.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center text-sm text-zinc-400">
              No techniques added to this category yet.
            </div>
          ) : (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 overflow-hidden">
              {techniquesInSelectedCategory.map((tech, idx) => {
                const count = (visibleVideosByTechnique.get(tech.id) || []).length;
                return (
                  <button
                    key={tech.id}
                    type="button"
                    onClick={() => setSelectedTechniqueId(tech.id)}
                    className="w-full px-5 py-4 flex items-center justify-between gap-4 hover:bg-zinc-800/70 transition-colors text-left group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-zinc-950 border border-zinc-700 text-xs font-black text-white flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-sm sm:text-base font-bold text-white group-hover:text-red-400 transition-colors truncate">
                        {tech.name}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-zinc-400 shrink-0">
                      <span>
                        {count} {count === 1 ? 'video' : 'videos'}
                      </span>
                      <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-red-400" />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 4: VIDEOS FOR SELECTED TECHNIQUE */}
      {selectedProgram && selectedCategory && selectedTechnique && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => setSelectedTechniqueId(null)}
            className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{selectedCategory.name}</span>
          </button>

          <h2 className="text-2xl font-black uppercase tracking-wide text-white">
            {selectedTechnique.name}
          </h2>

          {videosInSelectedTechnique.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center space-y-2">
              <p className="text-sm font-bold text-zinc-300">No videos available for this technique yet.</p>
              <p className="text-xs text-zinc-500">
                Coaches can upload instructional video links here or restrict videos by membership level.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {videosInSelectedTechnique.map((vid) => {
                const thumb = getVideoThumbnailUrl(vid.videoUrl);
                return (
                  <button
                    key={vid.id}
                    type="button"
                    onClick={() => setPlayingVideo(vid)}
                    className="bg-zinc-900 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-600/60 rounded-2xl p-3.5 flex items-center gap-4 text-left transition-all group shadow-sm"
                  >
                    <div className="w-32 h-20 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden relative shrink-0 flex items-center justify-center">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={vid.title}
                          className="w-full h-full object-cover opacity-85 group-hover:opacity-100 transition-opacity"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-zinc-900 via-zinc-950 to-red-950/30" />
                      )}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/25 group-hover:bg-black/15 transition-colors">
                        <div className="w-9 h-9 rounded-full bg-red-600/90 group-hover:bg-red-500 text-white flex items-center justify-center shadow-lg transition-transform group-hover:scale-105">
                          <Play className="w-4 h-4 fill-current ml-0.5" />
                        </div>
                      </div>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black text-white group-hover:text-red-400 transition-colors line-clamp-2">
                        {vid.title}
                      </div>
                      <div className="text-xs text-zinc-400 mt-1">
                        {vid.level} · {vid.beltSection}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 5: SIMPLE POPUP VIDEO PLAYER */}
      <VideoPlayerModal video={playingVideo} onClose={() => setPlayingVideo(null)} />

      {/* Admin Quick "+ Add Category" (Program) Modal */}
      {isAddProgramOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsAddProgramOpen(false)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                Add Video Category
              </h3>
              <button
                type="button"
                onClick={() => setIsAddProgramOpen(false)}
                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {programError && (
              <div className="p-3 rounded-xl bg-red-600/15 border border-red-600/40 text-xs text-red-300 font-bold">
                {programError}
              </div>
            )}

            <form onSubmit={handleCreateTopCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Category / Program Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Fundamental Combatives"
                  value={newProgramName}
                  onChange={(e) => setNewProgramName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Description (optional)
                </label>
                <input
                  type="text"
                  placeholder="Short description..."
                  value={newProgramDesc}
                  onChange={(e) => setNewProgramDesc(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAddProgramOpen(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingProgram}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider"
                >
                  {savingProgram ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
