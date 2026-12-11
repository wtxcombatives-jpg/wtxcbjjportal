import nodemailer from 'nodemailer';
import {
  extractBearerToken,
  isVerifiedAdmin,
  loadFirebaseConfig,
  readServerEnvFile,
  verifyFirebaseIdToken,
} from './_stripe/utils.js';

const FROM_EMAIL_DEFAULT = 'wtxcombatives@gmail.com';
const FROM_NAME_DEFAULT = 'West Texas Combatives';

export interface BroadcastRecipientInput {
  userId: string;
  name: string;
  membershipType: string;
  guardianIds?: string[];
}

export interface BroadcastOutcomeItem {
  userId: string;
  name: string;
  membershipType: string;
  routedViaGuardian?: string;
  status: 'sent' | 'failed';
  error?: string;
}

export interface ResolvedMemberEmailTarget {
  userId: string;
  name: string;
  membershipType: string;
  deliveryEmail: string;
  routedViaGuardian?: string;
  error?: string;
}

export interface EmailSendPayload {
  from: string;
  replyTo: string;
  to: string;
  subject: string;
  text: string;
  html: string;
  attachments?: Array<{
    filename: string;
    content: Buffer;
    cid: string;
    contentDisposition: 'inline';
    contentType: string;
  }>;
}

export type EmailSenderFn = (mail: EmailSendPayload) => Promise<void>;

export function readMailConfig() {
  const fileEnv = readServerEnvFile();
  const pick = (key: string): string =>
    String(process.env[key] || fileEnv[key] || '').trim();

  const gmailUser = pick('GMAIL_USER') || FROM_EMAIL_DEFAULT;
  const gmailAppPassword = pick('GMAIL_APP_PASSWORD');
  const smtpHost = pick('SMTP_HOST');
  const smtpPort = Number(pick('SMTP_PORT') || (smtpHost ? 587 : 465));
  const smtpUser = pick('SMTP_USER') || (gmailAppPassword ? gmailUser : '');
  const smtpPass = pick('SMTP_PASS') || gmailAppPassword;
  const resendApiKey = pick('RESEND_API_KEY');
  const fromEmail = pick('BROADCAST_FROM_EMAIL') || gmailUser || FROM_EMAIL_DEFAULT;
  const fromName = pick('BROADCAST_FROM_NAME') || FROM_NAME_DEFAULT;

  const hasSmtp = Boolean((smtpHost || gmailAppPassword) && smtpUser && smtpPass);
  const hasResend = Boolean(resendApiKey);

  return {
    gmailUser,
    gmailAppPassword,
    smtpHost: smtpHost || 'smtp.gmail.com',
    smtpPort: Number.isFinite(smtpPort) && smtpPort > 0 ? smtpPort : 465,
    smtpUser,
    smtpPass,
    resendApiKey,
    fromEmail,
    fromName,
    configured: hasSmtp || hasResend,
    provider: hasSmtp ? 'smtp' : hasResend ? 'resend' : 'unconfigured',
  };
}

export function sanitizeHeaderText(val: string, maxLen = 200): string {
  return String(val || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/[<>]/g, '')
    .trim()
    .slice(0, maxLen);
}

export function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSyntheticLocalEmail(email?: string): boolean {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean || !clean.includes('@') || !clean.includes('.')) return true;
  if (clean.endsWith('@guardian-managed.local')) return true;
  if (clean.endsWith('@stripe-import.local')) return true;
  if (clean.endsWith('.local')) return true;
  return false;
}

function applyInlineFormatting(escapedLine: string): string {
  return escapedLine
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
}

export function markdownBodyToHtml(rawBody: string): string {
  const lines = String(rawBody || '').replace(/\r\n/g, '\n').split('\n');
  const htmlBlocks: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      htmlBlocks.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      closeList();
      htmlBlocks.push('<div style="height:10px;"></div>');
      continue;
    }
    if (/^[-*•]\s+/.test(trimmed)) {
      if (!inList) {
        htmlBlocks.push(
          '<ul style="margin:8px 0 12px 20px;padding:0;color:#18181b;line-height:1.6;">'
        );
        inList = true;
      }
      const itemText = applyInlineFormatting(escapeHtml(trimmed.replace(/^[-*•]\s+/, '')));
      htmlBlocks.push(`<li style="margin:4px 0;">${itemText}</li>`);
      continue;
    }
    closeList();
    htmlBlocks.push(
      `<p style="margin:0 0 10px 0;color:#18181b;line-height:1.6;font-size:15px;">${applyInlineFormatting(
        escapeHtml(trimmed)
      )}</p>`
    );
  }

  closeList();
  return htmlBlocks.join('\n');
}

