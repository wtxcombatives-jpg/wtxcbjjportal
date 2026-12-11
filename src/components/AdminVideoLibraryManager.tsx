import React, { useState, useMemo } from 'react';
import {
  VideoAccessGroup,
  VideoBeltSection,
  VideoCategoryItem,
  VideoEntry,
  VideoProgram,
  VideoSkillLevel,
  VideoTechniqueItem,
} from '../types';
import {
  VIDEO_ACCESS_GROUP_OPTIONS,
  getProgramDefaultClassification,
  getVideoThumbnailUrl,
  sanitizeVideoAccessGroups,
} from '../utils/videoAccess';
import { VideoPlayerModal } from './VideoPlayerModal';
import {
  Plus,
  Search,
  Edit3,
  Trash2,
  ArrowLeft,
  Layers,
  Film,
  ChevronRight,
  Play,
  Lock,
  X,
} from 'lucide-react';

interface AdminVideoLibraryManagerProps {
  programs: VideoProgram[];
  categories: VideoCategoryItem[];
  videoTechniques: VideoTechniqueItem[];
  videos: VideoEntry[];
  onCreateProgram: (program: VideoProgram) => Promise<void>;
  onUpdateProgram: (
    id: string,
    patch: Partial<Pick<VideoProgram, 'name' | 'description' | 'order'>>
  ) => Promise<void>;
  onDeleteProgram: (programId: string) => Promise<void>;
  onCreateCategory: (category: VideoCategoryItem) => Promise<void>;
  onUpdateCategory: (
    id: string,
    patch: Partial<Pick<VideoCategoryItem, 'name' | 'order'>>
  ) => Promise<void>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
  onCreateTechnique: (tech: VideoTechniqueItem) => Promise<void>;
  onUpdateTechnique: (
    id: string,
    patch: Partial<Pick<VideoTechniqueItem, 'name' | 'order'>>
  ) => Promise<void>;
  onDeleteTechnique: (techniqueId: string) => Promise<void>;
  onCreateVideo: (video: VideoEntry) => Promise<void>;
  onUpdateVideo: (id: string, patch: Partial<Omit<VideoEntry, 'id'>>) => Promise<void>;
  onDeleteVideo: (videoId: string) => Promise<void>;
}

const LEVELS: VideoSkillLevel[] = ['Beginner', 'Intermediate', 'Advanced', 'All Levels'];
const BELT_SECTIONS: VideoBeltSection[] = [
  'All belts',
  'White belt',
  'Blue belt',
  'Purple belt',
  'Brown belt',
  'Black belt',
];

