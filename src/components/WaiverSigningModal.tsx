import React, { useMemo, useState } from 'react';
import {
  UserProfile,
  WaiverBlock,
  WaiverDocument,
  WaiverSignatureRecord,
} from '../types';
import { sanitizeSafeImageUrl } from '../services/firestoreSheets';
import { SignaturePad } from './SignaturePad';
import { AlertCircle, Check, Lock, PenTool, X } from 'lucide-react';

interface WaiverSigningModalProps {
  waiver: WaiverDocument;
  currentUser: UserProfile;
  guardianUser?: UserProfile;
  fallbackLogoUrl?: string;
  isMandatoryLock?: boolean;
  onClose?: () => void;
  onSubmitSignature: (signature: WaiverSignatureRecord) => Promise<void> | void;
}

function buildInitialFormValues(
  waiver: WaiverDocument,
  currentUser: UserProfile,
  guardianUser?: UserProfile
): Record<string, string> {
  const initial: Record<string, string> = {};
  const nameParts = currentUser.name.trim().split(/\s+/);
  const guessedFirst = currentUser.firstName || nameParts[0] || '';
  const guessedLast =
    currentUser.lastName || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : '');

  for (const block of waiver.blocks || []) {
    if (block.type !== 'form' || !block.fields) continue;
    for (const field of block.fields) {
      if (field.defaultValue !== undefined) {
        initial[field.id] = field.defaultValue;
      } else if (field.id === 'firstName') {
        initial[field.id] = guessedFirst;
      } else if (field.id === 'lastName') {
        initial[field.id] = guessedLast;
      } else if (field.id === 'contactEmail') {
        initial[field.id] = currentUser.email || guardianUser?.email || '';
      } else if (field.id === 'contactPhone') {
        initial[field.id] = currentUser.phone || guardianUser?.phone || '';
      } else {
        initial[field.id] = '';
      }
    }
  }
  return initial;
}