export function parseInlineImageForEmail(rawImageUrl?: string): {
  imgSrcHtml: string;
  attachment?: NonNullable<EmailSendPayload['attachments']>[number];
} {
  const clean = String(rawImageUrl || '').trim();
  if (!clean) return { imgSrcHtml: '' };

  const dataMatch = clean.match(
    /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i
  );
  if (dataMatch) {
    const mime =
      dataMatch[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : dataMatch[1].toLowerCase();
    const buf = Buffer.from(dataMatch[2], 'base64');
    if (buf.length > 0 && buf.length <= 260 * 1024) {
      const ext =
        mime === 'image/png'
          ? 'png'
          : mime === 'image/webp'
          ? 'webp'
          : mime === 'image/gif'
          ? 'gif'
          : 'jpg';
      return {
        imgSrcHtml: 'cid:wtx-broadcast-image',
        attachment: {
          filename: `academy-notice.${ext}`,
          content: buf,
          cid: 'wtx-broadcast-image',
          contentDisposition: 'inline',
          contentType: mime,
        },
      };
    }
  }

  if (/^https:\/\/[^\s"'<>]+$/i.test(clean) && clean.length <= 2000) {
    return { imgSrcHtml: clean };
  }

  return { imgSrcHtml: '' };
}

export function buildBroadcastEmailHtml(params: {
  subject: string;
  body: string;
  recipientName: string;
  imgSrc?: string;
}): string {
  const formattedBody = markdownBodyToHtml(params.body);
  const safeRecipient = escapeHtml(params.recipientName || 'Member');
  const safeSubject = escapeHtml(params.subject);
  const imageSection = params.imgSrc
    ? `<div style="margin:18px 0 6px 0;"><img src="${escapeHtml(
        params.imgSrc
      )}" alt="West Texas Combatives Announcement" style="max-width:100%;height:auto;border-radius:10px;border:1px solid #e4e4e7;display:block;" /></div>`
    : '';

  return [
    '<!doctype html>',
    '<html><body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;">',
    '<div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:14px;overflow:hidden;">',
    '<div style="background:#09090b;color:#ffffff;padding:20px 24px;border-bottom:3px solid #dc2626;">',
    '<div style="font-size:11px;font-weight:800;letter-spacing:1.4px;text-transform:uppercase;color:#ef4444;">West Texas Combatives</div>',
    `<div style="font-size:18px;font-weight:800;margin-top:4px;">${safeSubject}</div>`,
    '</div>',
    '<div style="padding:24px;">',
    `<p style="margin:0 0 14px 0;color:#27272a;font-size:15px;">Hi <strong>${safeRecipient}</strong>,</p>`,
    formattedBody,
    imageSection,
    '</div>',
    '<div style="background:#fafafa;border-top:1px solid #e4e4e7;padding:14px 24px;font-size:12px;color:#71717a;">',
    'Sent by West Texas Combatives · Reply directly to wtxcombatives@gmail.com with any questions.',
    '</div>',
    '</div>',
    '</body></html>',
  ].join('');
}

async function fetchUserFirestoreRecord(
  userId: string,
  idToken: string
): Promise<{
  exists: boolean;
  displayName: string;
  email: string;
  guardianIds: string[];
}> {
  const cleanId = String(userId || '').trim();
  if (!cleanId || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanId)) {
    return { exists: false, displayName: '', email: '', guardianIds: [] };
  }
  const { projectId, firestoreDatabaseId } = loadFirebaseConfig();
  if (!projectId || !idToken) {
    return { exists: false, displayName: '', email: '', guardianIds: [] };
  }

  const safeDb = encodeURIComponent(firestoreDatabaseId);
  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${safeDb}/documents/users/${encodeURIComponent(cleanId)}`;

  try {
    const [userRes, privRes] = await Promise.all([
      fetch(base, { method: 'GET', headers: { Authorization: `Bearer ${idToken}` } }),
      fetch(`${base}/private/info`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${idToken}` },
      }).catch(() => null),
    ]);

    if (!userRes.ok) {
      return { exists: false, displayName: '', email: '', guardianIds: [] };
    }

    const userJson: any = await userRes.json().catch(() => null);
    const privJson: any = privRes && privRes.ok ? await privRes.json().catch(() => null) : null;
    const fields = userJson?.fields || {};

    const displayName = String(
      fields?.displayName?.stringValue || fields?.name?.stringValue || ''
    ).trim();
    const privEmail = String(privJson?.fields?.email?.stringValue || '').trim().toLowerCase();
    const docEmail = String(fields?.email?.stringValue || '').trim().toLowerCase();
    const guardianValues: any[] = Array.isArray(fields?.guardianIds?.arrayValue?.values)
      ? fields.guardianIds.arrayValue.values
      : [];
    const guardianIds = guardianValues
      .map((v) => String(v?.stringValue || '').trim())
      .filter(Boolean);

    return {
      exists: true,
      displayName,
      email: privEmail || docEmail,
      guardianIds,
    };
  } catch {
    return { exists: false, displayName: '', email: '', guardianIds: [] };
  }
}

