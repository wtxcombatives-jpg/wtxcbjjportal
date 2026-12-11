import {
  extractBearerToken,
  getStripeKeyMode,
  getStripeSecretKey,
  isSafePublicHttpsUrl,
  isVerifiedAdmin,
  stripeApiRequest,
  stripeUploadProductImage,
  verifyFirebaseIdToken,
} from './utils.js';

interface StripePriceObject {
  id: string;
  product: string;
  unit_amount: number | null;
  currency: string;
  nickname: string | null;
  lookup_key?: string | null;
  active: boolean;
  metadata?: Record<string, string>;
  recurring?: {
    interval: 'day' | 'week' | 'month' | 'year';
    interval_count: number;
  } | null;
}

interface StripeProductObject {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  images?: string[];
  metadata?: Record<string, string>;
  default_price?: string | StripePriceObject | null;
  unit_label?: string | null;
  marketing_features?: Array<{ name?: string }>;
}

interface StripePaymentLinkObject {
  id: string;
  active: boolean;
  custom_fields?: Array<{
    key?: string;
    label?: { custom?: string };
    type?: string;
    dropdown?: {
      options?: Array<{ label?: string; value?: string }>;
    };
  }>;
}

type CanonicalGearCategory = 'Gi / Kimono' | 'Rashguard' | 'Shorts' | 'Spats' | 'Accessories';

function normalizeGearCategory(
  rawCat?: string,
  name = '',
  description = ''
): CanonicalGearCategory {
  const cat = String(rawCat || '').trim().toLowerCase();
  if (cat === 'gi / kimono' || cat === 'gi' || cat === 'gis' || cat === 'kimono') {
    return 'Gi / Kimono';
  }
  if (cat === 'rashguard' || cat === 'rashguards' || cat === 'rash guard' || cat === 'rash guards') {
    return 'Rashguard';
  }
  if (cat === 'shorts' || cat === 'fight shorts' || cat === 'board shorts') {
    return 'Shorts';
  }
  if (cat === 'spats' || cat === 'spat' || cat === 'leggings' || cat === 'compression pants') {
    return 'Spats';
  }
  if (cat === 'accessories') {
    return 'Accessories';
  }

  const text = `${name} ${description}`.toLowerCase();
  if (/\b(spat|spats|legging|leggings)\b/.test(text)) return 'Spats';
  if (/\b(gi|kimono)\b/.test(text)) return 'Gi / Kimono';
  if (/\b(rashguard|rash guard|rash)\b/.test(text)) return 'Rashguard';
  if (/\b(short|shorts)\b/.test(text)) return 'Shorts';
  return 'Accessories';
}

function classifyStripeProduct(
  product: StripeProductObject,
  prices: StripePriceObject[]
): 'membership' | 'gear' {
  const kindMeta = String(
    getMetaCI(product.metadata, ['wtx_kind', 'kind', 'type'])
  )
    .trim()
    .toLowerCase();
  if (kindMeta === 'gear' || kindMeta === 'merch' || kindMeta === 'apparel') return 'gear';
  if (kindMeta === 'membership' || kindMeta === 'plan' || kindMeta === 'subscription') {
    return 'membership';
  }

  const catMeta = String(getMetaCI(product.metadata, ['wtx_category', 'category']))
    .trim()
    .toLowerCase();
  if (
    [
      'gi / kimono',
      'gis',
      'rashguard',
      'rash guards',
      'shorts',
      'fight shorts',
      'spats',
      'accessories',
      'gear',
      'apparel',
    ].includes(catMeta)
  ) {
    return 'gear';
  }

  // Recurring prices are always memberships/subscriptions even if the description mentions a Gi or shirt
  if (prices.some((p) => Boolean(p.recurring))) {
    return 'membership';
  }

  const text = `${product.name} ${product.description || ''}`.toLowerCase();
  if (
    /\b(gi|kimono|rashguard|rash guard|shorts|spats|spat|legging|leggings|belt|shirt|t-shirt|tee|hoodie|sweatshirt|jacket|apparel|gear|towel|bottle|backpack|bag|duffel|hat|cap|beanie|patch|patches|tape|mouthguard|glove|gloves|shin|wraps|sticker|merch|uniform)\b/.test(
      text
    )
  ) {
    return 'gear';
  }
  if (
    /\b(member|membership|tuition|punch card|punchcard|pass|day pass|drop-in|drop in|enforcer|guardian|trial|month|annual|year|unlimited|plan|subscription|mat fee|class|classes|session|sessions|adult|youth|kids|family|responder|military|college|student)\b/.test(
      text
    )
  ) {
    return 'membership';
  }
  return 'gear';
}

