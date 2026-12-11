import React, { useMemo, useState } from 'react';
import {
  WaiverBlock,
  WaiverBlockType,
  WaiverDocument,
  WaiverFormField,
  WaiverSignatureRecord,
} from '../types';
import { DEFAULT_LIABILITY_WAIVER_TEMPLATE } from '../data/mockData';
import { sanitizeSafeImageUrl } from '../services/firestoreSheets';
import { SignedWaiverPdfModal } from './SignedWaiverPdfModal';
import { downloadSignedWaiverPdf } from '../utils/waiverPdf';
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  CheckSquare,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  Flame,
  FormInput,
  History,
  List,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';

interface AdminWaiverManagerProps {
  waivers: WaiverDocument[];
  signatures: WaiverSignatureRecord[];
  portalLogoUrl?: string;
  onAddWaiver: (waiver: WaiverDocument) => Promise<void> | void;
  onUpdateWaiver: (
    id: string,
    patch: Partial<Omit<WaiverDocument, 'id' | 'createdBy'>>
  ) => Promise<void> | void;
  onDeleteWaiver: (id: string) => Promise<void> | void;
}

function createEmptyBlock(type: WaiverBlockType): WaiverBlock {
  const id = `blk-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  if (type === 'checklist') {
    return {
      id,
      type: 'checklist',
      title: 'Check Marker Acknowledgments',
      items: [{ id: `chk-${Date.now()}`, text: 'I acknowledge and agree.', required: true }],
    };
  }
  if (type === 'bullets') {
    return {
      id,
      type: 'bullets',
      title: 'Academy Rules & Guidelines',
      items: [{ id: `bul-${Date.now()}`, text: 'Respect instructors, teammates, and equipment.' }],
    };
  }
  if (type === 'form') {
    return {
      id,
      type: 'form',
      title: 'Participant Information',
      fields: [
        {
          id: `fld-${Date.now()}`,
          label: 'Full Name',
          fieldType: 'text',
          required: true,
          halfWidth: false,
          placeholder: 'Enter full name',
        },
      ],
    };
  }
  return {
    id,
    type: 'text',
    title: 'New Legal Section',
    requireInitials: false,
    requireCheckbox: false,
    body: 'Enter agreement terms and safety expectations here.',
  };
}

function bumpPatchVersion(versionStr: string): string {
  const match = versionStr.trim().match(/^(\d+(?:\.\d+)*)\.(\d+)$/);
  if (match) {
    return `${match[1]}.${Number(match[2]) + 1}`;
  }
  const num = Number(versionStr);
  if (!Number.isNaN(num)) {
    return `${num + 1}`;
  }
  return `${versionStr || '2026'}.1`;
}

export const AdminWaiverManager: React.FC<AdminWaiverManagerProps> = ({
  waivers,
  signatures,
  portalLogoUrl,
  onAddWaiver,
  onUpdateWaiver,
  onDeleteWaiver,
}) => {
  const [selectedWaiverIdForSignatures, setSelectedWaiverIdForSignatures] = useState<string | null>(
    null
  );
  const [viewingPdf, setViewingPdf] = useState<{
    waiver: WaiverDocument | undefined;
    signature: WaiverSignatureRecord;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Builder Modal State (Image 3)
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingOriginalWaiver, setEditingOriginalWaiver] = useState<WaiverDocument | null>(null);
  const [archiveOldOnSave, setArchiveOldOnSave] = useState(true);
  const [bannerNotification, setBannerNotification] = useState<{
    type: 'success' | 'info';
    message: string;
  } | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftOrder, setDraftOrder] = useState(1);
  const [draftVersion, setDraftVersion] = useState('2026.1');
  const [draftAudience, setDraftAudience] =
    useState<WaiverDocument['targetAudience']>('All Members');
  const [draftLogoUrl, setDraftLogoUrl] = useState('');
  const [draftIntro, setDraftIntro] = useState('');
  const [draftBlocks, setDraftBlocks] = useState<WaiverBlock[]>([]);
  const [draftIsActive, setDraftIsActive] = useState(true);
  const [draftRequireLogin, setDraftRequireLogin] = useState(true);
  const [draftRequireGuardian, setDraftRequireGuardian] = useState(true);
  const [reSignAllOnSave, setReSignAllOnSave] = useState(true);
  const [saving, setSaving] = useState(false);
  const [builderError, setBuilderError] = useState<string | null>(null);

  const sortedWaivers = useMemo(
    () =>
      [...waivers].sort((a, b) => {
        if (Boolean(a.isArchived) !== Boolean(b.isArchived)) {
          return a.isArchived ? 1 : -1;
        }
        return (a.order ?? 99) - (b.order ?? 99);
      }),
    [waivers]
  );

  const openNewWaiverBuilder = () => {
    setEditingId(null);
    setEditingOriginalWaiver(null);
    setArchiveOldOnSave(false);
    setDraftTitle('New Academy Waiver');
    setDraftOrder(waivers.length + 1);
    setDraftVersion('1.0');
    setDraftAudience('All Members');
    setDraftLogoUrl('');
    setDraftIntro(
      'Please read carefully before signing. Required for all participants before engaging in activities with West Texas Combatives.'
    );
    setDraftBlocks([
      {
        id: `blk-${Date.now()}`,
        type: 'text',
        title: '1. Conduct and Safety Agreement',
        requireInitials: true,
        body: 'All members must treat instructors, staff, and fellow athletes with the highest level of respect and follow mat safety protocols.',
      },
    ]);
    setDraftIsActive(true);
    setDraftRequireLogin(true);
    setDraftRequireGuardian(false);
    setReSignAllOnSave(false);
    setBuilderError(null);
    setIsBuilderOpen(true);
  };

  const openEditWaiverBuilder = (waiver: WaiverDocument) => {
    setEditingId(waiver.id);
    setEditingOriginalWaiver(waiver);
    setArchiveOldOnSave(true);
    setDraftTitle(waiver.title);
    setDraftOrder(waiver.order ?? 1);
    setDraftVersion(bumpPatchVersion(waiver.version || '1.0'));
    setDraftAudience(waiver.targetAudience || 'All Members');
    setDraftLogoUrl(waiver.logoUrl || '');
    setDraftIntro(waiver.intro || '');
    setDraftBlocks(
      waiver.blocks && waiver.blocks.length > 0
        ? JSON.parse(JSON.stringify(waiver.blocks))
        : [
            {
              id: `blk-${Date.now()}`,
              type: 'text',
              title: 'Agreement & Terms',
              body: waiver.content || '',
              requireCheckbox: true,
              checkboxLabel: 'I agree to the terms of this waiver.',
            },
          ]
    );
    setDraftIsActive(true);
    setDraftRequireLogin(waiver.requiredOnLogin !== false);
    setDraftRequireGuardian(Boolean(waiver.requireGuardianIfMinor));
    setReSignAllOnSave(true);
    setBuilderError(null);
    setIsBuilderOpen(true);
  };

  const handleLoadLiabilityTemplate = () => {
    setDraftTitle(DEFAULT_LIABILITY_WAIVER_TEMPLATE.title);
    setDraftIntro(DEFAULT_LIABILITY_WAIVER_TEMPLATE.intro || '');
    setDraftBlocks(JSON.parse(JSON.stringify(DEFAULT_LIABILITY_WAIVER_TEMPLATE.blocks || [])));
    setDraftIsActive(true);
    setDraftRequireLogin(true);
    setDraftRequireGuardian(true);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 350 * 1024) {
      setBuilderError('Logo image must be under 350 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setDraftLogoUrl(reader.result);
        setBuilderError(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const moveBlock = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= draftBlocks.length) return;
    const copy = [...draftBlocks];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setDraftBlocks(copy);
  };

  const updateBlock = (index: number, patch: Partial<WaiverBlock>) => {
    setDraftBlocks((prev) => prev.map((b, i) => (i === index ? { ...b, ...patch } : b)));
  };

  const removeBlock = (index: number) => {
    setDraftBlocks((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSaveWaiver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) {
      setBuilderError('Please enter a waiver title.');
      return;
    }
    const cleanVersion = draftVersion.trim() || '1.0';
    setBuilderError(null);
    setSaving(true);

    const effectiveDate = new Date().toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });

    try {
      if (editingId && archiveOldOnSave) {
        const oldWaiver = waivers.find((w) => w.id === editingId) || editingOriginalWaiver;
        const oldVersion = oldWaiver?.version || 'previous';
        const signatureCount = signatures.filter((s) => s.waiverId === editingId).length;

        // 1. Archive the old waiver so all historical signatures stay safely preserved
        await onUpdateWaiver(editingId, {
          isArchived: true,
          isActive: false,
        });

        // 2. Create the replacement active waiver with a new unique ID and updated content
        const newWaiverId = `waiver-${Date.now()}`;
        await onAddWaiver({
          id: newWaiverId,
          title: draftTitle.trim(),
          order: draftOrder,
          version: cleanVersion,
          effectiveDate,
          content: '',
          targetAudience: draftAudience,
          createdBy: oldWaiver?.createdBy || 'Academy Admin',
          logoUrl: draftLogoUrl,
          intro: draftIntro,
          isActive: draftIsActive,
          isArchived: false,
          requiredOnLogin: draftRequireLogin,
          requireGuardianIfMinor: draftRequireGuardian,
          blocks: draftBlocks,
        });

        // Return to waivers overview to show both the new active waiver and the archived version
        if (selectedWaiverIdForSignatures === editingId) {
          setSelectedWaiverIdForSignatures(null);
        }

        setBannerNotification({
          type: 'success',
          message: `Previous waiver (v${oldVersion}) has been archived with ${signatureCount} signature${
            signatureCount === 1 ? '' : 's'
          } preserved. New active waiver (v${cleanVersion}) is now live.`,
        });
      } else if (editingId) {
        // Direct in-place update if archive was explicitly unchecked
        await onUpdateWaiver(editingId, {
          title: draftTitle.trim(),
          order: draftOrder,
          version: cleanVersion,
          effectiveDate,
          targetAudience: draftAudience,
          logoUrl: draftLogoUrl,
          intro: draftIntro,
          isActive: draftIsActive,
          requiredOnLogin: draftRequireLogin,
          requireGuardianIfMinor: draftRequireGuardian,
          blocks: draftBlocks,
        });

        setBannerNotification({
          type: 'success',
          message: `Waiver (v${cleanVersion}) updated successfully.`,
        });
      } else {
        // Create brand new waiver
        const newWaiverId = `waiver-${Date.now()}`;
        await onAddWaiver({
          id: newWaiverId,
          title: draftTitle.trim(),
          order: draftOrder,
          version: cleanVersion,
          effectiveDate,
          content: '',
          targetAudience: draftAudience,
          createdBy: 'Academy Admin',
          logoUrl: draftLogoUrl,
          intro: draftIntro,
          isActive: draftIsActive,
          isArchived: false,
          requiredOnLogin: draftRequireLogin,
          requireGuardianIfMinor: draftRequireGuardian,
          blocks: draftBlocks,
        });

        setBannerNotification({
          type: 'success',
          message: `New waiver (v${cleanVersion}) created successfully.`,
        });
      }
      setIsBuilderOpen(false);
    } catch (err: any) {
      setBuilderError(err?.message || 'Failed to save waiver');
    } finally {
      setSaving(false);
    }
  };

  const selectedWaiverForSignatures = waivers.find(
    (w) => w.id === selectedWaiverIdForSignatures
  );
  const signedMembersForSelected = useMemo(() => {
    if (!selectedWaiverForSignatures) return [];
    return signatures
      .filter((s) => s.waiverId === selectedWaiverForSignatures.id)
      .sort((a, b) =>
        String(b.signedAtIso || b.signedDate).localeCompare(
          String(a.signedAtIso || a.signedDate)
        )
      );
  }, [signatures, selectedWaiverForSignatures]);

  const relatedVersions = useMemo(() => {
    if (!selectedWaiverForSignatures) return [];
    const baseTitle = selectedWaiverForSignatures.title.trim().toLowerCase();
    return waivers
      .filter((w) => w.title.trim().toLowerCase() === baseTitle)
      .sort((a, b) => {
        if (Boolean(a.isArchived) !== Boolean(b.isArchived)) return a.isArchived ? 1 : -1;
        return (b.version || '').localeCompare(a.version || '', undefined, { numeric: true });
      });
  }, [waivers, selectedWaiverForSignatures]);

  const previewLogo = sanitizeSafeImageUrl(draftLogoUrl || portalLogoUrl || '');

  // Signed Members Detail View (Clicking a Waiver Card in Image 2)
  if (selectedWaiverForSignatures) {
    const isCurrentArchived = Boolean(selectedWaiverForSignatures.isArchived);

    return (
      <div className="space-y-6">
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSelectedWaiverIdForSignatures(null)}
              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <div className="text-xs font-mono uppercase tracking-wider text-zinc-400 flex items-center gap-2">
                <span>Signed Members Roster · v{selectedWaiverForSignatures.version}</span>
                {isCurrentArchived ? (
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase">
                    Archived Version
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold uppercase">
                    Active Waiver
                  </span>
                )}
              </div>
              <h2 className="text-xl font-black uppercase tracking-wide text-white">
                {selectedWaiverForSignatures.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => openEditWaiverBuilder(selectedWaiverForSignatures)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold border border-zinc-700 transition-colors"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit &amp; preview</span>
            </button>
          </div>
        </div>

        {isCurrentArchived && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <Archive className="w-5 h-5 text-amber-400 shrink-0" />
              <div className="text-xs text-zinc-300">
                <span className="font-bold text-amber-300">Archived Version: </span>
                This waiver is archived and kept for historical record compliance. All completed signatures and PDF downloads below remain preserved. Click &quot;Edit &amp; preview&quot; to branch a new active waiver from these terms.
              </div>
            </div>
          </div>
        )}

        {relatedVersions.length > 1 && (
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-zinc-400 font-bold uppercase tracking-wider text-[11px] flex items-center gap-1.5 mr-1">
              <History className="w-3.5 h-3.5 text-zinc-400" />
              <span>All Versions:</span>
            </span>
            {relatedVersions.map((rw) => {
              const isCurrent = rw.id === selectedWaiverForSignatures.id;
              const sigCount = signatures.filter((s) => s.waiverId === rw.id).length;
              return (
                <button
                  key={rw.id}
                  type="button"
                  onClick={() => setSelectedWaiverIdForSignatures(rw.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-colors flex items-center gap-1.5 ${
                    isCurrent
                      ? 'bg-red-600 text-white shadow'
                      : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700 hover:text-white border border-zinc-700'
                  }`}
                >
                  <span>v{rw.version}</span>
                  <span className="text-[10px] opacity-75">
                    ({rw.isArchived ? 'Archived' : 'Active'} · {sigCount})
                  </span>
                </button>
              );
            })}
          </div>
        )}

        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
          <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-black uppercase tracking-wider text-white">
                Completed Signatures ({signedMembersForSelected.length})
              </h3>
              <p className="text-xs text-zinc-400 mt-0.5">
                Click any member name to view, print, or download their signed PDF copy.
              </p>
            </div>
          </div>

          {signedMembersForSelected.length === 0 ? (
            <div className="p-10 text-center text-xs text-zinc-400">
              No members have signed this waiver yet.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80">
              {signedMembersForSelected.map((sig) => (
                <div
                  key={sig.id}
                  className="px-6 py-4 flex flex-wrap items-center justify-between gap-4 hover:bg-zinc-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setViewingPdf({ waiver: selectedWaiverForSignatures, signature: sig })
                    }
                    className="text-left group"
                  >
                    <div className="text-sm font-black text-white group-hover:text-red-400 transition-colors flex items-center gap-2">
                      <span>{sig.userName}</span>
                      <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-red-400" />
                    </div>
                    <div className="text-xs font-mono text-zinc-400 mt-0.5">
                      {sig.userEmail || 'Verified Account'} · Signed {sig.signedDate} · v
                      {sig.waiverVersion || selectedWaiverForSignatures.version}
                    </div>
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setViewingPdf({ waiver: selectedWaiverForSignatures, signature: sig })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold border border-zinc-700 transition-colors"
                    >
                      <FileText className="w-3.5 h-3.5 text-red-400" />
                      <span>Open PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadSignedWaiverPdf(selectedWaiverForSignatures, sig, portalLogoUrl)
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {viewingPdf && (
          <SignedWaiverPdfModal
            waiver={viewingPdf.waiver}
            signature={viewingPdf.signature}
            fallbackLogoUrl={portalLogoUrl}
            onClose={() => setViewingPdf(null)}
          />
        )}
      </div>
    );
  }

  const activeWaiversList = sortedWaivers.filter((w) => !w.isArchived);
  const archivedWaiversList = sortedWaivers.filter((w) => w.isArchived);

    const renderWaiverCard = (waiver: WaiverDocument) => {
      const signedCount = signatures.filter((s) => s.waiverId === waiver.id).length;
      const sectionCount = waiver.blocks?.length ?? 1;
      const isArchived = Boolean(waiver.isArchived);

      return (
        <div
          key={waiver.id}
          className={`bg-zinc-900 border rounded-2xl p-5 flex flex-col justify-between gap-4 transition-all ${
            isArchived
              ? 'border-zinc-800/70 opacity-75'
              : 'border-zinc-800 hover:border-red-600/50 shadow-sm'
          }`}
        >
          <button
            type="button"
            onClick={() => setSelectedWaiverIdForSignatures(waiver.id)}
            className="text-left group w-full"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-black uppercase tracking-wide text-white group-hover:text-red-400 transition-colors leading-snug">
                {waiver.title}
              </h3>
              <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-red-400 shrink-0 mt-1" />
            </div>

            <div className="flex flex-wrap items-center gap-2 mt-2 text-xs text-zinc-400">
              <span>
                {sectionCount} section{sectionCount === 1 ? '' : 's'}
              </span>
              <span>·</span>
              <span className="text-emerald-400 font-semibold">{signedCount} signed</span>
              <span>·</span>
              <span className="font-mono">v{waiver.version}</span>
            </div>

            <div className="flex flex-wrap gap-1.5 mt-3">
              {waiver.isActive !== false && !isArchived ? (
                <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-bold uppercase">
                  Active
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded bg-zinc-800 text-amber-400 border border-amber-500/30 text-[10px] font-bold uppercase">
                  {isArchived ? 'Archived' : 'Inactive'}
                </span>
              )}
              {waiver.requiredOnLogin !== false && !isArchived && (
                <span className="px-2 py-0.5 rounded bg-red-600/15 text-red-400 border border-red-600/30 text-[10px] font-bold uppercase">
                  Required on Login
                </span>
              )}
            </div>
          </button>

          <div className="pt-3 border-t border-zinc-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => openEditWaiverBuilder(waiver)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold border border-zinc-700 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit &amp; preview</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateWaiver(waiver.id, {
                    isArchived: !isArchived,
                    isActive: isArchived ? true : false,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold border border-zinc-700 transition-colors"
              >
                {isArchived ? (
                  <>
                    <ArchiveRestore className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </>
                ) : (
                  <>
                    <Archive className="w-3.5 h-3.5" />
                    <span>Archive</span>
                  </>
                )}
              </button>
            </div>

            {confirmDeleteId === waiver.id ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    onDeleteWaiver(waiver.id);
                    setConfirmDeleteId(null);
                  }}
                  className="px-2 py-1 rounded bg-red-600 text-white text-[11px] font-bold"
                >
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="px-2 py-1 rounded bg-zinc-800 text-zinc-300 text-[11px]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(waiver.id)}
                className="p-2 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-zinc-800 transition-colors"
                title="Delete waiver"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      );
    };

    return (
      <div className="space-y-6">
        {/* Banner notification */}
        {bannerNotification && (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-4 flex items-center justify-between gap-3 text-xs text-emerald-200">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>{bannerNotification.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerNotification(null)}
              className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Header Matching Image 2 */}
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black uppercase tracking-wide text-white">WAIVERS</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Waiver types athletes initial, fill out, and sign. Open a waiver card to view its signed PDFs.
            </p>
          </div>

          <button
            type="button"
            onClick={openNewWaiverBuilder}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-red-600/25 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>New waiver</span>
          </button>
        </div>

        {/* Active Waiver Cards Grid */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <div className="text-xs font-black uppercase tracking-wider text-zinc-300">
              Active Academy Waivers ({activeWaiversList.length})
            </div>
          </div>
          {activeWaiversList.length === 0 ? (
            <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center text-xs text-zinc-400">
              No active waivers. Click &quot;New waiver&quot; above to create one.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {activeWaiversList.map(renderWaiverCard)}
            </div>
          )}
        </div>

        {/* Archived Waivers Grid */}
        {archivedWaiversList.length > 0 && (
          <div className="pt-6 border-t border-zinc-800/80">
            <div className="mb-3">
              <div className="text-xs font-black uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Archive className="w-3.5 h-3.5 text-amber-400" />
                <span>Archived Waivers ({archivedWaiversList.length})</span>
              </div>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Historical waiver versions preserved for legal record-keeping. Click any card to view completed signatures and download signed PDFs.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {archivedWaiversList.map(renderWaiverCard)}
            </div>
          </div>
        )}

        {/* Split-Screen Edit & Preview Waiver Modal (Matching Image 3) */}
        {isBuilderOpen && (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
            <form
              onSubmit={handleSaveWaiver}
              className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-6xl w-full max-h-[94vh] flex flex-col shadow-2xl overflow-hidden"
            >
              {/* Modal Header */}
              <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-5 h-5 text-red-500" />
                  <div>
                    <h2 className="text-base font-black uppercase tracking-wide text-white">
                      {editingOriginalWaiver ? 'Edit & update waiver' : 'New academy waiver'}
                    </h2>
                    {editingOriginalWaiver && (
                      <div className="text-[11px] font-mono text-zinc-400">
                        Editing v{editingOriginalWaiver.version} · Replacement will be published as v{draftVersion}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLoadLiabilityTemplate}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-xs font-bold text-zinc-200 transition-colors"
                  >
                    Load Liability Waiver Template
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsBuilderOpen(false)}
                    className="p-1.5 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Split Body: Left Editor, Right Live Preview */}
              <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-zinc-800">
                {/* LEFT: Editor Controls */}
                <div className="overflow-y-auto p-5 space-y-5">
                  {/* Archive and Replacement Informative Notice */}
                  {editingOriginalWaiver && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-start gap-3">
                      <Archive className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                      <div className="text-xs text-zinc-300 leading-relaxed">
                        <span className="font-bold text-amber-300">Waiver Version Replacement: </span>
                        Saving these edits will automatically archive the previous version (
                        <span className="font-mono font-bold text-white">v{editingOriginalWaiver.version}</span>
                        ) and replace it with this new version (
                        <span className="font-mono font-bold text-emerald-400">v{draftVersion}</span>
                        ). All {signatures.filter((s) => s.waiverId === editingOriginalWaiver.id).length} previous signatures remain safely preserved in the archive.
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-bold text-zinc-300 mb-1">Title</label>
                      <input
                        type="text"
                        required
                        value={draftTitle}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm font-bold text-white focus:outline-none focus:border-red-600"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        {editingOriginalWaiver ? 'New Version' : 'Version'}
                      </label>
                      <input
                        type="text"
                        required
                        value={draftVersion}
                        onChange={(e) => setDraftVersion(e.target.value)}
                        placeholder="e.g. 1.3"
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-red-600"
                      />
                    </div>
                    <div className="sm:col-span-1">
                      <label className="block text-xs font-bold text-zinc-300 mb-1">Order</label>
                      <input
                        type="number"
                        min={1}
                        max={999}
                        value={draftOrder}
                        onChange={(e) => setDraftOrder(Number(e.target.value) || 1)}
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-red-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      Target Audience
                    </label>
                    <select
                      value={draftAudience}
                      onChange={(e) => setDraftAudience(e.target.value as any)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-red-600"
                    >
                      <option value="All Members">All Members</option>
                      <option value="New Students">New Students</option>
                      <option value="Tournament Competitors">Tournament Competitors</option>
                    </select>
                  </div>

                {/* Waiver Patch Logo */}
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-2.5">
                  <label className="block text-xs font-bold text-zinc-200">
                    Waiver patch logo
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Upload logo</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleLogoUpload}
                        className="hidden"
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="Or paste logo image URL..."
                      value={draftLogoUrl}
                      onChange={(e) => setDraftLogoUrl(e.target.value)}
                      className="flex-1 min-w-[180px] bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500">
                    Uses the academy menu patch when a custom logo is empty.
                  </p>
                </div>

                {/* Introduction */}
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Introduction (optional)
                  </label>
                  <textarea
                    rows={3}
                    value={draftIntro}
                    onChange={(e) => setDraftIntro(e.target.value)}
                    placeholder="Read carefully before signing..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                {/* Custom Sections / Blocks */}
                <div className="space-y-3">
                  <div className="text-xs font-bold text-zinc-200">
                    Sections — legal paragraphs, initials, check marker lists, bullets &amp; fill-in forms
                  </div>

                  {draftBlocks.map((block, index) => (
                    <div
                      key={block.id}
                      className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-black text-red-400">
                            {index + 1}.
                          </span>
                          <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-mono uppercase text-zinc-300">
                            {block.type}
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveBlock(index, -1)}
                            disabled={index === 0}
                            className="p-1.5 rounded bg-zinc-900 text-zinc-400 hover:text-white disabled:opacity-30"
                            title="Move up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveBlock(index, 1)}
                            disabled={index === draftBlocks.length - 1}
                            className="p-1.5 rounded bg-zinc-900 text-zinc-400 hover:text-white disabled:opacity-30"
                            title="Move down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeBlock(index)}
                            className="p-1.5 rounded bg-zinc-900 text-zinc-400 hover:text-red-400"
                            title="Remove section"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <input
                        type="text"
                        value={block.title}
                        onChange={(e) => updateBlock(index, { title: e.target.value })}
                        placeholder="Section heading"
                        className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-2 text-xs font-bold uppercase text-white focus:outline-none focus:border-red-600"
                      />

                      {block.type === 'text' && (
                        <>
                          <textarea
                            rows={4}
                            value={block.body || ''}
                            onChange={(e) => updateBlock(index, { body: e.target.value })}
                            placeholder="Section legal text..."
                            className="w-full bg-zinc-900 border border-zinc-800 rounded-lg p-3 text-xs text-zinc-200 focus:outline-none focus:border-red-600"
                          />
                          <div className="flex flex-wrap gap-4 text-xs text-zinc-300">
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(block.requireInitials)}
                                onChange={(e) =>
                                  updateBlock(index, { requireInitials: e.target.checked })
                                }
                                className="accent-red-600"
                              />
                              <span>Require initials</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(block.requireCheckbox)}
                                onChange={(e) =>
                                  updateBlock(index, {
                                    requireCheckbox: e.target.checked,
                                    checkboxLabel:
                                      block.checkboxLabel || 'I agree to the terms of this waiver.',
                                  })
                                }
                                className="accent-red-600"
                              />
                              <span>Require agreement checkbox</span>
                            </label>
                          </div>
                          {block.requireCheckbox && (
                            <input
                              type="text"
                              value={block.checkboxLabel || ''}
                              onChange={(e) => updateBlock(index, { checkboxLabel: e.target.value })}
                              placeholder="Checkbox label"
                              className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white"
                            />
                          )}
                        </>
                      )}

                      {(block.type === 'checklist' || block.type === 'bullets') && (
                        <div className="space-y-2">
                          {(block.items || []).map((item, itemIdx) => (
                            <div key={item.id} className="flex items-center gap-2">
                              <span className="text-xs text-zinc-500">
                                {block.type === 'checklist' ? '☑' : '•'}
                              </span>
                              <input
                                type="text"
                                value={item.text}
                                onChange={(e) => {
                                  const nextItems = [...(block.items || [])];
                                  nextItems[itemIdx] = { ...item, text: e.target.value };
                                  updateBlock(index, { items: nextItems });
                                }}
                                className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const nextItems = (block.items || []).filter(
                                    (_, i) => i !== itemIdx
                                  );
                                  updateBlock(index, { items: nextItems });
                                }}
                                className="p-1.5 text-zinc-500 hover:text-red-400"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              const nextItems = [
                                ...(block.items || []),
                                {
                                  id: `item-${Date.now()}-${Math.floor(Math.random() * 100)}`,
                                  text:
                                    block.type === 'checklist'
                                      ? 'New check item'
                                      : 'New bullet point',
                                  required: true,
                                },
                              ];
                              updateBlock(index, { items: nextItems });
                            }}
                            className="text-xs font-bold text-red-400 hover:text-red-300 flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              Add {block.type === 'checklist' ? 'checkbox item' : 'bullet point'}
                            </span>
                          </button>
                        </div>
                      )}

                      {block.type === 'form' && (
                        <div className="space-y-2">
                          {(block.fields || []).map((field, fIdx) => (
                            <div
                              key={field.id}
                              className="grid grid-cols-12 gap-2 items-center bg-zinc-900/70 p-2 rounded-lg border border-zinc-800"
                            >
                              <input
                                type="text"
                                value={field.label}
                                onChange={(e) => {
                                  const nextFields = [...(block.fields || [])];
                                  nextFields[fIdx] = { ...field, label: e.target.value };
                                  updateBlock(index, { fields: nextFields });
                                }}
                                placeholder="Field label"
                                className="col-span-5 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-xs text-white"
                              />
                              <select
                                value={field.fieldType}
                                onChange={(e) => {
                                  const nextFields = [...(block.fields || [])];
                                  nextFields[fIdx] = {
                                    ...field,
                                    fieldType: e.target.value as WaiverFormField['fieldType'],
                                  };
                                  updateBlock(index, { fields: nextFields });
                                }}
                                className="col-span-3 bg-zinc-950 border border-zinc-800 rounded px-2 py-1 text-xs text-white"
                              >
                                <option value="text">Text</option>
                                <option value="email">Email</option>
                                <option value="tel">Phone</option>
                                <option value="date">Date</option>
                                <option value="textarea">Notes</option>
                              </select>
                              <label className="col-span-3 flex items-center gap-1 text-[11px] text-zinc-300">
                                <input
                                  type="checkbox"
                                  checked={field.required}
                                  onChange={(e) => {
                                    const nextFields = [...(block.fields || [])];
                                    nextFields[fIdx] = { ...field, required: e.target.checked };
                                    updateBlock(index, { fields: nextFields });
                                  }}
                                  className="accent-red-600"
                                />
                                <span>Required</span>
                              </label>
                              <button
                                type="button"
                                onClick={() => {
                                  const nextFields = (block.fields || []).filter(
                                    (_, i) => i !== fIdx
                                  );
                                  updateBlock(index, { fields: nextFields });
                                }}
                                className="col-span-1 text-zinc-500 hover:text-red-400"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                          <button
                            type="button"
                            onClick={() => {
                              const nextFields: WaiverFormField[] = [
                                ...(block.fields || []),
                                {
                                  id: `fld-${Date.now()}-${Math.floor(Math.random() * 100)}`,
                                  label: 'New Field',
                                  fieldType: 'text',
                                  required: false,
                                  halfWidth: true,
                                },
                              ];
                              updateBlock(index, { fields: nextFields });
                            }}
                            className="text-xs font-bold text-red-400 hover:text-red-300 flex items-center gap-1"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add form field</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ))}

                  {/* Add Section Buttons */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setDraftBlocks((p) => [...p, createEmptyBlock('text')])}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200"
                    >
                      <Plus className="w-3.5 h-3.5 text-red-400" />
                      <span>Add text section</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftBlocks((p) => [...p, createEmptyBlock('checklist')])}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200"
                    >
                      <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Add check marker list</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftBlocks((p) => [...p, createEmptyBlock('bullets')])}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200"
                    >
                      <List className="w-3.5 h-3.5 text-amber-400" />
                      <span>Add bullet list</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftBlocks((p) => [...p, createEmptyBlock('form')])}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold text-zinc-200"
                    >
                      <FormInput className="w-3.5 h-3.5 text-blue-400" />
                      <span>Add fill-in form</span>
                    </button>
                  </div>
                </div>

                {/* Activation & Re-sign Controls Matching Image 3 */}
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftIsActive}
                      onChange={(e) => setDraftIsActive(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    <span className="text-xs font-bold text-white">
                      Active (members are asked to sign)
                    </span>
                  </label>

                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftRequireLogin}
                      onChange={(e) => setDraftRequireLogin(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    <span className="text-xs text-zinc-300">
                      Lock portal access on login until non-admin members sign this waiver
                    </span>
                  </label>

                  <label className="flex items-center gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftRequireGuardian}
                      onChange={(e) => setDraftRequireGuardian(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                    <span className="text-xs text-zinc-300">
                      Include guardian countersignature line
                    </span>
                  </label>

                  {editingOriginalWaiver && (
                    <div className="pt-2 border-t border-zinc-800 space-y-2">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={archiveOldOnSave}
                          onChange={(e) => setArchiveOldOnSave(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-red-600"
                        />
                        <div>
                          <span className="text-xs font-bold text-white block">
                            Archive previous waiver (v{editingOriginalWaiver.version}) and replace with this version
                          </span>
                          <span className="text-[11px] text-zinc-400 block mt-0.5">
                            Preserves legal signature history ({signatures.filter((s) => s.waiverId === editingOriginalWaiver.id).length} signed) in the archive while publishing this new active waiver for athletes.
                          </span>
                        </div>
                      </label>
                    </div>
                  )}
                </div>

                {builderError && (
                  <div className="rounded-xl bg-red-600/15 border border-red-600/40 px-4 py-2.5 text-xs text-red-200">
                    {builderError}
                  </div>
                )}
              </div>

              {/* RIGHT: Live Member Preview Sheet Matching Image 3 */}
              <div className="overflow-y-auto p-5 bg-zinc-950/70">
                <div className="text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">
                  Live member preview
                </div>

                <div className="bg-white text-zinc-900 rounded-2xl p-6 sm:p-8 shadow-xl space-y-5">
                  <div className="text-center space-y-1.5">
                    {previewLogo ? (
                      <img
                        src={previewLogo}
                        alt="Waiver patch"
                        className="w-12 h-12 mx-auto rounded-lg object-contain"
                      />
                    ) : (
                      <div className="w-11 h-11 mx-auto rounded-xl bg-zinc-950 text-red-500 flex items-center justify-center">
                        <Flame className="w-5 h-5" />
                      </div>
                    )}
                    <div className="text-xs text-zinc-500 font-semibold">West Texas Combatives</div>
                    <h3 className="text-lg font-black uppercase tracking-tight text-zinc-900">
                      {draftTitle || 'UNTITLED WAIVER'}
                    </h3>
                  </div>

                  {/* Preview Athlete Metadata */}
                  <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 grid grid-cols-2 gap-3 text-[11px]">
                    <div>
                      <div className="text-zinc-400 font-semibold">Athlete first name</div>
                      <div className="font-bold text-zinc-900">First name</div>
                    </div>
                    <div>
                      <div className="text-zinc-400 font-semibold">Athlete last name</div>
                      <div className="font-bold text-zinc-900">Last name</div>
                    </div>
                  </div>

                  {draftIntro && (
                    <p className="text-xs text-zinc-600 leading-relaxed">{draftIntro}</p>
                  )}

                  <div className="space-y-4">
                    {draftBlocks.map((block, idx) => (
                      <div key={block.id} className="border-t border-zinc-200 pt-3 flex gap-3">
                        {block.requireInitials && (
                          <div className="shrink-0 w-10 text-center font-mono font-bold text-zinc-400 text-xs pt-0.5">
                            ____
                          </div>
                        )}
                        <div className="flex-1 space-y-1.5">
                          <div className="text-xs font-black text-zinc-900">
                            {idx + 1}. {block.title}
                          </div>
                          {block.type === 'text' && block.body && (
                            <p className="text-[11px] text-zinc-600 whitespace-pre-line leading-relaxed">
                              {block.body}
                            </p>
                          )}
                          {block.requireCheckbox && (
                            <div className="text-[11px] text-zinc-800 font-semibold flex items-center gap-1.5">
                              <span>☑</span>
                              <span>
                                {block.checkboxLabel || 'I agree to the terms of this waiver.'}
                              </span>
                            </div>
                          )}
                          {block.type === 'checklist' &&
                            (block.items || []).map((item) => (
                              <div
                                key={item.id}
                                className="text-[11px] text-zinc-700 flex items-center gap-1.5"
                              >
                                <span>☑</span>
                                <span>{item.text}</span>
                              </div>
                            ))}
                          {block.type === 'bullets' && (
                            <ul className="list-disc pl-5 text-[11px] text-zinc-700 space-y-0.5">
                              {(block.items || []).map((item) => (
                                <li key={item.id}>{item.text}</li>
                              ))}
                            </ul>
                          )}
                          {block.type === 'form' && (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              {(block.fields || []).map((field) => (
                                <div
                                  key={field.id}
                                  className={`border border-zinc-300 rounded px-2 py-1 text-[10px] text-zinc-500 ${
                                    field.halfWidth ? '' : 'col-span-2'
                                  }`}
                                >
                                  {field.label}
                                  {field.required ? ' *' : ''}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Preview Signature Footer */}
                  <div className="border-t border-zinc-200 pt-4 space-y-3">
                    <div>
                      <div className="text-[11px] font-bold text-zinc-700 mb-1">
                        Athlete signature
                      </div>
                      <div className="h-9 rounded-lg border border-zinc-300 bg-zinc-50" />
                    </div>
                    {draftRequireGuardian && (
                      <div>
                        <div className="text-[11px] font-bold text-zinc-700 mb-1">
                          Guardian signature, if required
                        </div>
                        <div className="h-9 rounded-lg border border-zinc-300 bg-zinc-50" />
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Save / Cancel */}
            <div className="px-5 py-3.5 border-t border-zinc-800 flex items-center justify-end gap-3 shrink-0 bg-zinc-900">
              <button
                type="button"
                onClick={() => setIsBuilderOpen(false)}
                className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider shadow"
              >
                {saving
                  ? 'Saving...'
                  : editingOriginalWaiver && archiveOldOnSave
                  ? 'Archive Old & Publish New Waiver'
                  : 'Save Waiver'}
              </button>
            </div>
          </form>
        </div>
      )}

      {viewingPdf && (
        <SignedWaiverPdfModal
          waiver={viewingPdf.waiver}
          signature={viewingPdf.signature}
          fallbackLogoUrl={portalLogoUrl}
          onClose={() => setViewingPdf(null)}
        />
      )}
    </div>
  );
};