export async function resolveRecipientsServerSide(
  recipients: BroadcastRecipientInput[],
  lookupUser: (
    userId: string
  ) => Promise<{
    exists: boolean;
    displayName: string;
    email: string;
    guardianIds: string[];
  }>
): Promise<ResolvedMemberEmailTarget[]> {
  const userCache = new Map<
    string,
    { exists: boolean; displayName: string; email: string; guardianIds: string[] }
  >();

  const cachedLookup = async (id: string) => {
    if (userCache.has(id)) return userCache.get(id)!;
    const res = await lookupUser(id);
    userCache.set(id, res);
    return res;
  };

  const results: ResolvedMemberEmailTarget[] = [];

  for (const r of recipients) {
    const uid = String(r.userId || '').trim();
    const record = await cachedLookup(uid);
    const resolvedName = record.displayName || String(r.name || 'WTX Member').trim();
    const mergedGuardianIds = Array.from(
      new Set([...(record.guardianIds || []), ...(Array.isArray(r.guardianIds) ? r.guardianIds : [])])
    ).filter((gid) => gid && gid !== uid);

    if (!isSyntheticLocalEmail(record.email)) {
      results.push({
        userId: uid,
        name: resolvedName,
        membershipType: String(r.membershipType || '').trim(),
        deliveryEmail: record.email,
      });
      continue;
    }

    let routedEmail = '';
    let guardianLabel = '';
    for (const gid of mergedGuardianIds) {
      const gRec = await cachedLookup(gid);
      if (gRec.exists && !isSyntheticLocalEmail(gRec.email)) {
        routedEmail = gRec.email;
        guardianLabel = gRec.displayName || 'Linked Guardian';
        break;
      }
    }

    if (routedEmail) {
      results.push({
        userId: uid,
        name: resolvedName,
        membershipType: String(r.membershipType || '').trim(),
        deliveryEmail: routedEmail,
        routedViaGuardian: guardianLabel,
      });
    } else {
      results.push({
        userId: uid,
        name: resolvedName,
        membershipType: String(r.membershipType || '').trim(),
        deliveryEmail: '',
        error: 'No valid email address or linked guardian email on file.',
      });
    }
  }

  return results;
}

export function createDefaultEmailSender(): {
  configured: boolean;
  provider: string;
  fromAddress: string;
  sender?: EmailSenderFn;
} {
  const cfg = readMailConfig();
  if (!cfg.configured) {
    return {
      configured: false,
      provider: 'unconfigured',
      fromAddress: `${cfg.fromName} <${cfg.fromEmail}>`,
    };
  }

  if (cfg.provider === 'smtp') {
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpPort === 465,
      auth: {
        user: cfg.smtpUser,
        pass: cfg.smtpPass,
      },
    });
    return {
      configured: true,
      provider: 'smtp',
      fromAddress: `${cfg.fromName} <${cfg.fromEmail}>`,
      sender: async (mail) => {
        await transporter.sendMail({
          from: mail.from,
          replyTo: mail.replyTo,
          to: mail.to,
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          ...(mail.attachments && mail.attachments.length > 0
            ? { attachments: mail.attachments }
            : {}),
        });
      },
    };
  }

  return {
    configured: true,
    provider: 'resend',
    fromAddress: `${cfg.fromName} <${cfg.fromEmail}>`,
    sender: async (mail) => {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.resendApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: mail.from,
          reply_to: mail.replyTo,
          to: [mail.to],
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        }),
      });
      if (!res.ok) {
        const json: any = await res.json().catch(() => ({}));
        throw new Error(json?.message || json?.error || `Email API error (${res.status})`);
      }
    },
  };
}

