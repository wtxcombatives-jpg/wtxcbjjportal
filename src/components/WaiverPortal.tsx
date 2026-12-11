import React, { useEffect, useState } from 'react';
import { WaiverDocument, WaiverSignatureRecord, UserProfile } from '../types';
import { WaiverSigningModal } from './WaiverSigningModal';
import { SignedWaiverPdfModal } from './SignedWaiverPdfModal';
import { downloadSignedWaiverPdf } from '../utils/waiverPdf';
import {
  FileText,
  CheckCircle2,
  PenTool,
  Lock,
  Check,
  Download,
  Eye,
  Clock,
} from 'lucide-react';

interface WaiverPortalProps {
  currentUser: UserProfile;
  viewerUser?: UserProfile;
  managedAthletes?: UserProfile[];
  waivers: WaiverDocument[];
  signatures: WaiverSignatureRecord[];
  requiredWaiverIds?: string[];
  isLockedGate?: boolean;
  autoOpenWaiver?: WaiverDocument | null;
  fallbackLogoUrl?: string;
  onClearAutoOpen?: () => void;
  onSignWaiver: (signature: WaiverSignatureRecord) => Promise<void> | void;
}

export function hasSignedCurrentWaiverVersion(
  signatures: WaiverSignatureRecord[],
  userId: string,
  waiver: WaiverDocument
): WaiverSignatureRecord | undefined {
  const matching = signatures
    .filter(
      (s) =>
        s.userId === userId &&
        s.waiverId === waiver.id &&
        (!s.waiverVersion || s.waiverVersion === waiver.version)
    )
    .sort((a, b) =>
      String(b.signedAtIso || b.signedDate).localeCompare(String(a.signedAtIso || a.signedDate))
    );
  return matching[0];
}