function formatFrequencyLabel(price: StripePriceObject): string {
  if (price.nickname?.trim()) return price.nickname.trim().slice(0, 80);
  if (!price.recurring) return 'One-Time Payment';
  const count = price.recurring.interval_count || 1;
  const interval = price.recurring.interval;
  if (count === 1) {
    if (interval === 'month') return 'Monthly Auto-Pay';
    if (interval === 'year') return 'Annual Plan';
    if (interval === 'week') return 'Weekly Plan';
    if (interval === 'day') return 'Daily Pass';
  }
  return `Every ${count} ${interval}s`;
}

function getMetaCI(
  meta: Record<string, string> | undefined,
  candidateKeys: string[],
  prefixRegex?: RegExp
): string {
  if (!meta || typeof meta !== 'object') return '';
  const lowerMap = new Map<string, string>();
  for (const [k, v] of Object.entries(meta)) {
    if (typeof v === 'string' && v.trim()) {
      lowerMap.set(k.trim().toLowerCase(), v.trim());
    }
  }
  for (const key of candidateKeys) {
    const found = lowerMap.get(key.toLowerCase());
    if (found) return found;
  }
  if (prefixRegex) {
    const collected: string[] = [];
    for (const [k, v] of lowerMap.entries()) {
      if (prefixRegex.test(k)) {
        collected.push(v);
      }
    }
    if (collected.length > 0) return collected.join(', ');
  }
  return '';
}

function parseListMeta(val?: string): string[] {
  if (!val) return [];
  const trimmed = val.trim();
  if (!trimmed || trimmed === '__none__') return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of trimmed.split(/[,|;\n]+/)) {
    const clean = raw.trim().slice(0, 40);
    if (!clean || clean === '__none__' || seen.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    out.push(clean);
    if (out.length >= 25) break;
  }
  return out;
}

function mergeUniqueStrings(lists: string[][]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const list of lists) {
    for (const item of list) {
      const clean = String(item || '').trim().slice(0, 40);
      if (!clean || clean === '__none__' || seen.has(clean.toLowerCase())) continue;
      seen.add(clean.toLowerCase());
      out.push(clean);
      if (out.length >= 25) return out;
    }
  }
  return out;
}

function extractLabeledListFromText(text: string, labelPattern: RegExp): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const line of text.split(/\r?\n|•|\*/)) {
    const match = line.match(labelPattern);
    if (match && match[1]) {
      out.push(...parseListMeta(match[1]));
    }
  }
  return out;
}

function getDefaultApparelSizes(category: CanonicalGearCategory, name: string, description: string): string[] {
  const text = `${name} ${description}`.toLowerCase();
  const isYouth = /\b(youth|kid|kids|child|children|junior|jr)\b/.test(text);
  if (category === 'Gi / Kimono') {
    return isYouth
      ? ['M0', 'M1', 'M2', 'M3', 'M4']
      : ['A0', 'A1', 'A1L', 'A2', 'A2L', 'A3', 'A4'];
  }
  if (category === 'Rashguard' || category === 'Shorts' || category === 'Spats') {
    return isYouth
      ? ['YXS', 'YS', 'YM', 'YL', 'YXL']
      : ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  }
  if (category === 'Accessories' && /\bbelt\b/.test(text)) {
    return isYouth
      ? ['M0', 'M1', 'M2', 'M3', 'M4']
      : ['A0', 'A1', 'A2', 'A3', 'A4'];
  }
  return [];
}

async function fetchAllActiveStripeList<T extends { id: string }>(
  resourcePath: '/products' | '/prices'
): Promise<T[]> {
  const results: T[] = [];
  let startingAfter = '';

  for (let page = 0; page < 20; page++) {
    const qs = new URLSearchParams({ active: 'true', limit: '100' });
    if (resourcePath === '/products') {
      qs.append('expand[]', 'data.default_price');
    }
    if (startingAfter) {
      qs.set('starting_after', startingAfter);
    }
    const resp = await stripeApiRequest<{ data: T[]; has_more?: boolean }>(
      `${resourcePath}?${qs.toString()}`,
      'GET'
    );
    const items = Array.isArray(resp?.data) ? resp.data : [];
    results.push(...items);
    if (!resp?.has_more || items.length === 0) break;
    startingAfter = items[items.length - 1].id;
  }

  return results;
}