export const AdminVideoLibraryManager: React.FC<AdminVideoLibraryManagerProps> = ({
  programs,
  categories,
  videoTechniques,
  videos,
  onCreateProgram,
  onUpdateProgram,
  onDeleteProgram,
  onCreateCategory,
  onUpdateCategory,
  onDeleteCategory,
  onCreateTechnique,
  onUpdateTechnique,
  onDeleteTechnique,
  onCreateVideo,
  onUpdateVideo,
  onDeleteVideo,
}) => {
  // Drill-down navigation state
  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedTechniqueId, setSelectedTechniqueId] = useState<string | null>(null);

  // Filter & toast state
  const [techSearch, setTechSearch] = useState('');
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Modals: Program / Category / Technique / Video Add-Edit / Preview Player
  const [programModal, setProgramModal] = useState<{
    mode: 'add' | 'edit';
    program?: VideoProgram;
  } | null>(null);
  const [programNameInput, setProgramNameInput] = useState('');
  const [programDescInput, setProgramDescInput] = useState('');

  const [categoryModal, setCategoryModal] = useState<{
    mode: 'add' | 'edit';
    category?: VideoCategoryItem;
  } | null>(null);
  const [categoryNameInput, setCategoryNameInput] = useState('');

  const [techniqueModal, setTechniqueModal] = useState<{
    mode: 'add' | 'edit';
    technique?: VideoTechniqueItem;
  } | null>(null);
  const [techniqueNameInput, setTechniqueNameInput] = useState('');

  const [videoModal, setVideoModal] = useState<{
    mode: 'add' | 'edit';
    video?: VideoEntry;
  } | null>(null);
  const [vidTitle, setVidTitle] = useState('');
  const [vidUrl, setVidUrl] = useState('');
  const [vidTechniqueName, setVidTechniqueName] = useState('');
  const [vidLevel, setVidLevel] = useState<VideoSkillLevel>('Beginner');
  const [vidBelt, setVidBelt] = useState<VideoBeltSection>('All belts');
  const [vidDesc, setVidDesc] = useState('');
  const [vidAllowedGroups, setVidAllowedGroups] = useState<VideoAccessGroup[]>([]);
  const [savingModal, setSavingModal] = useState(false);

  const [confirmDelete, setConfirmDelete] = useState<{
    kind: 'program' | 'category' | 'technique' | 'video';
    id: string;
    label: string;
  } | null>(null);

  const [previewVideo, setPreviewVideo] = useState<VideoEntry | null>(null);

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

  const categoriesInProgram = useMemo(() => {
    if (!selectedProgram) return [];
    return categories
      .filter((c) => c.programId === selectedProgram.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [categories, selectedProgram]);

  const techniquesInCategory = useMemo(() => {
    if (!selectedCategory) return [];
    const q = techSearch.trim().toLowerCase();
    return videoTechniques
      .filter((t) => t.categoryId === selectedCategory.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .filter((t) => {
        if (!q) return true;
        if (t.name.toLowerCase().includes(q)) return true;
        return videos.some(
          (v) => v.techniqueId === t.id && v.title.toLowerCase().includes(q)
        );
      });
  }, [videoTechniques, selectedCategory, techSearch, videos]);

  const videosInSelectedTechnique = useMemo(() => {
    if (!selectedTechnique) return [];
    return videos
      .filter((v) => v.techniqueId === selectedTechnique.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [videos, selectedTechnique]);

  const showToast = (msg: string) => {
    setErrMsg(null);
    setBusyMsg(msg);
    setTimeout(() => setBusyMsg(null), 4000);
  };

  // --- Program CRUD ---
  const openAddProgram = () => {
    setProgramNameInput('');
    setProgramDescInput('');
    setErrMsg(null);
    setProgramModal({ mode: 'add' });
  };

  const openEditProgram = (prog: VideoProgram) => {
    setProgramNameInput(prog.name);
    setProgramDescInput(prog.description || '');
    setErrMsg(null);
    setProgramModal({ mode: 'edit', program: prog });
  };

  const handleSaveProgram = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!programNameInput.trim()) return;
    setSavingModal(true);
    setErrMsg(null);
    try {
      if (programModal?.mode === 'edit' && programModal.program) {
        await onUpdateProgram(programModal.program.id, {
          name: programNameInput.trim(),
          description: programDescInput.trim(),
        });
        showToast(`Updated "${programNameInput.trim()}".`);
      } else {
        const slug = programNameInput
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 60);
        await onCreateProgram({
          id: `prog-${slug || 'cat'}-${Date.now().toString().slice(-4)}`,
          name: programNameInput.trim(),
          description: programDescInput.trim() || undefined,
          order: sortedPrograms.length + 1,
        });
        showToast(`Added "${programNameInput.trim()}".`);
      }
      setProgramModal(null);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to save category');
    } finally {
      setSavingModal(false);
    }
  };

  // --- Sub-Category CRUD ---
  const openAddCategory = () => {
    setCategoryNameInput('');
    setErrMsg(null);
    setCategoryModal({ mode: 'add' });
  };

  const openEditCategory = (cat: VideoCategoryItem) => {
    setCategoryNameInput(cat.name);
    setErrMsg(null);
    setCategoryModal({ mode: 'edit', category: cat });
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProgram || !categoryNameInput.trim()) return;
    setSavingModal(true);
    setErrMsg(null);
    try {
      if (categoryModal?.mode === 'edit' && categoryModal.category) {
        await onUpdateCategory(categoryModal.category.id, {
          name: categoryNameInput.trim(),
        });
        showToast(`Updated "${categoryNameInput.trim()}".`);
      } else {
        const slug = categoryNameInput
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 50);
        await onCreateCategory({
          id: `vcat-${slug || 'sub'}-${Date.now().toString().slice(-4)}`,
          programId: selectedProgram.id,
          name: categoryNameInput.trim(),
          order: categoriesInProgram.length + 1,
        });
        showToast(`Added category "${categoryNameInput.trim()}".`);
      }
      setCategoryModal(null);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to save category');
    } finally {
      setSavingModal(false);
    }
  };

  // --- Technique CRUD ---
  const openAddTechniqueModal = () => {
    setTechniqueNameInput('');
    setErrMsg(null);
    setTechniqueModal({ mode: 'add' });
  };

  const openEditTechniqueModal = (tech: VideoTechniqueItem) => {
    setTechniqueNameInput(tech.name);
    setErrMsg(null);
    setTechniqueModal({ mode: 'edit', technique: tech });
  };

  const handleSaveTechniqueModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = techniqueNameInput.trim();
    if (!cleanName) return;

    setSavingModal(true);
    setErrMsg(null);
    try {
      if (techniqueModal?.mode === 'edit' && techniqueModal.technique) {
        await onUpdateTechnique(techniqueModal.technique.id, { name: cleanName });
        showToast(`Renamed technique to "${cleanName}".`);
      } else if (selectedProgram && selectedCategory) {
        const slug = cleanName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 50);
        await onCreateTechnique({
          id: `vtech-${slug || 'tech'}-${Date.now().toString().slice(-4)}`,
          programId: selectedProgram.id,
          categoryId: selectedCategory.id,
          name: cleanName,
          order:
            videoTechniques.filter((t) => t.categoryId === selectedCategory.id).length + 1,
        });
        showToast(`Added technique "${cleanName}".`);
      }
      setTechniqueModal(null);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to save technique');
    } finally {
      setSavingModal(false);
    }
  };

  // --- Video CRUD ---
  const openAddVideoModal = (defaultTechName = '') => {
    const defaults = getProgramDefaultClassification(selectedProgram);
    setVidTitle('');
    setVidUrl('');
    setVidTechniqueName(defaultTechName || selectedTechnique?.name || '');
    setVidLevel(defaults?.level || 'Beginner');
    setVidBelt(defaults?.beltSection || 'White belt');
    setVidDesc('');
    setVidAllowedGroups([]);
    setErrMsg(null);
    setVideoModal({ mode: 'add' });
  };

  const openEditVideoModal = (vid: VideoEntry) => {
    setVidTitle(vid.title);
    setVidUrl(vid.videoUrl);
    setVidTechniqueName(vid.techniqueName);
    setVidLevel(vid.level);
    setVidBelt(vid.beltSection);
    setVidDesc(vid.description || '');
    setVidAllowedGroups(sanitizeVideoAccessGroups(vid.allowedMemberships));
    setErrMsg(null);
    setVideoModal({ mode: 'edit', video: vid });
  };

  const toggleAllowedGroup = (group: VideoAccessGroup) => {
    setVidAllowedGroups((prev) =>
      prev.includes(group) ? prev.filter((g) => g !== group) : [...prev, group]
    );
  };

  const handleSaveVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProgram || !selectedCategory) return;
    const cleanTitle = vidTitle.trim();
    const cleanUrl = vidUrl.trim();
    const cleanTechName = vidTechniqueName.trim();
    if (!cleanTitle || !cleanUrl || !cleanTechName) return;

    setSavingModal(true);
    setErrMsg(null);

    try {
      // Find existing technique in this category matching cleanTechName, or create it automatically
      let targetTech = videoTechniques.find(
        (t) =>
          t.categoryId === selectedCategory.id &&
          t.name.trim().toLowerCase() === cleanTechName.toLowerCase()
      );

      if (!targetTech) {
        const techSlug = cleanTechName
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 50);
        targetTech = {
          id: `vtech-${techSlug || 'tech'}-${Date.now().toString().slice(-4)}`,
          programId: selectedProgram.id,
          categoryId: selectedCategory.id,
          name: cleanTechName,
          order:
            videoTechniques.filter((t) => t.categoryId === selectedCategory.id).length + 1,
        };
        await onCreateTechnique(targetTech);
      }

      if (videoModal?.mode === 'edit' && videoModal.video) {
        await onUpdateVideo(videoModal.video.id, {
          programId: selectedProgram.id,
          categoryId: selectedCategory.id,
          techniqueId: targetTech.id,
          techniqueName: targetTech.name,
          title: cleanTitle,
          videoUrl: cleanUrl,
          level: vidLevel,
          beltSection: vidBelt,
          description: vidDesc.trim(),
          allowedMemberships: vidAllowedGroups,
        });
        showToast(`Updated video "${cleanTitle}".`);
      } else {
        const vidSlug = cleanTitle
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 48);
        await onCreateVideo({
          id: `vid-${vidSlug || 'item'}-${Date.now().toString().slice(-5)}`,
          programId: selectedProgram.id,
          categoryId: selectedCategory.id,
          techniqueId: targetTech.id,
          techniqueName: targetTech.name,
          title: cleanTitle,
          videoUrl: cleanUrl,
          level: vidLevel,
          beltSection: vidBelt,
          description: vidDesc.trim(),
          allowedMemberships: vidAllowedGroups,
          order: videos.filter((v) => v.techniqueId === targetTech!.id).length + 1,
        });
        showToast(`Added video "${cleanTitle}" to ${targetTech.name}.`);
      }
      setVideoModal(null);
    } catch (err: any) {
      setErrMsg(err?.message || 'Failed to save video');
    } finally {
      setSavingModal(false);
    }
  };

  const handleConfirmDeleteAction = async () => {
    if (!confirmDelete) return;
    setSavingModal(true);
    setErrMsg(null);
    try {
      if (confirmDelete.kind === 'program') {
        await onDeleteProgram(confirmDelete.id);
        if (selectedProgramId === confirmDelete.id) {
          setSelectedProgramId(null);
          setSelectedCategoryId(null);
          setSelectedTechniqueId(null);
        }
      } else if (confirmDelete.kind === 'category') {
        await onDeleteCategory(confirmDelete.id);
        if (selectedCategoryId === confirmDelete.id) {
          setSelectedCategoryId(null);
          setSelectedTechniqueId(null);
        }
      } else if (confirmDelete.kind === 'technique') {
        await onDeleteTechnique(confirmDelete.id);
        if (selectedTechniqueId === confirmDelete.id) {
          setSelectedTechniqueId(null);
        }
      } else if (confirmDelete.kind === 'video') {
        await onDeleteVideo(confirmDelete.id);
      }
      showToast(`Deleted "${confirmDelete.label}".`);
      setConfirmDelete(null);
    } catch (err: any) {
      setErrMsg(err?.message || 'Delete failed');
    } finally {
      setSavingModal(false);
    }
  };

  return (
    <div className="space-y-6">
      {busyMsg && (
        <div className="px-4 py-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs font-bold text-emerald-300">
          {busyMsg}
        </div>
      )}
      {errMsg && (
        <div className="px-4 py-3 rounded-xl bg-red-600/15 border border-red-600/35 text-xs font-bold text-red-300">
          {errMsg}
        </div>
      )}

      {/* LEVEL 1: TOP-LEVEL PROGRAMS / CATEGORIES */}
      {!selectedProgram && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white">
                VIDEO LIBRARY
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Open a category to add sub-categories, techniques, and restricted videos.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddProgram}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add category</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedPrograms.map((prog) => {
              const catCount = categories.filter((c) => c.programId === prog.id).length;
              const techCount = videoTechniques.filter((t) => t.programId === prog.id).length;
              const vidCount = videos.filter((v) => v.programId === prog.id).length;
              const classification = getProgramDefaultClassification(prog);
              return (
                <div
                  key={prog.id}
                  onClick={() => {
                    setSelectedProgramId(prog.id);
                    setSelectedCategoryId(null);
                    setSelectedTechniqueId(null);
                  }}
                  className="bg-zinc-900 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-600/50 border-t-2 border-t-red-600 rounded-2xl p-5 cursor-pointer transition-all space-y-3 group shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
                      <Layers className="w-4 h-4" />
                    </div>
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEditProgram(prog)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                        title="Rename category"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ kind: 'program', id: prog.id, label: prog.name })
                        }
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-600/15 transition-colors"
                        title="Delete category"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-end justify-between gap-2">
                    <div className="min-w-0 space-y-1.5">
                      <h3 className="text-base font-black uppercase tracking-wide text-white group-hover:text-red-400 transition-colors truncate">
                        {prog.name}
                      </h3>
                      {classification && (
                        <div className="flex items-center gap-1.5">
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
                        {catCount} categories · {techCount} techniques · {vidCount} videos
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-red-400 shrink-0" />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* LEVEL 2: SUB-CATEGORIES INSIDE SELECTED PROGRAM */}
      {selectedProgram && !selectedCategory && (
        <div className="space-y-5">
          <button
            type="button"
            onClick={() => {
              setSelectedProgramId(null);
              setSelectedCategoryId(null);
              setSelectedTechniqueId(null);
            }}
            className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All categories</span>
          </button>

          <div className="flex flex-wrap items-center justify-between gap-4 bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white">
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
              <p className="text-xs text-zinc-400 mt-1">
                Open a category to manage its techniques and videos.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddCategory}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add category</span>
            </button>
          </div>

          {categoriesInProgram.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center text-sm text-zinc-400">
              No sub-categories yet. Click &ldquo;+ Add category&rdquo; above to create one.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {categoriesInProgram.map((cat) => {
                const techCount = videoTechniques.filter((t) => t.categoryId === cat.id).length;
                const vidCount = videos.filter((v) => v.categoryId === cat.id).length;
                return (
                  <div
                    key={cat.id}
                    onClick={() => {
                      setSelectedCategoryId(cat.id);
                      setSelectedTechniqueId(null);
                      setTechSearch('');
                    }}
                    className="bg-zinc-900 hover:bg-zinc-800/80 border border-zinc-800 hover:border-red-600/50 border-t-2 border-t-red-600 rounded-2xl p-5 cursor-pointer transition-all space-y-3 group shadow-sm"
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-9 h-9 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500">
                        <Film className="w-4 h-4" />
                      </div>
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openEditCategory(cat)}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                          title="Edit category"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmDelete({ kind: 'category', id: cat.id, label: cat.name })
                          }
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-600/15 transition-colors"
                          title="Delete category"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                    <div className="flex items-end justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-black uppercase tracking-wide text-white group-hover:text-red-400 transition-colors">
                          {cat.name}
                        </h3>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          {techCount} {techCount === 1 ? 'technique' : 'techniques'} · {vidCount}{' '}
                          {vidCount === 1 ? 'video' : 'videos'}
                        </p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-red-400 shrink-0" />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 3: COMPACT TECHNIQUES LIST INSIDE SELECTED SUB-CATEGORY */}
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

          <div className="flex flex-wrap items-center justify-between gap-4 bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white">
                {selectedCategory.name}
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                {selectedProgram.name} · click a technique to view or attach videos.
              </p>
            </div>
            <button
              type="button"
              onClick={openAddTechniqueModal}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Technique</span>
            </button>
          </div>

          {/* Search Techniques Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-3" />
            <input
              type="text"
              placeholder="Search techniques or videos"
              value={techSearch}
              onChange={(e) => setTechSearch(e.target.value)}
              className="w-full bg-zinc-900 border border-zinc-800 rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
            />
          </div>

          {/* Compact list of techniques — clicking opens Level 4 instead of dumping all videos inline */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 overflow-hidden">
            {techniquesInCategory.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-400">
                No techniques found in {selectedCategory.name}.
              </div>
            ) : (
              techniquesInCategory.map((tech, idx) => {
                const techVideoCount = videos.filter((v) => v.techniqueId === tech.id).length;
                return (
                  <div
                    key={tech.id}
                    onClick={() => setSelectedTechniqueId(tech.id)}
                    className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-zinc-800/60 cursor-pointer transition-colors group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <span className="w-7 h-7 rounded-full bg-zinc-950 border border-zinc-700 text-xs font-black text-white flex items-center justify-center shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-sm font-bold text-white group-hover:text-red-400 transition-colors truncate">
                        {tech.name}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedTechniqueId(tech.id)}
                        className="text-xs font-mono text-zinc-400 hover:text-white px-2.5 py-1 rounded-lg bg-zinc-950 border border-zinc-800"
                      >
                        {techVideoCount} {techVideoCount === 1 ? 'video' : 'videos'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openAddVideoModal(tech.name)}
                        className="px-3 py-1.5 rounded-lg bg-zinc-950 hover:bg-red-600 text-zinc-200 hover:text-white border border-zinc-700 hover:border-red-600 text-xs font-bold flex items-center gap-1 transition-colors"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Video</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditTechniqueModal(tech)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                        title="Rename technique"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ kind: 'technique', id: tech.id, label: tech.name })
                        }
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-600/15 transition-colors"
                        title="Delete technique"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                      <ChevronRight
                        onClick={() => setSelectedTechniqueId(tech.id)}
                        className="w-4 h-4 text-zinc-500 group-hover:text-red-400 cursor-pointer"
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* LEVEL 4: SELECTED TECHNIQUE DETAIL VIEW */}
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

          <div className="flex flex-wrap items-center justify-between gap-4 bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white">
                {selectedTechnique.name}
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                {selectedProgram.name} · {selectedCategory.name} · {videosInSelectedTechnique.length}{' '}
                {videosInSelectedTechnique.length === 1 ? 'video' : 'videos'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openAddVideoModal(selectedTechnique.name)}
              className="px-4 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Add Video</span>
            </button>
          </div>

          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl divide-y divide-zinc-800 overflow-hidden">
            {videosInSelectedTechnique.length === 0 ? (
              <div className="p-8 text-center space-y-3">
                <p className="text-sm text-zinc-400">
                  No videos attached to <strong className="text-white">{selectedTechnique.name}</strong> yet.
                </p>
                <button
                  type="button"
                  onClick={() => openAddVideoModal(selectedTechnique.name)}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add first video</span>
                </button>
              </div>
            ) : (
              videosInSelectedTechnique.map((vid) => {
                const thumb = getVideoThumbnailUrl(vid.videoUrl);
                const restrictions = vid.allowedMemberships || [];
                return (
                  <div
                    key={vid.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-zinc-800/40 transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <button
                        type="button"
                        onClick={() => setPreviewVideo(vid)}
                        className="w-24 h-14 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden relative shrink-0 flex items-center justify-center group"
                        title="Preview video"
                      >
                        {thumb ? (
                          <img src={thumb} alt={vid.title} className="w-full h-full object-cover opacity-80 group-hover:opacity-100" />
                        ) : (
                          <div className="w-full h-full bg-zinc-950" />
                        )}
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                          <Play className="w-4 h-4 text-white fill-current" />
                        </div>
                      </button>

                      <div className="min-w-0">
                        <div className="text-sm font-black text-white truncate">{vid.title}</div>
                        <div className="text-xs font-mono text-zinc-400 truncate mt-0.5">
                          {vid.videoUrl}
                        </div>
                        {restrictions.length > 0 && (
                          <div className="flex items-center gap-1.5 mt-1.5 text-[11px] font-bold text-red-400">
                            <Lock className="w-3 h-3 shrink-0" />
                            <span>Restricted to: {restrictions.join(', ')}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-700 text-[11px] font-bold text-white">
                        {vid.level}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-700 text-[11px] font-bold text-zinc-300">
                        {vid.beltSection}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditVideoModal(vid)}
                        className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                        title="Edit video"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({ kind: 'video', id: vid.id, label: vid.title })
                        }
                        className="p-2 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-600/15 transition-colors"
                        title="Delete video"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ADD / EDIT VIDEO MODAL (Image 8 & 9, Dark Theme) */}
      {videoModal && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setVideoModal(null)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                {videoModal.mode === 'edit' ? 'Edit Video' : 'Add Video'}
              </h3>
              <button
                type="button"
                onClick={() => setVideoModal(null)}
                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveVideo} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Video name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. BJJ Project — The Upa"
                  value={vidTitle}
                  onChange={(e) => setVidTitle(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Video link
                </label>
                <input
                  type="url"
                  required
                  placeholder="https://youtube.com/watch?v=..."
                  value={vidUrl}
                  onChange={(e) => setVidUrl(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 font-mono focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Technique name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Trap and Roll"
                  value={vidTechniqueName}
                  onChange={(e) => setVidTechniqueName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                />
                <p className="text-[11px] text-zinc-500 mt-1">
                  Videos with the same technique name are grouped together.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    Level
                  </label>
                  <select
                    value={vidLevel}
                    onChange={(e) => setVidLevel(e.target.value as VideoSkillLevel)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                  >
                    {LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    Belt section
                  </label>
                  <select
                    value={vidBelt}
                    onChange={(e) => setVidBelt(e.target.value as VideoBeltSection)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                  >
                    {BELT_SECTIONS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Description
                </label>
                <textarea
                  rows={3}
                  placeholder="Optional coaching notes or details..."
                  value={vidDesc}
                  onChange={(e) => setVidDesc(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600 resize-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-0.5">
                  Restrict to membership types
                </label>
                <p className="text-[11px] text-zinc-500 mb-2">
                  Leave all unchecked to allow every membership with access to this section.
                </p>

                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3.5 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {VIDEO_ACCESS_GROUP_OPTIONS.map((opt) => {
                      const checked = vidAllowedGroups.includes(opt.id);
                      return (
                        <label
                          key={opt.id}
                          className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                            checked
                              ? 'bg-red-600/15 border-red-600/50 text-white'
                              : 'bg-zinc-900 border-zinc-800 text-zinc-300 hover:border-zinc-700'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAllowedGroup(opt.id)}
                            className="mt-0.5 rounded accent-red-600"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold leading-tight">{opt.label}</div>
                            {opt.helper && (
                              <div className="text-[10px] text-zinc-400 leading-snug mt-0.5">
                                {opt.helper}
                              </div>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setVideoModal(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingModal}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider shadow"
                >
                  {savingModal ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Program Add / Edit Modal */}
      {programModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setProgramModal(null)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                {programModal.mode === 'edit' ? 'Edit Category' : 'Add Category'}
              </h3>
              <button
                type="button"
                onClick={() => setProgramModal(null)}
                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveProgram} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Category / Program Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Fundamental Combatives"
                  value={programNameInput}
                  onChange={(e) => setProgramNameInput(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Description (optional)
                </label>
                <input
                  type="text"
                  placeholder="Short description..."
                  value={programDescInput}
                  onChange={(e) => setProgramDescInput(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setProgramModal(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingModal}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider"
                >
                  {savingModal ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-Category Add / Edit Modal */}
      {categoryModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCategoryModal(null)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                {categoryModal.mode === 'edit' ? 'Edit Sub-Category' : 'Add Sub-Category'}
              </h3>
              <button
                type="button"
                onClick={() => setCategoryModal(null)}
                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveCategory} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Sub-Category Name
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Mount Escapes"
                  value={categoryNameInput}
                  onChange={(e) => setCategoryNameInput(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCategoryModal(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingModal}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider"
                >
                  {savingModal ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / Edit Technique Modal */}
      {techniqueModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setTechniqueModal(null)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-black uppercase tracking-wide text-white">
                {techniqueModal.mode === 'edit' ? 'Rename Technique' : 'Add Technique'}
              </h3>
              <button
                type="button"
                onClick={() => setTechniqueModal(null)}
                className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTechniqueModal} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                  Technique Name
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  placeholder="e.g. Trap and Roll"
                  value={techniqueNameInput}
                  onChange={(e) => setTechniqueNameInput(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setTechniqueModal(null)}
                  className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingModal || !techniqueNameInput.trim()}
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider"
                >
                  {savingModal ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-sm w-full p-6 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-black uppercase tracking-wide text-white">
              Confirm Delete
            </h3>
            <p className="text-xs text-zinc-300 leading-relaxed">
              Delete <strong className="text-white">{confirmDelete.label}</strong>
              {confirmDelete.kind !== 'video' ? ' and all items inside it' : ''}? This cannot be
              undone.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingModal}
                onClick={handleConfirmDeleteAction}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider"
              >
                {savingModal ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      <VideoPlayerModal video={previewVideo} onClose={() => setPreviewVideo(null)} />
    </div>
  );
};