export async function sendIndividualBroadcasts(params: {
  subject: string;
  body: string;
  imageUrl?: string;
  targets: ResolvedMemberEmailTarget[];
  fromAddress: string;
  replyTo?: string;
  sender?: EmailSenderFn;
}): Promise<{
  sentCount: number;
  failedCount: number;
  outcomes: BroadcastOutcomeItem[];
}> {
  const cleanSubject = sanitizeHeaderText(params.subject, 200);
  const { imgSrcHtml, attachment } = parseInlineImageForEmail(params.imageUrl);
  const replyTo = sanitizeHeaderText(params.replyTo || FROM_EMAIL_DEFAULT, 160);

  const outcomes: BroadcastOutcomeItem[] = [];
  let sentCount = 0;
  let failedCount = 0;

  for (const target of params.targets) {
    if (!target.deliveryEmail || target.error) {
      failedCount++;
      outcomes.push({
        userId: target.userId,
        name: target.name,
        membershipType: target.membershipType,
        ...(target.routedViaGuardian ? { routedViaGuardian: target.routedViaGuardian } : {}),
        status: 'failed',
        error: target.error || 'No valid email address on file.',
      });
      continue;
    }

    if (!params.sender) {
      failedCount++;
      outcomes.push({
        userId: target.userId,
        name: target.name,
        membershipType: target.membershipType,
        ...(target.routedViaGuardian ? { routedViaGuardian: target.routedViaGuardian } : {}),
        status: 'failed',
        error:
          'Email transport is not configured on the server (set GMAIL_APP_PASSWORD or RESEND_API_KEY).',
      });
      continue;
    }

    const html = buildBroadcastEmailHtml({
      subject: cleanSubject,
      body: params.body,
      recipientName: target.name,
      imgSrc: imgSrcHtml,
    });
    const plainText = `Hi ${target.name},\n\n${params.body}\n\n— West Texas Combatives`;

    try {
      await params.sender({
        from: params.fromAddress,
        replyTo,
        to: target.deliveryEmail,
        subject: cleanSubject,
        text: plainText,
        html,
        ...(attachment ? { attachments: [attachment] } : {}),
      });
      sentCount++;
      outcomes.push({
        userId: target.userId,
        name: target.name,
        membershipType: target.membershipType,
        ...(target.routedViaGuardian ? { routedViaGuardian: target.routedViaGuardian } : {}),
        status: 'sent',
      });
    } catch (err: any) {
      failedCount++;
      outcomes.push({
        userId: target.userId,
        name: target.name,
        membershipType: target.membershipType,
        ...(target.routedViaGuardian ? { routedViaGuardian: target.routedViaGuardian } : {}),
        status: 'failed',
        error: String(err?.message || 'Delivery failed').slice(0, 220),
      });
    }
  }

  return { sentCount, failedCount, outcomes };
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const idToken = extractBearerToken(req);
  if (!idToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const verifiedUser = await verifyFirebaseIdToken(idToken);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return res.status(401).json({ error: 'Invalid or unverified Firebase session' });
  }

  const isAdmin = await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken);
  if (!isAdmin) {
    return res.status(403).json({ error: 'Admin access required to send member broadcasts.' });
  }

  const action = String(req.query?.action || '').trim();
  if (action !== 'send-broadcast' && action !== 'retry-broadcast') {
    return res.status(400).json({ error: `Unknown messages action "${action || 'none'}"` });
  }

  try {
    const bodyObj = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    const subject = sanitizeHeaderText(String(bodyObj.subject || ''), 200);
    const bodyText = String(bodyObj.body || '').trim().slice(0, 12000);
    const imageUrl = typeof bodyObj.imageUrl === 'string' ? bodyObj.imageUrl.trim() : '';

    if (!subject || !bodyText) {
      return res.status(400).json({ error: 'Both email subject and message body are required.' });
    }

    const rawList: any[] =
      action === 'retry-broadcast'
        ? Array.isArray(bodyObj.failedRecipients)
          ? bodyObj.failedRecipients
          : []
        : Array.isArray(bodyObj.recipients)
        ? bodyObj.recipients
        : [];

    if (rawList.length === 0) {
      return res.status(400).json({ error: 'At least one target recipient is required.' });
    }

    const normalizedInputs: BroadcastRecipientInput[] = rawList
      .slice(0, 500)
      .map((r) => ({
        userId: String(r?.userId || '').trim(),
        name: String(r?.name || 'WTX Member').trim().slice(0, 120),
        membershipType: String(r?.membershipType || '').trim().slice(0, 80),
        guardianIds: Array.isArray(r?.guardianIds)
          ? r.guardianIds.map((g: any) => String(g || '').trim()).filter(Boolean)
          : undefined,
      }))
      .filter((r) => Boolean(r.userId));

    const targets = await resolveRecipientsServerSide(normalizedInputs, (uid) =>
      fetchUserFirestoreRecord(uid, idToken)
    );

    const mailer = createDefaultEmailSender();
    const delivery = await sendIndividualBroadcasts({
      subject,
      body: bodyText,
      imageUrl,
      targets,
      fromAddress: mailer.fromAddress,
      replyTo: FROM_EMAIL_DEFAULT,
      sender: mailer.sender,
    });

    return res.status(200).json({
      ok: delivery.sentCount > 0,
      configured: mailer.configured,
      provider: mailer.provider,
      sentCount: delivery.sentCount,
      failedCount: delivery.failedCount,
      outcomes: delivery.outcomes,
      ...(!mailer.configured
        ? {
            error:
              'Email sending is not configured yet (set GMAIL_APP_PASSWORD or RESEND_API_KEY in server environment). Outcomes recorded as failed so you can Retry Failed Only once configured.',
          }
        : {}),
    });
  } catch (err: any) {
    return res.status(500).json({
      error: err?.message || 'Failed to process member broadcast',
    });
  }
}
