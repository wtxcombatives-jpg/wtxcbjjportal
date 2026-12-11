import React from 'react';
import { WaiverDocument, WaiverSignatureRecord } from '../types';
import { sanitizeSafeImageUrl } from '../services/firestoreSheets';
import { downloadSignedWaiverPdf } from '../utils/waiverPdf';
import { Download, Printer, X, CheckSquare, Square, ShieldCheck } from 'lucide-react';

interface SignedWaiverPdfModalProps {
  waiver: WaiverDocument | undefined;
  signature: WaiverSignatureRecord;
  fallbackLogoUrl?: string;
  onClose: () => void;
}

export const SignedWaiverPdfModal: React.FC<SignedWaiverPdfModalProps> = ({
  waiver,
  signature,
  fallbackLogoUrl,
  onClose,
}) => {
  const safeLogo = sanitizeSafeImageUrl(waiver?.logoUrl || fallbackLogoUrl || '');
  const safeSigImg = sanitizeSafeImageUrl(signature.signatureImageDataUrl || '');
  const checkedSet = new Set(signature.checkedItemIds || []);
  const formValues = signature.formValues || {};
  const initialsMap = signature.initialsByBlockId || {};

  const displayTitle = waiver?.title || signature.waiverTitle || 'Waiver of Liability';
  const displayVersion = waiver?.version || signature.waiverVersion || '1.0';
  const displayTimestamp =
    signature.signedDate ||
    (signature.signedAtIso ? new Date(signature.signedAtIso).toLocaleString() : '');

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto print:bg-white print:p-0">
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl print:border-0 print:shadow-none print:max-h-none">
        {/* Top Action Toolbar */}
        <div className="px-5 py-3.5 border-b border-zinc-800 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="text-sm font-black uppercase tracking-wide text-white">
                Signed Waiver Document (PDF Record)
              </div>
              <div className="text-[11px] font-mono text-zinc-400">
                {signature.userName} · Completed {displayTimestamp}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => downloadSignedWaiverPdf(waiver, signature, fallbackLogoUrl)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider transition-colors shadow"
            >
              <Download className="w-4 h-4" />
              <span>Save / Download PDF</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold uppercase tracking-wider border border-zinc-700 transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-white transition-colors"
              aria-label="Close PDF preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Formal Printable Document Sheet */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-zinc-950/90 print:bg-white print:p-0">
          <div className="bg-white text-zinc-900 rounded-xl shadow-xl max-w-3xl mx-auto p-6 sm:p-10 space-y-6 print:shadow-none print:rounded-none">
            {/* Academy Header */}
            <div className="bg-zinc-950 text-white rounded-xl p-5 flex items-center justify-center gap-4 border border-zinc-800">
              {safeLogo && (
                <img
                  src={safeLogo}
                  alt="West Texas Combatives"
                  className="w-12 h-12 rounded-lg object-contain bg-zinc-900 p-1"
                />
              )}
              <div className="text-center">
                <div className="text-lg sm:text-xl font-black tracking-wide uppercase">
                  WEST TEXAS <span className="text-red-500">COMBATIVES</span>
                </div>
                <div className="text-[10px] font-mono tracking-[0.28em] text-zinc-300 uppercase mt-0.5">
                  TRAIN · FIGHT · SURVIVE
                </div>
              </div>
            </div>

            {/* Title & Execution Summary */}
            <div className="border-b-2 border-red-600 pb-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h1 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-zinc-900">
                    {displayTitle}
                  </h1>
                  <div className="text-xs font-mono text-zinc-500 mt-1">
                    Document Version v{displayVersion} · Effective {waiver?.effectiveDate || 'Active'}
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold uppercase">
                  Executed &amp; Verified
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4 bg-zinc-50 border border-zinc-200 rounded-xl p-4 text-xs">
                <div>
                  <div className="text-zinc-500 font-semibold uppercase text-[10px]">
                    Member / Participant
                  </div>
                  <div className="font-bold text-zinc-900 mt-0.5">{signature.userName}</div>
                  {signature.userEmail && (
                    <div className="text-zinc-600 font-mono text-[11px]">{signature.userEmail}</div>
                  )}
                </div>
                <div>
                  <div className="text-zinc-500 font-semibold uppercase text-[10px]">
                    Completion Date &amp; Time
                  </div>
                  <div className="font-bold text-zinc-900 font-mono mt-0.5">
                    {displayTimestamp}
                  </div>
                  {signature.signerFor && (
                    <div className="text-zinc-600 mt-0.5">
                      Waiver Scope: <span className="font-semibold">{signature.signerFor}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {waiver?.intro && (
              <p className="text-xs text-zinc-700 leading-relaxed">{waiver.intro}</p>
            )}

            {/* Blocks Content */}
            {waiver?.blocks && waiver.blocks.length > 0 ? (
              <div className="space-y-5">
                {waiver.blocks.map((block) => (
                  <div key={block.id} className="space-y-2 border-b border-zinc-200 pb-4 last:border-b-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-black uppercase tracking-wide text-zinc-900">
                        {block.title}
                      </h3>
                      {block.requireInitials && (
                        <div className="text-xs font-mono px-2.5 py-0.5 rounded bg-red-50 border border-red-200 text-red-800 font-bold">
                          Initials: {initialsMap[block.id] || '—'}
                        </div>
                      )}
                    </div>

                    {block.type === 'text' && block.body && (
                      <div className="text-xs text-zinc-700 leading-relaxed whitespace-pre-line">
                        {block.body}
                      </div>
                    )}

                    {block.requireCheckbox && (
                      <div className="flex items-center gap-2 text-xs font-bold text-zinc-900 pt-1">
                        {checkedSet.has(`block-${block.id}`) ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 text-zinc-400 shrink-0" />
                        )}
                        <span>{block.checkboxLabel || 'I agree to the terms of this section.'}</span>
                      </div>
                    )}

                    {block.type === 'checklist' && block.items && (
                      <div className="space-y-1.5 pt-1">
                        {block.items.map((item) => {
                          const isChecked = checkedSet.has(item.id);
                          return (
                            <div key={item.id} className="flex items-start gap-2 text-xs text-zinc-800">
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                              ) : (
                                <Square className="w-4 h-4 text-zinc-400 shrink-0 mt-0.5" />
                              )}
                              <span>{item.text}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {block.type === 'bullets' && block.items && (
                      <ul className="list-disc pl-5 space-y-1 text-xs text-zinc-700">
                        {block.items.map((item) => (
                          <li key={item.id}>{item.text}</li>
                        ))}
                      </ul>
                    )}

                    {block.type === 'form' && block.fields && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                        {block.fields.map((field) => (
                          <div
                            key={field.id}
                            className={`bg-zinc-50 border border-zinc-200 rounded-lg px-3 py-2 ${
                              field.halfWidth ? '' : 'sm:col-span-2'
                            }`}
                          >
                            <div className="text-[10px] font-bold uppercase text-zinc-500">
                              {field.label}
                            </div>
                            <div className="text-xs font-semibold text-zinc-900 mt-0.5 whitespace-pre-wrap">
                              {formValues[field.id] || '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-zinc-700 leading-relaxed whitespace-pre-line">
                {waiver?.content || 'Waiver terms acknowledged and signed.'}
              </div>
            )}

            {/* Signature Verification Footer */}
            <div className="border-t-2 border-zinc-200 pt-5 space-y-4">
              <div className="text-xs font-black uppercase tracking-wider text-zinc-900">
                Executed Digital Signature
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                <div className="space-y-2">
                  {safeSigImg && (
                    <div className="border border-zinc-300 rounded-lg bg-white p-2 inline-block">
                      <img
                        src={safeSigImg}
                        alt="Digital signature"
                        className="h-20 w-auto object-contain"
                      />
                    </div>
                  )}
                  <div className="border-b border-zinc-400 pb-1 text-base font-serif italic text-zinc-900">
                    {signature.signatureText}
                  </div>
                  <div className="text-[11px] text-zinc-500">
                    Participant / Parent / Guardian Printed Signature
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  {signature.guardianSignatureText && (
                    <div>
                      <div className="border-b border-zinc-400 pb-1 text-sm font-serif italic text-zinc-900">
                        {signature.guardianSignatureText}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-0.5">
                        Parent / Guardian Countersignature
                      </div>
                    </div>
                  )}
                  <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3 font-mono text-[11px] text-zinc-700 space-y-1">
                    <div>Signed Date &amp; Time: {displayTimestamp}</div>
                    <div>Record ID: {signature.id}</div>
                    <div>Verification: {signature.ipAddress || 'Verified Portal Auth'}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