export const WaiverPortal: React.FC<WaiverPortalProps> = ({
  currentUser,
  viewerUser,
  managedAthletes = [],
  waivers,
  signatures,
  requiredWaiverIds = [],
  isLockedGate = false,
  autoOpenWaiver = null,
  fallbackLogoUrl,
  onClearAutoOpen,
  onSignWaiver,
}) => {
  const [signingWaiver, setSigningWaiver] = useState<WaiverDocument | null>(null);
  const [viewingPdf, setViewingPdf] = useState<{
    waiver: WaiverDocument;
    signature: WaiverSignatureRecord;
  } | null>(null);

  const visibleWaivers = waivers
    .filter((w) => !w.isArchived && w.isActive !== false)
    .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

  const signerOptions: UserProfile[] = React.useMemo(() => {
    if (!managedAthletes || managedAthletes.length === 0) return [currentUser];
    const byId = new Map<string, UserProfile>();
    if (currentUser.role !== 'guardian' || managedAthletes.length === 0) {
      byId.set(currentUser.id, currentUser);
    }
    managedAthletes.forEach((ath) => {
      if (ath && ath.id && !byId.has(ath.id)) byId.set(ath.id, ath);
    });
    if (!byId.has(currentUser.id)) {
      byId.set(currentUser.id, currentUser);
    }
    return Array.from(byId.values());
  }, [currentUser, managedAthletes]);

  const [selectedTargetId, setSelectedTargetId] = useState<string>(currentUser.id);

  useEffect(() => {
    if (signerOptions.length <= 1) {
      setSelectedTargetId(currentUser.id);
      return;
    }
    setSelectedTargetId((prev) => {
      if (prev && signerOptions.some((u) => u.id === prev)) return prev;
      const firstUnsignedAthlete = managedAthletes.find((ath) =>
        visibleWaivers.some((w) => !hasSignedCurrentWaiverVersion(signatures, ath.id, w))
      );
      if (firstUnsignedAthlete) return firstUnsignedAthlete.id;
      return currentUser.role === 'guardian' && managedAthletes[0]
        ? managedAthletes[0].id
        : currentUser.id;
    });
  }, [currentUser.id, currentUser.role, managedAthletes, signerOptions, signatures, visibleWaivers]);

  const activeTargetUser =
    signerOptions.find((u) => u.id === selectedTargetId) || currentUser;

  const resolvedGuardianUser =
    activeTargetUser.id !== currentUser.id
      ? currentUser
      : viewerUser && viewerUser.id !== activeTargetUser.id && viewerUser.role !== 'admin'
      ? viewerUser
      : undefined;

  useEffect(() => {
    if (autoOpenWaiver) {
      setSigningWaiver(autoOpenWaiver);
    }
  }, [autoOpenWaiver]);

  const requiredSet = new Set(requiredWaiverIds);

  const handleCloseSigningModal = () => {
    setSigningWaiver(null);
    onClearAutoOpen?.();
  };

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded bg-red-600/15 text-red-400 border border-red-600/30">
              Legal &amp; Compliance Center
            </span>
          </div>
          <h1 className="text-2xl font-black uppercase tracking-wide text-white">
            Digital Waivers &amp; Liability Portal
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            {managedAthletes.length > 0
              ? 'Select a student athlete (or your own account) below to review and sign waivers on their behalf or download completed PDFs.'
              : 'Click a waiver title to review and sign digitally, or download your completed PDF copies anytime.'}
          </p>
        </div>
      </div>

      {signerOptions.length > 1 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-4 space-y-3">
          <div className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
            Viewing &amp; Signing Waivers For
          </div>
          <div className="flex flex-wrap gap-2">
            {signerOptions.map((person) => {
              const isSelected = person.id === activeTargetUser.id;
              const unsignedCount = visibleWaivers.filter(
                (w) => !hasSignedCurrentWaiverVersion(signatures, person.id, w)
              ).length;
              const isSelf = person.id === currentUser.id;
              return (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => setSelectedTargetId(person.id)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-black tracking-wide transition-colors flex items-center gap-2 ${
                    isSelected
                      ? 'bg-red-600 text-white border-red-500 shadow'
                      : 'bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white'
                  }`}
                >
                  <span>{person.name}</span>
                  <span
                    className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded ${
                      isSelected
                        ? 'bg-black/25 text-white'
                        : 'bg-zinc-900 text-zinc-400 border border-zinc-800'
                    }`}
                  >
                    {isSelf ? (person.role === 'guardian' ? 'Guardian' : 'Self') : 'Student Athlete'}
                  </span>
                  {unsignedCount > 0 ? (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ${
                        isSelected ? 'bg-white text-red-600' : 'bg-red-600 text-white'
                      }`}
                    >
                      {unsignedCount} Unsigned
                    </span>
                  ) : (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ${
                        isSelected
                          ? 'bg-emerald-950/60 text-emerald-200'
                          : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                      }`}
                    >
                      Signed
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {resolvedGuardianUser && (
        <div className="bg-emerald-500/10 border border-emerald-500/35 rounded-2xl p-4 flex items-center justify-between gap-3 text-xs text-emerald-100">
          <div>
            <span className="font-black uppercase tracking-wider text-emerald-300">
              Guardian Waiver Access:{' '}
            </span>
            Viewing and signing waivers for student athlete{' '}
            <strong className="text-white">{activeTargetUser.name}</strong> as Guardian{' '}
            <strong className="text-white">{resolvedGuardianUser.name}</strong>.
          </div>
        </div>
      )}

      {isLockedGate && (
        <div className="bg-red-600/15 border border-red-600/40 rounded-2xl p-4 flex items-start gap-3">
          <Lock className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <div className="text-xs text-red-100 leading-relaxed">
            <div className="font-black uppercase tracking-wider text-red-300">
              Portal Access Locked Pending Required Waiver
            </div>
            Please sign the highlighted required waiver(s) below to unlock your schedule, curriculum, videos, and profile tabs.
          </div>
        </div>
      )}

      {/* Waivers List */}
      <div className="space-y-4">
        {visibleWaivers.length === 0 ? (
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-10 text-center text-xs text-zinc-400">
            No active waivers are currently assigned.
          </div>
        ) : (
          visibleWaivers.map((waiver) => {
            const currentSig = hasSignedCurrentWaiverVersion(
              signatures,
              activeTargetUser.id,
              waiver
            );
            const isSigned = Boolean(currentSig);
            const isRequired = requiredSet.has(waiver.id);

            return (
              <div
                key={waiver.id}
                className={`bg-zinc-900 border rounded-2xl p-6 transition-all shadow-sm ${
                  isSigned
                    ? 'border-emerald-500/30 bg-emerald-500/[0.01]'
                    : 'border-red-600/45 bg-red-600/[0.03]'
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex items-start gap-4">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                        isSigned
                          ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                          : 'bg-red-600/15 border border-red-600/30 text-red-500'
                      }`}
                    >
                      {isSigned ? (
                        <CheckCircle2 className="w-6 h-6" />
                      ) : (
                        <FileText className="w-6 h-6" />
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2 mb-1">
                        <span className="text-[11px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                          v{waiver.version}
                        </span>
                        <span className="text-xs font-mono text-zinc-400">
                          · {waiver.targetAudience}
                        </span>
                        <span className="text-xs font-mono text-zinc-400">
                          · Effective {waiver.effectiveDate}
                        </span>
                        {isRequired && !isSigned && (
                          <span className="px-2 py-0.5 rounded bg-red-600 text-white text-[10px] font-black uppercase tracking-wider">
                            Action Required
                          </span>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (currentSig) {
                            setViewingPdf({ waiver, signature: currentSig });
                          } else {
                            setSigningWaiver(waiver);
                          }
                        }}
                        className="text-left group"
                      >
                        <h2 className="text-lg font-black text-white group-hover:text-red-400 transition-colors underline decoration-zinc-700 group-hover:decoration-red-500 underline-offset-4">
                          {waiver.title}
                        </h2>
                      </button>
                      {waiver.intro && (
                        <p className="text-xs text-zinc-400 mt-1.5 max-w-2xl leading-relaxed">
                          {waiver.intro}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {currentSig ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setViewingPdf({ waiver, signature: currentSig })}
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold border border-zinc-700 transition-colors"
                        >
                          <Eye className="w-4 h-4 text-emerald-400" />
                          <span>View PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadSignedWaiverPdf(waiver, currentSig, fallbackLogoUrl)
                          }
                          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-bold transition-colors"
                        >
                          <Download className="w-4 h-4" />
                          <span>Save PDF</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setSigningWaiver(waiver)}
                        className="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider transition-colors flex items-center gap-1.5 shadow-lg shadow-red-600/30"
                      >
                        <PenTool className="w-4 h-4" />
                        <span>
                          {resolvedGuardianUser
                            ? `Sign for ${activeTargetUser.firstName || activeTargetUser.name}`
                            : 'Review & Sign Waiver'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {currentSig && (
                  <div className="mt-4 pt-3 border-t border-zinc-800/80 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400 font-mono">
                    <div className="flex items-center gap-2 text-emerald-400 font-bold">
                      <Check className="w-3.5 h-3.5" />
                      <span>
                        Signed Name: &ldquo;{currentSig.signatureText}&rdquo;
                        {currentSig.guardianSignatureText
                          ? ` · Guardian: "${currentSig.guardianSignatureText}"`
                          : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-zinc-500" />
                      <span>Completed: {currentSig.signedDate}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Signing Modal */}
      {signingWaiver && (
        <WaiverSigningModal
          key={`${signingWaiver.id}-${activeTargetUser.id}`}
          waiver={signingWaiver}
          currentUser={activeTargetUser}
          guardianUser={resolvedGuardianUser}
          fallbackLogoUrl={fallbackLogoUrl}
          isMandatoryLock={
            isLockedGate &&
            activeTargetUser.id === currentUser.id &&
            requiredSet.has(signingWaiver.id) &&
            !hasSignedCurrentWaiverVersion(signatures, activeTargetUser.id, signingWaiver)
          }
          onClose={handleCloseSigningModal}
          onSubmitSignature={async (sig) => {
            await onSignWaiver(sig);
            setSigningWaiver(null);
            onClearAutoOpen?.();
          }}
        />
      )}

      {/* Signed Waiver PDF Modal */}
      {viewingPdf && (
        <SignedWaiverPdfModal
          waiver={viewingPdf.waiver}
          signature={viewingPdf.signature}
          fallbackLogoUrl={fallbackLogoUrl}
          onClose={() => setViewingPdf(null)}
        />
      )}
    </div>
  );
};
