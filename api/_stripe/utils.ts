import fs from 'fs';
import path from 'path';

const BOOTSTRAPPED_ADMIN_EMAIL = 'wtxcombatives@gmail.com';

interface FirebaseConfig {
  apiKey: string;
  projectId: string;
  firestoreDatabaseId: string;
}

export function loadFirebaseConfig(): FirebaseConfig {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      apiKey: typeof parsed?.apiKey === 'string' ? parsed.apiKey : '',
      projectId: typeof parsed?.projectId === 'string' ? parsed.projectId : '',
      firestoreDatabaseId:
        typeof parsed?.firestoreDatabaseId === 'string' && parsed.firestoreDatabaseId
          ? parsed.firestoreDatabaseId
          : '(default)',
    };
  } catch {
    return { apiKey: '', projectId: '', firestoreDatabaseId: '(default)' };
  }
}

export async function verifyFirebaseIdToken(
  idToken: string
): Promise<{ uid: string; email?: string; emailVerified: boolean } | null> {
  const { apiKey } = loadFirebaseConfig();
  if (!apiKey || !idToken) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data: any = await res.json();
    const user = Array.isArray(data?.users) ? data.users[0] : null;
    if (!user?.localId) return null;
    return {
      uid: String(user.localId),
      email: typeof user.email === 'string' ? user.email : undefined,
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

export async function verifySupabaseAccessToken(
  token: string
): Promise<{ uid: string; email?: string; emailVerified: boolean; provider: 'supabase' } | null> {
  if (!token) return null;
  const fileEnv = readServerEnvFile();
  const supabaseUrl = String(
    process.env.SUPABASE_URL ||
      process.env.VITE_SUPABASE_URL ||
      fileEnv.VITE_SUPABASE_URL ||
      'https://hybgbcuzuaofbuvzqctw.supabase.co'
  )
    .trim()
    .replace(/\/$/, '');
  const supabaseKey = String(
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.SUPABASE_ANON_KEY ||
      process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
      process.env.VITE_SUPABASE_ANON_KEY ||
      fileEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
      fileEnv.VITE_SUPABASE_ANON_KEY ||
      ''
  ).trim();

  if (!supabaseUrl || !supabaseKey) return null;

  try {
    const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        apikey: supabaseKey,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const user: any = await res.json().catch(() => null);
    if (!user?.id) return null;
    const isVerified = Boolean(
      user.email_confirmed_at ||
        user.confirmed_at ||
        user.app_metadata?.provider === 'google'
    );
    return {
      uid: String(user.id),
      email: typeof user.email === 'string' ? user.email.toLowerCase().trim() : undefined,
      emailVerified: isVerified,
      provider: 'supabase',
    };
  } catch {
    return null;
  }
}

export async function verifyAnyAuthSession(
  token: string
): Promise<{ uid: string; email?: string; emailVerified: boolean; provider: 'firebase' | 'supabase' } | null> {
  if (!token) return null;
  const fb = await verifyFirebaseIdToken(token);
  if (fb) return { ...fb, provider: 'firebase' };
  return verifySupabaseAccessToken(token);
}

export async function isVerifiedAdmin(
  uid: string,
  email: string | undefined,
  idToken: string,
  provider: 'firebase' | 'supabase' = 'firebase'
): Promise<boolean> {
  if (email && email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL) {
    return true;
  }

  if (provider === 'supabase') {
    const fileEnv = readServerEnvFile();
    const supabaseUrl = String(
      process.env.SUPABASE_URL ||
        process.env.VITE_SUPABASE_URL ||
        fileEnv.VITE_SUPABASE_URL ||
        'https://hybgbcuzuaofbuvzqctw.supabase.co'
    )
      .trim()
      .replace(/\/$/, '');
    const supabaseKey = String(
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.SUPABASE_ANON_KEY ||
        process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        process.env.VITE_SUPABASE_ANON_KEY ||
        fileEnv.VITE_SUPABASE_PUBLISHABLE_KEY ||
        fileEnv.VITE_SUPABASE_ANON_KEY ||
        ''
    ).trim();
    if (!supabaseUrl || !supabaseKey || !uid) return false;
    try {
      const res = await fetch(
        `${supabaseUrl}/rest/v1/athletes?auth_user_id=eq.${encodeURIComponent(uid)}&select=role,status&limit=1`,
        {
          method: 'GET',
          headers: {
            apikey: supabaseKey,
            Authorization: `Bearer ${idToken}`,
          },
        }
      );
      if (!res.ok) return false;
      const rows: any = await res.json().catch(() => null);
      return Array.isArray(rows) && rows[0]?.role === 'admin' && rows[0]?.status === 'active';
    } catch {
      return false;
    }
  }

  const { projectId, firestoreDatabaseId } = loadFirebaseConfig();
  if (!projectId || !uid) return false;

  try {
    const safeDb = encodeURIComponent(firestoreDatabaseId);
    const safeUid = encodeURIComponent(uid);
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${safeDb}/documents/admins/${safeUid}`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchAuthorizedTargetUser(params: {
  targetUid: string;
  requesterUid: string;
  idToken: string;
  isAdmin: boolean;
}): Promise<{
  authorized: boolean;
  uid: string;
  stripeCustomerId: string;
  email: string;
  displayName: string;
  guardianIds: string[];
}> {
  const cleanTarget = String(params.targetUid || '').trim();
  if (!cleanTarget || !/^[a-zA-Z0-9_-]{1,128}$/.test(cleanTarget)) {
    return {
      authorized: false,
      uid: '',
      stripeCustomerId: '',
      email: '',
      displayName: '',
      guardianIds: [],
    };
  }
  const { projectId, firestoreDatabaseId } = loadFirebaseConfig();
  if (!projectId || !params.idToken) {
    return {
      authorized: false,
      uid: cleanTarget,
      stripeCustomerId: '',
      email: '',
      displayName: '',
      guardianIds: [],
    };
  }

  try {
    const safeDb = encodeURIComponent(firestoreDatabaseId);
    const safeTarget = encodeURIComponent(cleanTarget);
    const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId
    )}/databases/${safeDb}/documents/users/${safeTarget}`;

    const [userRes, privRes] = await Promise.all([
      fetch(base, { method: 'GET', headers: { Authorization: `Bearer ${params.idToken}` } }),
      fetch(`${base}/private/info`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${params.idToken}` },
      }).catch(() => null),
    ]);

    if (!userRes.ok) {
      return {
        authorized: false,
        uid: cleanTarget,
        stripeCustomerId: '',
        email: '',
        displayName: '',
        guardianIds: [],
      };
    }

    const userJson: any = await userRes.json().catch(() => null);
    const privJson: any = privRes && privRes.ok ? await privRes.json().catch(() => null) : null;
    const fields = userJson?.fields || {};

    const guardianValues: any[] = Array.isArray(fields?.guardianIds?.arrayValue?.values)
      ? fields.guardianIds.arrayValue.values
      : [];
    const guardianIds = guardianValues
      .map((v) => String(v?.stringValue || '').trim())
      .filter(Boolean);

    const targetAuthUid = String(fields?.authUid?.stringValue || '').trim();
    let authorized =
      params.isAdmin ||
      cleanTarget === params.requesterUid ||
      targetAuthUid === params.requesterUid ||
      guardianIds.includes(params.requesterUid);

    if (!authorized && guardianIds.length > 0) {
      const guardianChecks = await Promise.all(
        guardianIds.slice(0, 6).map(async (gid) => {
          if (!/^[a-zA-Z0-9_-]{1,128}$/.test(gid)) return false;
          try {
            const gRes = await fetch(
              `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
                projectId
              )}/databases/${safeDb}/documents/users/${encodeURIComponent(gid)}`,
              { method: 'GET', headers: { Authorization: `Bearer ${params.idToken}` } }
            );
            if (!gRes.ok) return false;
            const gJson: any = await gRes.json().catch(() => null);
            return String(gJson?.fields?.authUid?.stringValue || '').trim() === params.requesterUid;
          } catch {
            return false;
          }
        })
      );
      authorized = guardianChecks.some(Boolean);
    }

    const rawCid = String(fields?.stripeCustomerId?.stringValue || '').trim();
    const stripeCustomerId = /^cus_[a-zA-Z0-9]+$/.test(rawCid) ? rawCid : '';
    const displayName = String(fields?.displayName?.stringValue || '').trim();
    const email = String(privJson?.fields?.email?.stringValue || '').trim().toLowerCase();

    return {
      authorized,
      uid: cleanTarget,
      stripeCustomerId,
      email,
      displayName,
      guardianIds,
    };
  } catch {
    return {
      authorized: false,
      uid: cleanTarget,
      stripeCustomerId: '',
      email: '',
      displayName: '',
      guardianIds: [],
    };
  }
}

export function extractBearerToken(req: any): string {
  const authHeader = String(req.headers?.authorization || '');
  return authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
}

export type StripeKeyMode = 'live' | 'test' | 'unknown' | 'unconfigured';

export function getStripeKeyMode(secretKey?: string): StripeKeyMode {
  const key = String(secretKey || '').trim();
  if (!key) return 'unconfigured';
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) return 'live';
  if (key.startsWith('sk_test_') || key.startsWith('rk_test_')) return 'test';
  return 'unknown';
}

export function readServerEnvFile(): Record<string, string> {
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return {};
    const content = fs.readFileSync(envPath, 'utf-8');
    const result: Record<string, string> = {};
    for (const line of content.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx > 0) {
        const key = trimmed.slice(0, idx).trim();
        let val = trimmed.slice(idx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        result[key] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function maskSecretKey(key?: string): string {
  const clean = String(key || '').trim();
  if (!clean) return '';
  if (clean.length <= 12) return '••••••••';
  const prefix = clean.slice(0, 7);
  const suffix = clean.slice(-4);
  return `${prefix}...${suffix}`;
}

export async function getStripeSecretKey(): Promise<string> {
  const fromEnv = String(process.env.STRIPE_SECRET_KEY || '').trim();
  if (fromEnv) return fromEnv;
  const fromFile = readServerEnvFile()['STRIPE_SECRET_KEY'];
  if (fromFile && typeof fromFile === 'string' && fromFile.trim()) {
    process.env.STRIPE_SECRET_KEY = fromFile.trim();
    return fromFile.trim();
  }
  return '';
}

export async function stripeApiRequest<T = any>(
  endpointPath: string,
  method: 'GET' | 'POST' | 'DELETE',
  formParams?: Record<string, string | number | boolean | undefined | null>,
  overrideSecretKey?: string
): Promise<T> {
  const secretKey = overrideSecretKey || (await getStripeSecretKey());
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY is not configured');
  }

  const normalizedPath = endpointPath.startsWith('/') ? endpointPath : `/${endpointPath}`;
  const url = `https://api.stripe.com/v1${normalizedPath}`;

  let body: string | undefined;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
  };

  if (method !== 'GET' && formParams) {
    const params = new URLSearchParams();
    for (const [key, val] of Object.entries(formParams)) {
      if (val !== undefined && val !== null) {
        params.append(key, String(val));
      }
    }
    body = params.toString();
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
  }

  const res = await fetch(url, {
    method,
    headers,
    body,
  });

  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message || `Stripe API request failed (${res.status})`;
    const err: any = new Error(msg);
    err.statusCode = res.status;
    throw err;
  }
  return json as T;
}

export function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '::1' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^0\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function stripeUploadProductImage(dataUrl: string): Promise<string> {
  const secretKey = await getStripeSecretKey();
  if (!secretKey) {
    throw new Error('STRIPE_SECRET_KEY is not configured');
  }

  const match = dataUrl
    .trim()
    .match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('Invalid image format. Please upload a PNG, JPG, or WEBP image.');
  }

  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Body = match[2];
  const binary = Buffer.from(base64Body, 'base64');
  if (binary.length === 0 || binary.length > 2 * 1024 * 1024) {
    throw new Error('Uploaded image must be under 2 MB.');
  }

  const ext =
    mimeType === 'image/png'
      ? 'png'
      : mimeType === 'image/webp'
      ? 'webp'
      : mimeType === 'image/gif'
      ? 'gif'
      : 'jpg';

  const formData = new FormData();
  formData.append('purpose', 'product_image');
  const blob = new Blob([binary], { type: mimeType });
  formData.append('file', blob, `wtx-product-${Date.now()}.${ext}`);

  const uploadRes = await fetch('https://files.stripe.com/v1/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${secretKey}`,
    },
    body: formData,
  });

  const uploadJson: any = await uploadRes.json().catch(() => ({}));
  if (!uploadRes.ok || !uploadJson?.id) {
    throw new Error(uploadJson?.error?.message || 'Failed to upload image to Stripe Files');
  }

  const fileLink = await stripeApiRequest<{ id: string; url?: string }>(
    '/file_links',
    'POST',
    { file: uploadJson.id }
  );

  if (!fileLink?.url) {
    throw new Error('Stripe did not return a public image link');
  }
  return fileLink.url;
}

export function getSafeAppOrigin(req: any): string {
  const envUrl = String(process.env.APP_URL || '').trim();
  const host = String(req.headers?.host || '').trim();
  const proto = String(req.headers?.['x-forwarded-proto'] || 'https').split(',')[0].trim();

  if (host && /^[a-zA-Z0-9.:-]+$/.test(host)) {
    const scheme = proto === 'http' ? 'http' : 'https';
    return `${scheme}://${host}`;
  }
  if (/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?$/.test(envUrl)) {
    return envUrl.replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}
