import { jsPDF } from 'jspdf';
import { WaiverDocument, WaiverSignatureRecord } from '../types';
import { sanitizeSafeImageUrl } from '../services/firestoreSheets';

function formatReadableTimestamp(sig: WaiverSignatureRecord): string {
  if (sig.signedDate && sig.signedDate.trim()) {
    return sig.signedDate.trim();
  }
  if (sig.signedAtIso) {
    const dt = new Date(sig.signedAtIso);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
        second: '2-digit',
      });
    }
  }
  return new Date().toLocaleString('en-US');
}

export async function downloadSignedWaiverPdf(
  waiver: WaiverDocument | undefined,
  signature: WaiverSignatureRecord,
  fallbackLogoUrl?: string
): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 44;
  const contentWidth = pageWidth - margin * 2;
  let y = 44;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 44;
    }
  };

  const writeWrapped = (
    text: string,
    fontSize: number,
    options?: {
      bold?: boolean;
      color?: [number, number, number];
      indent?: number;
      lineGap?: number;
    }
  ) => {
    const indent = options?.indent ?? 0;
    const lineGap = options?.lineGap ?? fontSize * 1.35;
    doc.setFont('helvetica', options?.bold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    const [r, g, b] = options?.color ?? [35, 35, 42];
    doc.setTextColor(r, g, b);

    const paragraphs = String(text || '').split('\n');
    for (const para of paragraphs) {
      if (!para.trim()) {
        y += lineGap * 0.45;
        continue;
      }
      const lines = doc.splitTextToSize(para, contentWidth - indent) as string[];
      for (const line of lines) {
        ensureSpace(lineGap + 4);
        doc.text(line, margin + indent, y);
        y += lineGap;
      }
    }
  };

  // Header Banner
  doc.setFillColor(18, 18, 22);
  doc.roundedRect(margin, y, contentWidth, 64, 6, 6, 'F');

  const safeLogo = sanitizeSafeImageUrl(waiver?.logoUrl || fallbackLogoUrl || '');
  if (safeLogo.startsWith('data:image/')) {
    try {
      const fmt = safeLogo.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(safeLogo, fmt, margin + 12, y + 10, 44, 44);
    } catch {
      // Ignore invalid logo format in PDF
    }
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(255, 255, 255);
  doc.text('WEST TEXAS COMBATIVES', pageWidth / 2, y + 27, { align: 'center' });

  doc.setFontSize(9);
  doc.setTextColor(220, 38, 38);
  doc.text('TRAIN  •  FIGHT  •  SURVIVE', pageWidth / 2, y + 44, { align: 'center' });

  y += 84;

  // Title & Metadata
  const titleText = waiver?.title || signature.waiverTitle || 'Waiver of Liability';
  const versionText = waiver?.version || signature.waiverVersion || '1.0';
  const completedStamp = formatReadableTimestamp(signature);

  writeWrapped(titleText.toUpperCase(), 15, { bold: true, color: [17, 24, 39], lineGap: 20 });

  doc.setDrawColor(220, 38, 38);
  doc.setLineWidth(1.5);
  doc.line(margin, y - 4, pageWidth - margin, y - 4);
  y += 10;

  // Signer Summary Card
  doc.setFillColor(246, 247, 250);
  doc.setDrawColor(220, 224, 232);
  doc.roundedRect(margin, y, contentWidth, 72, 4, 4, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(75, 85, 99);
  doc.text(`SIGNER: ${signature.userName}`, margin + 12, y + 18);
  doc.text(`EMAIL: ${signature.userEmail || 'Verified Account'}`, margin + 12, y + 34);
  doc.text(`VERSION: v${versionText}`, margin + 12, y + 50);
  doc.text(`COMPLETED: ${completedStamp}`, pageWidth - margin - 12, y + 18, { align: 'right' });
  if (signature.signerFor) {
    doc.text(`APPLIES TO: ${signature.signerFor}`, pageWidth - margin - 12, y + 34, { align: 'right' });
  }
  doc.text(`RECORD ID: ${signature.id}`, pageWidth - margin - 12, y + 50, { align: 'right' });
  y += 90;

  if (waiver?.intro) {
    writeWrapped(waiver.intro, 9.5, { color: [75, 85, 99], lineGap: 13 });
    y += 6;
  }

  const checkedSet = new Set(signature.checkedItemIds || []);
  const formValues = signature.formValues || {};
  const initialsMap = signature.initialsByBlockId || {};

  if (waiver?.blocks && waiver.blocks.length > 0) {
    for (const block of waiver.blocks) {
      ensureSpace(36);
      writeWrapped(block.title, 11, { bold: true, color: [17, 24, 39], lineGap: 15 });

      if (block.requireInitials) {
        const initVal = initialsMap[block.id] || '—';
        writeWrapped(`Participant Initials: [ ${initVal} ]`, 9.5, {
          bold: true,
          color: [185, 28, 28],
          lineGap: 14,
        });
      }

      if (block.type === 'text' && block.body) {
        writeWrapped(block.body, 9, { color: [55, 65, 81], lineGap: 12.5 });
      }

      if (block.requireCheckbox) {
        const boxChecked = checkedSet.has(`block-${block.id}`);
        writeWrapped(
          `[${boxChecked ? 'X' : ' '}] ${block.checkboxLabel || 'I agree to the terms of this section.'}`,
          9.5,
          { bold: true, color: [17, 24, 39], lineGap: 14 }
        );
      }

      if (block.type === 'checklist' && block.items) {
        for (const item of block.items) {
          const isChecked = checkedSet.has(item.id);
          writeWrapped(`[${isChecked ? 'X' : ' '}]  ${item.text}`, 9.5, {
            color: [31, 41, 55],
            indent: 8,
            lineGap: 13.5,
          });
        }
      }

      if (block.type === 'bullets' && block.items) {
        for (const item of block.items) {
          writeWrapped(`•  ${item.text}`, 9.5, {
            color: [31, 41, 55],
            indent: 10,
            lineGap: 13.5,
          });
        }
      }

      if (block.type === 'form' && block.fields) {
        for (const field of block.fields) {
          const val = formValues[field.id] || '—';
          writeWrapped(`${field.label}: ${val}`, 9.5, {
            color: [31, 41, 55],
            indent: 8,
            lineGap: 13.5,
          });
        }
      }

      y += 8;
    }
  } else {
    writeWrapped(waiver?.content || 'Signed Waiver Agreement', 9.5, {
      color: [55, 65, 81],
      lineGap: 13,
    });
    y += 10;
  }

  // Signature Footer Block
  ensureSpace(145);
  doc.setDrawColor(200, 204, 212);
  doc.line(margin, y, pageWidth - margin, y);
  y += 14;

  writeWrapped('DIGITAL SIGNATURE & VERIFICATION', 11, {
    bold: true,
    color: [17, 24, 39],
    lineGap: 16,
  });

  if (signature.signatureImageDataUrl && signature.signatureImageDataUrl.startsWith('data:image/png')) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(210, 214, 220);
      doc.rect(margin, y, 220, 62, 'FD');
      doc.addImage(signature.signatureImageDataUrl, 'PNG', margin + 4, y + 4, 212, 54);
      y += 70;
    } catch {
      // Fallback to text signature below
    }
  }

  writeWrapped(`Signed Legal Name: ${signature.signatureText}`, 10, {
    bold: true,
    color: [17, 24, 39],
    lineGap: 14,
  });

  if (signature.guardianSignatureText) {
    writeWrapped(`Parent / Guardian Signature: ${signature.guardianSignatureText}`, 10, {
      bold: true,
      color: [17, 24, 39],
      lineGap: 14,
    });
  }

  writeWrapped(`Date & Time Executed: ${completedStamp}`, 9.5, {
    color: [75, 85, 99],
    lineGap: 14,
  });

  const safeFileBase = `${signature.userName}-${titleText}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  doc.save(`${safeFileBase || 'wtx-signed-waiver'}.pdf`);
}