async function fetchPaymentLinkProductOptions(): Promise<
  Map<string, { sizes: string[]; colors: string[]; extraLabels: string[] }>
> {
  const byProduct = new Map<string, { sizes: string[]; colors: string[]; extraLabels: string[] }>();
  try {
    const linksResp = await stripeApiRequest<{ data: StripePaymentLinkObject[] }>(
      '/payment_links?active=true&limit=100',
      'GET'
    );
    const linksWithDropdowns = (linksResp?.data || [])
      .filter((pl) =>
        Array.isArray(pl.custom_fields) &&
        pl.custom_fields.some(
          (cf) => cf.type === 'dropdown' && Array.isArray(cf.dropdown?.options) && cf.dropdown.options.length > 0
        )
      )
      .slice(0, 20);

    await Promise.all(
      linksWithDropdowns.map(async (pl) => {
        try {
          const lineResp = await stripeApiRequest<{
            data: Array<{ price?: { product?: string | { id: string } } }>;
          }>(`/payment_links/${encodeURIComponent(pl.id)}/line_items?limit=10`, 'GET');

          const sizes: string[] = [];
          const colors: string[] = [];
          const extraLabels: string[] = [];

          for (const cf of pl.custom_fields || []) {
            if (cf.type !== 'dropdown' || !cf.dropdown?.options) continue;
            const labelLower = `${cf.label?.custom || ''} ${cf.key || ''}`.toLowerCase();
            const optValues = cf.dropdown.options
              .map((o) => String(o.label || o.value || '').trim())
              .filter(Boolean);
            if (labelLower.includes('size')) {
              sizes.push(...optValues);
            } else if (labelLower.includes('color')) {
              colors.push(...optValues);
            } else {
              extraLabels.push(...optValues);
            }
          }

          for (const li of lineResp?.data || []) {
            const rawProd = li.price?.product;
            const prodId = typeof rawProd === 'string' ? rawProd : rawProd?.id || '';
            if (!prodId) continue;
            const prev = byProduct.get(prodId) || { sizes: [], colors: [], extraLabels: [] };
            byProduct.set(prodId, {
              sizes: mergeUniqueStrings([prev.sizes, sizes]),
              colors: mergeUniqueStrings([prev.colors, colors]),
              extraLabels: mergeUniqueStrings([prev.extraLabels, extraLabels]),
            });
          }
        } catch {
          // Ignore individual payment link lookup failures
        }
      })
    );
  } catch {
    // Payment Links scope optional; non-blocking
  }
  return byProduct;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  const idToken = extractBearerToken(req);
  if (!idToken) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  const verifiedUser = await verifyFirebaseIdToken(idToken);
  if (!verifiedUser || !verifiedUser.emailVerified) {
    return res.status(401).json({ error: 'Invalid or unverified Firebase session' });
  }

  const adminOk = await isVerifiedAdmin(verifiedUser.uid, verifiedUser.email, idToken);
  if (!adminOk) {
    return res.status(403).json({ error: 'Admin access required for Stripe catalog management' });
  }

  const stripeSecret = await getStripeSecretKey();
  const stripeMode = getStripeKeyMode(stripeSecret);

  if (req.method === 'GET') {
    if (String(req.query?.status || '') === '1') {
      let liveCheckOk = false;
      let liveCheckError: string | undefined;
      if (stripeSecret) {
        try {
          await stripeApiRequest('/balance', 'GET', undefined, stripeSecret);
          liveCheckOk = true;
        } catch (err: any) {
          liveCheckError = err?.message || 'Stripe rejected the configured secret key.';
        }
      }
      return res.status(200).json({
        stripeConfigured: Boolean(stripeSecret),
        stripeMode,
        liveCheckOk,
        ...(liveCheckError ? { liveCheckError } : {}),
      });
    }

    if (!stripeSecret) {
      return res.status(200).json({
        stripeConfigured: false,
        stripeMode,
        memberships: [],
        gear: [],
      });
    }

    try {
      const [products, prices, paymentLinkOptions] = await Promise.all([
        fetchAllActiveStripeList<StripeProductObject>('/products'),
        fetchAllActiveStripeList<StripePriceObject>('/prices'),
        fetchPaymentLinkProductOptions(),
      ]);

      const pricesByProduct = new Map<string, StripePriceObject[]>();
      for (const price of prices) {
        const prodId =
          typeof price.product === 'string'
            ? price.product
            : (price.product as any)?.id || '';
        if (!prodId) continue;
        const arr = pricesByProduct.get(prodId) || [];
        arr.push(price);
        pricesByProduct.set(prodId, arr);
      }

      const memberships: any[] = [];
      const gear: any[] = [];

      for (const product of products) {
        const expandedDefaultPrice =
          product.default_price && typeof product.default_price === 'object'
            ? (product.default_price as StripePriceObject)
            : null;
        const defaultPriceId =
          typeof product.default_price === 'string'
            ? product.default_price
            : expandedDefaultPrice?.id || '';

        const rawProdPrices = [...(pricesByProduct.get(product.id) || [])];
        if (
          expandedDefaultPrice &&
          expandedDefaultPrice.id &&
          !rawProdPrices.some((p) => p.id === expandedDefaultPrice.id)
        ) {
          rawProdPrices.unshift(expandedDefaultPrice);
        }

        const prodPrices = rawProdPrices
          .filter((p) => p.currency?.toLowerCase() === 'usd' && typeof p.unit_amount === 'number')
          .sort((a, b) => {
            if (a.id === defaultPriceId) return -1;
            if (b.id === defaultPriceId) return 1;
            return 0;
          });

        const firstStripeImg = Array.isArray(product.images)
          ? product.images.find(
              (u) => typeof u === 'string' && /^https?:\/\//i.test(u.trim())
            )
          : '';
        const stripeImageUrl = firstStripeImg ? firstStripeImg.trim().slice(0, 2000) : '';

        const visibleInStore = product.metadata?.wtx_visible_in_store !== 'false';
        const kind = classifyStripeProduct(product, prodPrices);

        if (kind === 'membership') {
          const pricingOptions = prodPrices.slice(0, 12).map((p) => {
            const rawInterval = p.recurring?.interval;
            const interval: 'one_time' | 'week' | 'month' | 'year' =
              rawInterval === 'week' || rawInterval === 'month' || rawInterval === 'year'
                ? rawInterval
                : 'one_time';
            return {
              id: p.id,
              label: formatFrequencyLabel(p),
              amount: Number(((p.unit_amount || 0) / 100).toFixed(2)),
              interval,
              intervalCount: p.recurring?.interval_count || 1,
              stripePriceId: p.id,
            };
          });

          const primaryOption =
            pricingOptions.find((o) => o.interval === 'month' && o.intervalCount === 1) ||
            pricingOptions[0];

          const rawCategoriesMeta = product.metadata?.wtx_categories;
          const validCats = new Set(['guardian', 'enforcer', 'punch', 'college', 'responder', 'other']);
          let storeCategories: string[] | undefined;
          if (typeof rawCategoriesMeta === 'string') {
            if (rawCategoriesMeta.trim() === '__none__') {
              storeCategories = [];
            } else {
              storeCategories = rawCategoriesMeta
                .split(',')
                .map((c) => c.trim().toLowerCase())
                .filter((c) => validCats.has(c));
            }
          }

          const rawMenusMeta = product.metadata?.wtx_allowed_menus;
          const validMenus = new Set([
            'dashboard',
            'schedule',
            'techniques',
            'news',
            'belts',
            'waivers',
            'family',
            'messages',
            'membership-store',
            'gear',
            'profile',
          ]);
          let allowedMenus: string[] | undefined;
          if (typeof rawMenusMeta === 'string') {
            if (rawMenusMeta.trim() === '__none__') {
              allowedMenus = [];
            } else {
              allowedMenus = rawMenusMeta
                .split(',')
                .map((m) => m.trim().toLowerCase())
                .filter((m) => validMenus.has(m));
            }
          }

          memberships.push({
            stripeProductId: product.id,
            stripePriceId: primaryOption?.stripePriceId || '',
            type: product.name.trim().slice(0, 80),
            description: (product.description || '').trim().slice(0, 500),
            imageUrl: stripeImageUrl,
            isAvailableInStore: visibleInStore,
            monthlyTuition: primaryOption ? primaryOption.amount : 0,
            color: product.metadata?.wtx_color || '#dc2626',
            pricingOptions,
            ...(storeCategories !== undefined ? { storeCategories } : {}),
            ...(allowedMenus !== undefined ? { allowedMenus } : {}),
          });
        } else {
          const primaryPrice = prodPrices[0];
          const rawCat = getMetaCI(product.metadata, ['wtx_category', 'category']);
          const featureTexts = Array.isArray(product.marketing_features)
            ? product.marketing_features.map((f) => String(f?.name || '').trim()).filter(Boolean)
            : [];
          const combinedDesc = [
            (product.description || '').trim(),
            ...featureTexts.filter((ft) => !(product.description || '').includes(ft)),
          ]
            .filter(Boolean)
            .join(' · ')
            .slice(0, 500);

          const category = normalizeGearCategory(rawCat, product.name, combinedDesc);

          const explicitNoColors =
            String(product.metadata?.wtx_colors || '').trim() === '__none__';
          const rawColors = explicitNoColors
            ? ''
            : getMetaCI(
                product.metadata,
                ['wtx_colors', 'colors', 'wtx_color', 'color', 'available_colors', 'color_options'],
                /^color[_\s-]?\d+$/i
              );
          const explicitNoSizes =
            String(product.metadata?.wtx_sizes || '').trim() === '__none__';
          const rawSizes = explicitNoSizes
            ? ''
            : getMetaCI(
                product.metadata,
                [
                  'wtx_sizes',
                  'sizes',
                  'wtx_size',
                  'size',
                  'available_sizes',
                  'size_options',
                  'gi_sizes',
                  'apparel_sizes',
                  'options',
                  'option',
                  'variants',
                  'variant',
                ],
                /^(size|option|variant)[_\s-]?\d+$/i
              );

          const descSizes = extractLabeledListFromText(
            `${product.description || ''}\n${featureTexts.join('\n')}`,
            /(?:available\s+)?(?:sizes?|options?|variants?)\s*[:\-]\s*(.+)/i
          );
          const descColors = extractLabeledListFromText(
            `${product.description || ''}\n${featureTexts.join('\n')}`,
            /(?:available\s+)?colou?rs?\s*[:\-]\s*(.+)/i
          );

          const priceSizes: string[] = [];
          const priceColors: string[] = [];
          const variantOptions: Array<{
            id: string;
            label: string;
            price: number;
            stripePriceId: string;
            size?: string;
            color?: string;
          }> = [];

          for (const p of prodPrices.slice(0, 25)) {
            const pSize = getMetaCI(p.metadata, ['wtx_size', 'size', 'sizes', 'option', 'variant']);
            const pColor = getMetaCI(p.metadata, ['wtx_color', 'color', 'colors']);
            const nick = String(p.nickname || '').trim();
            const cleanNickSize = nick.replace(/^size\s*[:\-]?\s*/i, '').trim();
            const derivedSize = pSize || (prodPrices.length > 1 && cleanNickSize ? cleanNickSize : '');
            if (derivedSize) priceSizes.push(...parseListMeta(derivedSize));
            if (pColor) priceColors.push(...parseListMeta(pColor));

            const optPrice = Number(((p.unit_amount || 0) / 100).toFixed(2));
            const optLabel =
              nick ||
              [derivedSize, pColor].filter(Boolean).join(' / ') ||
              `$${optPrice.toFixed(2)}`;

            if (prodPrices.length > 1 || derivedSize || pColor) {
              variantOptions.push({
                id: p.id,
                label: optLabel.slice(0, 60),
                price: optPrice,
                stripePriceId: p.id,
                ...(derivedSize ? { size: derivedSize.slice(0, 40) } : {}),
                ...(pColor ? { color: pColor.slice(0, 40) } : {}),
              });
            }
          }

          const plOpts = paymentLinkOptions.get(product.id);

          let mergedSizes = explicitNoSizes
            ? []
            : mergeUniqueStrings([
                parseListMeta(rawSizes),
                priceSizes,
                descSizes,
                plOpts?.sizes || [],
                plOpts?.extraLabels || [],
              ]);

          if (!explicitNoSizes && mergedSizes.length === 0) {
            mergedSizes = getDefaultApparelSizes(category, product.name, combinedDesc);
          }

          const mergedColors = explicitNoColors
            ? []
            : mergeUniqueStrings([
                parseListMeta(rawColors),
                priceColors,
                descColors,
                plOpts?.colors || [],
              ]);

          const rawStock = Number(
            getMetaCI(product.metadata, ['wtx_stock', 'stock', 'inventory'])
          );

          gear.push({
            stripeProductId: product.id,
            stripePriceId: primaryPrice?.id || `prod_${product.id}`,
            name: product.name.trim().slice(0, 160),
            description: combinedDesc,
            imageUrl: stripeImageUrl,
            category,
            price: primaryPrice ? Number(((primaryPrice.unit_amount || 0) / 100).toFixed(2)) : 0,
            stock: Number.isFinite(rawStock) && rawStock >= 0 ? Math.round(rawStock) : 15,
            colors: mergedColors,
            sizes: mergedSizes,
            ...(variantOptions.length > 0 ? { variantOptions } : {}),
            isActive: visibleInStore,
          });
        }
      }

      return res.status(200).json({
        stripeConfigured: true,
        stripeMode,
        memberships,
        gear,
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        error: err?.message || 'Failed to sync products from Stripe',
      });
    }
  }

  if (req.method === 'POST') {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};

    if (!stripeSecret) {
      return res.status(200).json({
        stripeConfigured: false,
        stripeMode,
        imageUrl: typeof body.imageDataUrl === 'string' ? body.imageDataUrl.slice(0, 240000) : '',
        message: 'STRIPE_SECRET_KEY is not configured in server secrets.',
      });
    }

    try {
      const kind = body.kind === 'gear' ? 'gear' : 'membership';
      const name = String(body.name || '').trim().slice(0, 160);
      const description = String(body.description || '').trim().slice(0, 500);
      const visibleInStore =
        kind === 'gear'
          ? body.isActive !== false
          : body.isAvailableInStore !== false;
      const existingStripeProductId =
        typeof body.stripeProductId === 'string' && /^prod_[a-zA-Z0-9]+$/.test(body.stripeProductId)
          ? body.stripeProductId
          : '';

      if (!name) {
        return res.status(400).json({ error: 'Product name is required' });
      }

      // Resolve product image (upload binary Data URL to Stripe Files -> FileLink, or validate existing HTTPS URL)
      let resolvedImageUrl = '';
      let imageWarning = '';
      const rawDataUrl = typeof body.imageDataUrl === 'string' ? body.imageDataUrl.trim() : '';
      const rawImageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

      if (rawDataUrl.startsWith('data:image/')) {
        try {
          resolvedImageUrl = await stripeUploadProductImage(rawDataUrl);
        } catch (uploadErr: any) {
          imageWarning = uploadErr?.message || 'Could not upload image directly to Stripe Files.';
        }
      } else if (rawImageUrl && isSafePublicHttpsUrl(rawImageUrl)) {
        resolvedImageUrl = rawImageUrl.slice(0, 2000);
      }

      const appFallbackImage =
        resolvedImageUrl ||
        (rawDataUrl.startsWith('data:image/') ? rawDataUrl.slice(0, 240000) : '');

      if (kind === 'membership') {
        const rawOptions = Array.isArray(body.pricingOptions) ? body.pricingOptions.slice(0, 12) : [];
        if (rawOptions.length === 0) {
          return res.status(400).json({ error: 'At least one pricing option is required' });
        }

        const validCats = new Set(['guardian', 'enforcer', 'punch', 'college', 'responder', 'other']);
        const productParams: Record<string, string> = {
          name,
          'metadata[wtx_kind]': 'membership',
          'metadata[wtx_color]': String(body.color || '#dc2626').slice(0, 20),
          'metadata[wtx_visible_in_store]': visibleInStore ? 'true' : 'false',
        };
        if (Array.isArray(body.storeCategories)) {
          const cleanedCats = body.storeCategories
            .map((c: any) => String(c || '').trim().toLowerCase())
            .filter((c: string) => validCats.has(c))
            .slice(0, 10);
          productParams['metadata[wtx_categories]'] =
            cleanedCats.length > 0 ? cleanedCats.join(',') : '__none__';
        }
        if (Array.isArray(body.allowedMenus)) {
          const validMenus = new Set([
            'dashboard',
            'schedule',
            'techniques',
            'news',
            'belts',
            'waivers',
            'family',
            'messages',
            'membership-store',
            'gear',
            'profile',
          ]);
          const cleanedMenus = body.allowedMenus
            .map((m: any) => String(m || '').trim().toLowerCase())
            .filter((m: string) => validMenus.has(m))
            .slice(0, 25);
          productParams['metadata[wtx_allowed_menus]'] =
            cleanedMenus.length > 0 ? cleanedMenus.join(',') : '__none__';
        }
        if (description) {
          productParams.description = description;
        }
        if (resolvedImageUrl) {
          productParams['images[0]'] = resolvedImageUrl;
        }

        let stripeProduct: StripeProductObject | null = null;
        if (existingStripeProductId) {
          try {
            stripeProduct = await stripeApiRequest<StripeProductObject>(
              `/products/${encodeURIComponent(existingStripeProductId)}`,
              'POST',
              productParams
            );
          } catch (prodErr: any) {
            if (prodErr?.statusCode !== 404) {
              throw prodErr;
            }
          }
        }

        if (!stripeProduct) {
          // Reuse an existing active Stripe Product matching this membership label if present
          try {
            const listRes = await stripeApiRequest<{ data: StripeProductObject[] }>(
              '/products?active=true&limit=100',
              'GET'
            );
            const lcName = name.trim().toLowerCase();
            const existingByName = (listRes?.data || []).find(
              (p) =>
                p.active &&
                String(p.name || '').trim().toLowerCase() === lcName &&
                (!p.metadata?.wtx_kind || p.metadata.wtx_kind === 'membership')
            );
            if (existingByName?.id) {
              stripeProduct = await stripeApiRequest<StripeProductObject>(
                `/products/${encodeURIComponent(existingByName.id)}`,
                'POST',
                productParams
              );
            }
          } catch {
            // Fall back to creating product below
          }
        }

        if (!stripeProduct) {
          stripeProduct = await stripeApiRequest<StripeProductObject>(
            '/products',
            'POST',
            productParams
          );
        }

        if (body.clearImage === true && !resolvedImageUrl) {
          await stripeApiRequest(`/products/${encodeURIComponent(stripeProduct.id)}`, 'POST', {
            images: '',
          }).catch(() => {});
        }

        const replacedPriceIds: string[] = [];
        const createdOptions: any[] = [];
        for (const opt of rawOptions) {
          const amount = Math.max(0, Math.min(50000, Number(opt.amount) || 0));
          const unitAmountCents = Math.round(amount * 100);
          const interval: 'one_time' | 'week' | 'month' | 'year' =
            opt.interval === 'week' || opt.interval === 'month' || opt.interval === 'year'
              ? opt.interval
              : 'one_time';
          const intervalCount = Math.max(1, Math.min(12, Math.round(Number(opt.intervalCount) || 1)));
          const label = String(opt.label || '').trim().slice(0, 80) || 'Standard';

          let stripePriceId =
            typeof opt.stripePriceId === 'string' && /^price_[a-zA-Z0-9]+$/.test(opt.stripePriceId)
              ? opt.stripePriceId
              : '';

          let needsNewPrice = !stripePriceId;
          if (stripePriceId) {
            try {
              const existingPrice = await stripeApiRequest<StripePriceObject>(
                `/prices/${encodeURIComponent(stripePriceId)}`,
                'GET'
              );
              const existingInterval = existingPrice.recurring?.interval || 'one_time';
              const existingCount = existingPrice.recurring?.interval_count || 1;
              if (
                !existingPrice.active ||
                existingPrice.product !== stripeProduct.id ||
                existingPrice.unit_amount !== unitAmountCents ||
                existingInterval !== interval ||
                existingCount !== intervalCount
              ) {
                needsNewPrice = true;
                if (existingPrice.active && existingPrice.product === stripeProduct.id) {
                  replacedPriceIds.push(stripePriceId);
                }
              } else if (existingPrice.nickname !== label) {
                await stripeApiRequest(
                  `/prices/${encodeURIComponent(stripePriceId)}`,
                  'POST',
                  { nickname: label }
                ).catch(() => {});
              }
            } catch {
              needsNewPrice = true;
            }
          }

          if (needsNewPrice) {
            const priceParams: Record<string, string | number> = {
              product: stripeProduct.id,
              currency: 'usd',
              unit_amount: unitAmountCents,
              nickname: label,
            };
            if (interval !== 'one_time') {
              priceParams['recurring[interval]'] = interval;
              priceParams['recurring[interval_count]'] = intervalCount;
            }
            const createdPrice = await stripeApiRequest<StripePriceObject>(
              '/prices',
              'POST',
              priceParams
            );
            stripePriceId = createdPrice.id;
          }

          createdOptions.push({
            id: String(opt.id || stripePriceId).slice(0, 80),
            label,
            amount,
            interval,
            intervalCount,
            stripePriceId,
          });
        }

        const primaryPriceId = createdOptions[0]?.stripePriceId || '';
        if (primaryPriceId) {
          await stripeApiRequest(
            `/products/${encodeURIComponent(stripeProduct.id)}`,
            'POST',
            { default_price: primaryPriceId }
          ).catch(() => {});
        }

        for (const oldPid of replacedPriceIds) {
          await stripeApiRequest(`/prices/${encodeURIComponent(oldPid)}`, 'POST', {
            active: 'false',
          }).catch(() => {});
        }

        return res.status(200).json({
          stripeConfigured: true,
          stripeMode,
          stripeProductId: stripeProduct.id,
          stripePriceId: primaryPriceId,
          pricingOptions: createdOptions,
          imageUrl: appFallbackImage || stripeProduct.images?.[0] || '',
          ...(imageWarning ? { imageWarning } : {}),
        });
      }

      // Kind === 'gear'
      const price = Math.max(0, Math.min(5000, Number(body.price) || 0));
      const unitAmountCents = Math.round(price * 100);
      const stock = Math.max(0, Math.min(100000, Math.round(Number(body.stock) || 0)));
      const category = normalizeGearCategory(body.category, name, description);
      const colors = Array.isArray(body.colors)
        ? body.colors.map((c: any) => String(c).trim()).filter(Boolean).slice(0, 20)
        : [];
      const sizes = Array.isArray(body.sizes)
        ? body.sizes.map((s: any) => String(s).trim()).filter(Boolean).slice(0, 20)
        : [];

      const productParams: Record<string, string> = {
        name,
        'metadata[wtx_kind]': 'gear',
        'metadata[wtx_category]': category,
        'metadata[wtx_stock]': String(stock),
        'metadata[wtx_colors]': colors.length > 0 ? colors.join(', ').slice(0, 450) : '__none__',
        'metadata[wtx_sizes]': sizes.length > 0 ? sizes.join(', ').slice(0, 450) : '__none__',
        'metadata[wtx_visible_in_store]': visibleInStore ? 'true' : 'false',
      };
      if (description) {
        productParams.description = description;
      }
      if (resolvedImageUrl) {
        productParams['images[0]'] = resolvedImageUrl;
      }

      let stripeProduct: StripeProductObject;
      if (existingStripeProductId) {
        try {
          stripeProduct = await stripeApiRequest<StripeProductObject>(
            `/products/${encodeURIComponent(existingStripeProductId)}`,
            'POST',
            productParams
          );
        } catch (prodErr: any) {
          if (prodErr?.statusCode === 404) {
            stripeProduct = await stripeApiRequest<StripeProductObject>(
              '/products',
              'POST',
              productParams
            );
          } else {
            throw prodErr;
          }
        }
      } else {
        stripeProduct = await stripeApiRequest<StripeProductObject>(
          '/products',
          'POST',
          productParams
        );
      }

      if (body.clearImage === true && !resolvedImageUrl) {
        await stripeApiRequest(`/products/${encodeURIComponent(stripeProduct.id)}`, 'POST', {
          images: '',
        }).catch(() => {});
      }

      let stripePriceId =
        typeof body.stripePriceId === 'string' && /^price_[a-zA-Z0-9]+$/.test(body.stripePriceId)
          ? body.stripePriceId
          : '';
      let oldPriceToDeactivate = '';

      let needsNewPrice = !stripePriceId;
      if (stripePriceId) {
        try {
          const existingPrice = await stripeApiRequest<StripePriceObject>(
            `/prices/${encodeURIComponent(stripePriceId)}`,
            'GET'
          );
          if (
            !existingPrice.active ||
            existingPrice.product !== stripeProduct.id ||
            existingPrice.unit_amount !== unitAmountCents
          ) {
            needsNewPrice = true;
            if (existingPrice.active && existingPrice.product === stripeProduct.id) {
              oldPriceToDeactivate = stripePriceId;
            }
          }
        } catch {
          needsNewPrice = true;
        }
      }

      if (needsNewPrice) {
        const createdPrice = await stripeApiRequest<StripePriceObject>('/prices', 'POST', {
          product: stripeProduct.id,
          currency: 'usd',
          unit_amount: unitAmountCents,
          nickname: name.slice(0, 80),
        });
        stripePriceId = createdPrice.id;
        await stripeApiRequest(
          `/products/${encodeURIComponent(stripeProduct.id)}`,
          'POST',
          { default_price: stripePriceId }
        ).catch(() => {});

        if (oldPriceToDeactivate) {
          await stripeApiRequest(
            `/prices/${encodeURIComponent(oldPriceToDeactivate)}`,
            'POST',
            { active: 'false' }
          ).catch(() => {});
        }
      }

      return res.status(200).json({
        stripeConfigured: true,
        stripeMode,
        stripeProductId: stripeProduct.id,
        stripePriceId,
        imageUrl: appFallbackImage || stripeProduct.images?.[0] || '',
        ...(imageWarning ? { imageWarning } : {}),
      });
    } catch (err: any) {
      return res.status(err?.statusCode || 500).json({
        error: err?.message || 'Failed to save product to Stripe',
      });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
