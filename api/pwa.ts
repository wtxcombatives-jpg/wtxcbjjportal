import fs from 'fs';
import path from 'path';
import type { Request, Response } from 'express';
import { loadFirebaseConfig } from './_stripe/utils.js';

interface CachedPortalBranding {
  menuLogoUrl: string;
  shortName: string;
  fetchedAt: number;
}

const CACHE_TTL_MS = 10_000;
let cachedBranding: CachedPortalBranding | null = null;

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^10\./.test(host) ||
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

async function getPortalBranding(): Promise<{ menuLogoUrl: string; shortName: string }> {
  const now = Date.now();
  if (cachedBranding && now - cachedBranding.fetchedAt < CACHE_TTL_MS) {
    return {
      menuLogoUrl: cachedBranding.menuLogoUrl,
      shortName: cachedBranding.shortName,
    };
  }

  let menuLogoUrl = '';
  let shortName = 'WTXC';

  try {
    const { projectId, firestoreDatabaseId, apiKey } = loadFirebaseConfig();
    if (projectId && apiKey) {
      const safeDb = encodeURIComponent(firestoreDatabaseId);
      const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        projectId
      )}/databases/${safeDb}/documents/portalSettings/config?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, { method: 'GET' });
      if (res.ok) {
        const doc: any = await res.json();
        const fields = doc?.fields || {};
        const rawLogo = fields?.menuLogoUrl?.stringValue;
        if (typeof rawLogo === 'string') {
          menuLogoUrl = rawLogo.trim();
        }
        const rawShort =
          fields?.academyContact?.mapValue?.fields?.shortName?.stringValue;
        if (typeof rawShort === 'string' && rawShort.trim()) {
          shortName = rawShort.trim().slice(0, 12);
        }
      }
    }
  } catch {
    // fallback to defaults / static assets
  }

  cachedBranding = {
    menuLogoUrl,
    shortName,
    fetchedAt: now,
  };

  return { menuLogoUrl, shortName };
}

export function clearPortalBrandingCache() {
  cachedBranding = null;
}

function resolveFallbackIconPath(fileName: string): string | null {
  const apiCandidate = path.resolve(process.cwd(), 'api', 'fallback-icons', fileName);
  if (fs.existsSync(apiCandidate)) return apiCandidate;
  return null;
}

export async function serveDynamicAppIcon(
  _req: Request,
  res: Response,
  fallbackFileName: string
) {
  try {
    const { menuLogoUrl } = await getPortalBranding();

    if (menuLogoUrl.startsWith('data:image/')) {
      const match = menuLogoUrl.match(
        /^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i
      );
      if (match) {
        const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > 0) {
          res.setHeader('Content-Type', mime);
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          res.status(200).send(buffer);
          return;
        }
      }
    }

    if (isSafePublicHttpsUrl(menuLogoUrl)) {
      try {
        const upstream = await fetch(menuLogoUrl);
        const ct = upstream.headers.get('content-type') || '';
        if (upstream.ok && ct.startsWith('image/')) {
          const arrBuf = await upstream.arrayBuffer();
          const buffer = Buffer.from(arrBuf);
          if (buffer.length > 0 && buffer.length <= 2_000_000) {
            res.setHeader('Content-Type', ct);
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
            res.status(200).send(buffer);
            return;
          }
        }
      } catch {
        // fall through to fallback icon
      }
    }
  } catch {
    // fall through to fallback icon
  }

  const fallbackPath = resolveFallbackIconPath(fallbackFileName);
  if (fallbackPath) {
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.status(200).send(fs.readFileSync(fallbackPath));
    return;
  }

  res.status(404).end();
}

export async function serveDynamicManifest(_req: Request, res: Response) {
  const { shortName } = await getPortalBranding();
  const safeShortName = (shortName || 'WTXC').trim().slice(0, 12) || 'WTXC';

  const manifest = {
    id: '/',
    name: 'WTX BJJ Member Portal',
    short_name: safeShortName,
    description:
      'Official member portal for WTX Combatives Brazilian Jiu-Jitsu Academy.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#09090b',
    background_color: '#09090b',
    icons: [
      {
        src: '/api/pwa/icon-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/api/pwa/icon-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/api/pwa/icon-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };

  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, must-revalidate');
  res.status(200).send(JSON.stringify(manifest, null, 2));
}

export default async function handler(req: any, res: any) {
  const action = String(req.query?.action || '').trim().toLowerCase();

  if (action === 'refresh') {
    clearPortalBrandingCache();
    return res.status(200).json({ ok: true });
  }

  if (action === 'manifest') {
    return serveDynamicManifest(req, res);
  }

  if (action === 'icon-192.png') {
    return serveDynamicAppIcon(req, res, 'pwa-192x192.png');
  }
  if (action === 'icon-512.png') {
    return serveDynamicAppIcon(req, res, 'pwa-512x512.png');
  }
  if (action === 'icon-maskable.png') {
    return serveDynamicAppIcon(req, res, 'pwa-maskable-512x512.png');
  }

  const fileParam = String(req.query?.file || '').trim();
  return serveDynamicAppIcon(req, res, fileParam || 'apple-touch-icon.png');
}