export const WaiverSigningModal: React.FC<WaiverSigningModalProps> = ({
  waiver,
  currentUser,
  guardianUser,
  fallbackLogoUrl,
  isMandatoryLock = false,
  onClose,
  onSubmitSignature,
}) => {
  const isGuardianSigningForAthlete = Boolean(
    guardianUser && guardianUser.id !== currentUser.id && guardianUser.role !== 'admin'
  );
  const [signerFor, setSignerFor] = useState<'Myself' | 'My Child/Children'>(
    isGuardianSigningForAthlete ? 'My Child/Children' : 'Myself'
  );
  const [formValues, setFormValues] = useState<Record<string, string>>(() =>
    buildInitialFormValues(waiver, currentUser, guardianUser)
  );
  const [checkedIds, setCheckedIds] = useState<Record<string, boolean>>({});
  const [initialsByBlock, setInitialsByBlock] = useState<Record<string, string>>({});
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [printedSignature, setPrintedSignature] = useState(
    isGuardianSigningForAthlete ? guardianUser?.name || currentUser.name || '' : currentUser.name || ''
  );
  const [guardianSignature, setGuardianSignature] = useState(
    isGuardianSigningForAthlete ? guardianUser?.name || '' : ''
  );
  const [legacyAgreed, setLegacyAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  const todayStr = useMemo(() => {
    const now = new Date();
    return now.toLocaleDateString('en-US', {
      month: '2-digit',
      day: '2-digit',
      year: 'numeric',
    });
  }, []);

  const safeLogo = sanitizeSafeImageUrl(waiver.logoUrl || fallbackLogoUrl || '');
  const blocks: WaiverBlock[] = waiver.blocks || [];
  const hasBlocks = blocks.length > 0;
  const needsGuardianLine =
    signerFor === 'My Child/Children' || Boolean(waiver.requireGuardianIfMinor);

  const toggleCheck = (id: string) => {
    setCheckedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setFieldValue = (fieldId: string, val: string) => {
    setFormValues((prev) => ({ ...prev, [fieldId]: val }));
  };

  const validateAndSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError(null);

    if (hasBlocks) {
      for (const blk of blocks) {
        if (blk.requireInitials && !(initialsByBlock[blk.id] || '').trim()) {
          setValidationError(`Please enter your initials for "${blk.title}".`);
          return;
        }
        if (blk.requireCheckbox && !checkedIds[`block-${blk.id}`]) {
          setValidationError(
            `Please check the agreement box: "${blk.checkboxLabel || blk.title}".`
          );
          return;
        }
        if (blk.type === 'checklist' && blk.items) {
          for (const item of blk.items) {
            if (item.required !== false && !checkedIds[item.id]) {
              setValidationError(`Please check: "${item.text}"`);
              return;
            }
          }
        }
        if (blk.type === 'form' && blk.fields) {
          for (const field of blk.fields) {
            if (field.required && !(formValues[field.id] || '').trim()) {
              setValidationError(`Please complete required field "${field.label}" in ${blk.title}.`);
              return;
            }
          }
        }
      }
    } else if (!legacyAgreed) {
      setValidationError('Please confirm that you agree to the terms of this waiver.');
      return;
    }

    if (!signatureDataUrl && !printedSignature.trim()) {
      setValidationError('Please draw your signature in the signature box and enter your full name.');
      return;
    }
    if (!signatureDataUrl) {
      setValidationError('Please draw your signature inside the white signature box.');
      return;
    }
    if (!printedSignature.trim()) {
      setValidationError('Please enter your printed full legal name below the signature pad.');
      return;
    }
    if (signerFor === 'My Child/Children' && !guardianSignature.trim()) {
      setValidationError('Parent / Guardian printed signature is required when signing for a minor.');
      return;
    }

    const now = new Date();
    const formattedDateTime = now.toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    });

    const mergedGuardianIds = Array.from(
      new Set(
        [
          ...(Array.isArray(currentUser.guardianIds) ? currentUser.guardianIds : []),
          ...(isGuardianSigningForAthlete && guardianUser?.id ? [guardianUser.id] : []),
        ].filter(Boolean)
      )
    );

    const record: WaiverSignatureRecord = {
      id: `sig-${waiver.id}-${currentUser.id}-${Date.now()}`,
      waiverId: waiver.id,
      waiverTitle: waiver.title,
      waiverVersion: waiver.version,
      userId: currentUser.id,
      userName: currentUser.name,
      userEmail: currentUser.email || guardianUser?.email || '',
      signedDate: formattedDateTime,
      signedAtIso: now.toISOString(),
      signatureText: printedSignature.trim(),
      signatureImageDataUrl: signatureDataUrl,
      ...(guardianSignature.trim()
        ? { guardianSignatureText: guardianSignature.trim() }
        : {}),
      formValues,
      checkedItemIds: Object.keys(checkedIds).filter((k) => checkedIds[k]),
      initialsByBlockId: initialsByBlock,
      signerFor,
      ...(mergedGuardianIds.length > 0 ? { guardianIds: mergedGuardianIds } : {}),
      ipAddress: 'Verified Portal Session',
    };

    try {
      setSubmitting(true);
      await onSubmitSignature(record);
    } catch (err: any) {
      setValidationError(err?.message || 'Unable to save waiver signature. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-zinc-950 border border-zinc-800 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden my-auto max-h-[94vh] flex flex-col">
        {/* Top Banner Matching Image 1 */}
        <div className="bg-black border-b border-zinc-800 px-6 py-5 relative flex items-center justify-center shrink-0">
          {safeLogo && (
            <img
              src={safeLogo}
              alt="West Texas Combatives"
              className="w-11 h-11 rounded-lg object-contain mr-3 border border-zinc-800 bg-zinc-900 p-0.5"
            />
          )}
          <div className="text-center">
            <div className="text-xl sm:text-2xl font-black uppercase tracking-wide text-white leading-none">
              WEST TEXAS
            </div>
            <div className="text-xl sm:text-2xl font-black uppercase tracking-wide text-red-600 leading-tight">
              COMBATIVES
            </div>
            <div className="text-[10px] font-mono tracking-[0.26em] text-zinc-400 uppercase mt-1">
              TRAIN — FIGHT — SURVIVE
            </div>
          </div>

          {!isMandatoryLock && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 transition-colors"
              aria-label="Close waiver"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Scrollable Waiver Form Body */}
        <form onSubmit={validateAndSubmit} className="flex-1 overflow-y-auto px-6 py-6 space-y-6">
          {isGuardianSigningForAthlete && (
            <div className="flex items-start gap-2.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-3.5 text-xs text-emerald-100">
              <PenTool className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-black uppercase tracking-wider text-emerald-300">
                  Guardian Execution:{' '}
                </span>
                Signing on behalf of student athlete{' '}
                <strong className="text-white">{currentUser.name}</strong> (Legal Guardian:{' '}
                <strong className="text-white">{guardianUser?.name}</strong>).
              </div>
            </div>
          )}

          {isMandatoryLock && (
            <div className="flex items-start gap-2.5 bg-red-600/15 border border-red-600/40 rounded-xl p-3.5 text-xs text-red-200">
              <Lock className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-black uppercase tracking-wider text-red-300">
                  Required Before Portal Access:{' '}
                </span>
                Please review and complete this waiver to unlock the rest of your West Texas Combatives member portal.
              </div>
            </div>
          )}

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b-2 border-red-600">
              <h2 className="text-xl font-black text-white tracking-tight">{waiver.title}</h2>
              <span className="text-[11px] font-mono text-zinc-400">v{waiver.version}</span>
            </div>
            {waiver.intro && (
              <p className="text-xs text-zinc-400 mt-2.5 leading-relaxed">{waiver.intro}</p>
            )}
          </div>

          {/* Who is this waiver for? */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-white">
              Who is this waiver for? <span className="text-red-500">*</span>
            </label>
            <div className="space-y-2">
              {(['Myself', 'My Child/Children'] as const).map((option) => (
                <label
                  key={option}
                  className="flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer select-none"
                >
                  <input
                    type="radio"
                    name="signerFor"
                    checked={signerFor === option}
                    onChange={() => setSignerFor(option)}
                    className="w-4 h-4 accent-red-600"
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Structured Custom Blocks */}
          {hasBlocks ? (
            <div className="space-y-6">
              {blocks.map((block) => (
                <div key={block.id} className="space-y-3">
                  {/* Section Title */}
                  {block.type === 'form' ? (
                    <div className="border-b border-red-600 pb-1.5 flex items-center justify-between">
                      <h3 className="text-base font-black text-white">{block.title}</h3>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-bold text-white">
                        {block.title}{' '}
                        {(block.requireCheckbox || block.requireInitials || block.type === 'checklist') && (
                          <span className="text-red-500">*</span>
                        )}
                      </h3>

                      {block.requireInitials && (
                        <div className="flex items-center gap-2">
                          <label className="text-[11px] font-mono uppercase text-zinc-400">
                            Initials *
                          </label>
                          <input
                            type="text"
                            maxLength={8}
                            required
                            placeholder="e.g. JD"
                            value={initialsByBlock[block.id] || ''}
                            onChange={(e) =>
                              setInitialsByBlock((prev) => ({
                                ...prev,
                                [block.id]: e.target.value.toUpperCase(),
                              }))
                            }
                            className="w-20 bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-white text-center focus:outline-none focus:border-red-600"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Checklist Block */}
                  {block.type === 'checklist' && block.items && (
                    <div className="space-y-2">
                      {block.items.map((item) => (
                        <label
                          key={item.id}
                          className="flex items-start gap-2.5 text-xs text-zinc-200 cursor-pointer select-none"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(checkedIds[item.id])}
                            onChange={() => toggleCheck(item.id)}
                            className="mt-0.5 w-4 h-4 rounded border-zinc-700 bg-zinc-900 accent-red-600"
                          />
                          <span className="leading-relaxed">{item.text}</span>
                        </label>
                      ))}
                    </div>
                  )}

                  {/* Bullet Block */}
                  {block.type === 'bullets' && block.items && (
                    <ul className="bg-zinc-900/70 border border-zinc-800 rounded-xl p-4 space-y-1.5 list-disc pl-8 text-xs text-zinc-300 leading-relaxed">
                      {block.items.map((item) => (
                        <li key={item.id}>{item.text}</li>
                      ))}
                    </ul>
                  )}

                  {/* Legal Text Block */}
                  {block.type === 'text' && block.body && (
                    <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4 text-xs text-zinc-200 leading-relaxed whitespace-pre-line max-h-64 overflow-y-auto">
                      {block.body}
                    </div>
                  )}

                  {/* Optional Section Agreement Checkbox (e.g. Section 2 "I agree to the terms of this waiver.") */}
                  {block.requireCheckbox && (
                    <label className="flex items-start gap-2.5 text-xs text-zinc-100 font-semibold cursor-pointer select-none pt-1">
                      <input
                        type="checkbox"
                        checked={Boolean(checkedIds[`block-${block.id}`])}
                        onChange={() => toggleCheck(`block-${block.id}`)}
                        className="mt-0.5 w-4 h-4 rounded border-zinc-700 bg-zinc-900 accent-red-600"
                      />
                      <span>
                        {block.checkboxLabel || 'I agree to the terms of this waiver.'}{' '}
                        <span className="text-red-500">*</span>
                      </span>
                    </label>
                  )}

                  {/* Fillable Form Block */}
                  {block.type === 'form' && block.fields && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {block.fields.map((field) => (
                        <div
                          key={field.id}
                          className={field.halfWidth ? '' : 'sm:col-span-2'}
                        >
                          <label className="block text-xs font-semibold text-zinc-300 mb-1">
                            {field.label}
                            {field.required && <span className="text-red-500"> *</span>}
                          </label>

                          {field.fieldType === 'textarea' ? (
                            <textarea
                              rows={3}
                              required={field.required}
                              placeholder={field.placeholder || ''}
                              value={formValues[field.id] || ''}
                              onChange={(e) => setFieldValue(field.id, e.target.value)}
                              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                            />
                          ) : field.fieldType === 'radio' && field.options?.length ? (
                            <div className="flex flex-wrap gap-3 pt-1">
                              {field.options.map((opt) => (
                                <label
                                  key={opt}
                                  className="flex items-center gap-1.5 text-xs text-zinc-200 cursor-pointer"
                                >
                                  <input
                                    type="radio"
                                    name={`field-${field.id}`}
                                    checked={formValues[field.id] === opt}
                                    onChange={() => setFieldValue(field.id, opt)}
                                    className="accent-red-600"
                                  />
                                  <span>{opt}</span>
                                </label>
                              ))}
                            </div>
                          ) : (
                            <input
                              type={field.fieldType || 'text'}
                              required={field.required}
                              placeholder={field.placeholder || ''}
                              value={formValues[field.id] || ''}
                              onChange={(e) => setFieldValue(field.id, e.target.value)}
                              className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-600"
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl p-4 text-xs text-zinc-200 leading-relaxed whitespace-pre-line max-h-64 overflow-y-auto">
                {waiver.content}
              </div>
              <label className="flex items-start gap-2.5 text-xs text-zinc-100 font-semibold cursor-pointer">
                <input
                  type="checkbox"
                  checked={legacyAgreed}
                  onChange={(e) => setLegacyAgreed(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded border-zinc-700 bg-zinc-900 accent-red-600"
                />
                <span>
                  I agree to the terms of this waiver. <span className="text-red-500">*</span>
                </span>
              </label>
            </div>
          )}

          {/* Signature Pad & Printed Name & Timestamp */}
          <div className="space-y-4 pt-2 border-t border-zinc-800">
            <div>
              <label className="block text-xs font-bold text-white mb-2">
                Participant / Parent / Guardian Signature <span className="text-red-500">*</span>
              </label>
              <SignaturePad value={signatureDataUrl} onChange={setSignatureDataUrl} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Printed Full Legal Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="Type your full legal name"
                  value={printedSignature}
                  onChange={(e) => setPrintedSignature(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-600 font-serif italic"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Date (Timestamp recorded automatically) <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  readOnly
                  value={`${todayStr} (Time captured on submit)`}
                  className="w-full bg-zinc-900/70 border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-400 font-mono"
                />
              </div>
            </div>

            {needsGuardianLine && (
              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Parent / Guardian Countersignature{' '}
                  {signerFor === 'My Child/Children' ? (
                    <span className="text-red-500">*</span>
                  ) : (
                    '(If participant is a minor)'
                  )}
                </label>
                <input
                  type="text"
                  required={signerFor === 'My Child/Children'}
                  placeholder="Parent or legal guardian full name"
                  value={guardianSignature}
                  onChange={(e) => setGuardianSignature(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-2 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-red-600 font-serif italic"
                />
              </div>
            )}
          </div>

          {validationError && (
            <div className="flex items-start gap-2 rounded-xl bg-red-600/15 border border-red-600/40 px-4 py-3 text-xs text-red-200">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{validationError}</span>
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            {!isMandatoryLock && onClose && (
              <button
                type="button"
                onClick={onClose}
                className="sm:w-36 py-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-bold uppercase tracking-wider transition-colors"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-60 text-white text-xs font-black uppercase tracking-wider transition-colors flex items-center justify-center gap-2 shadow-lg shadow-red-600/30"
            >
              {submitting ? (
                <span>Recording Signature...</span>
              ) : (
                <>
                  <PenTool className="w-4 h-4" />
                  <span>Submit &amp; Sign Waiver</span>
                  <Check className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
