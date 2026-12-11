import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GearCategory, GearItem, MembershipTierConfig } from '../types';
import {
  compressProductImageFile,
  fetchStripeCatalogFromApi,
  fetchStripeStatusFromApi,
  isRealStripePriceId,
  isRealStripeProductId,
  postProductToStripeApi,
  pushLocalGearToStripeInDb,
  replaceEntireStoreFromStripeInDb,
  replaceGearItemsFromStripeInDb,
  StripeKeyMode,
} from '../services/firestoreSheets';
import { ProductThumbnail } from './ProductThumbnail';
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  ImagePlus,
  Plus,
  RefreshCw,
  ShoppingBag,
  Tag,
  Trash2,
  Upload,
  UploadCloud,
  X,
} from 'lucide-react';

interface AdminGearShopProps {
  gearItems: GearItem[];
  membershipConfigs?: MembershipTierConfig[];
  onAddGearItem: (item: GearItem) => Promise<void>;
  onUpdateGearItem: (id: string, patch: Partial<Omit<GearItem, 'id'>>) => Promise<void>;
  onDeleteGearItem: (id: string) => Promise<void>;
}

const GEAR_TABS: { id: GearCategory; label: string }[] = [
  { id: 'Gi / Kimono', label: 'Gis' },
  { id: 'Rashguard', label: 'Rash Guards' },
  { id: 'Shorts', label: 'Fight Shorts' },
  { id: 'Spats', label: 'Spats' },
  { id: 'Accessories', label: 'Accessories' },
];

const COLOR_PRESETS = [
  'Black',
  'White',
  'Royal Blue',
  'Navy',
  'Red',
  'Charcoal',
  'Olive',
  'Blue',
  'Purple',
  'Brown',
];

const SIZE_PRESET_GROUPS: { label: string; sizes: string[] }[] = [
  { label: 'Apparel (XS–XXL)', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { label: 'BJJ Kimono (A0–A4)', sizes: ['A0', 'A1', 'A1L', 'A2', 'A2L', 'A3', 'A4'] },
  { label: 'Youth (M0–M4)', sizes: ['M0', 'M1', 'M2', 'M3', 'M4'] },
  { label: 'One Size', sizes: ['One Size'] },
];

export const AdminGearShop: React.FC<AdminGearShopProps> = ({
  gearItems,
  membershipConfigs = [],
  onAddGearItem,
  onUpdateGearItem,
  onDeleteGearItem,
}) => {
  const [activeCategoryTab, setActiveCategoryTab] = useState<GearCategory>('Gi / Kimono');
  const [syncingStripe, setSyncingStripe] = useState(false);
  const [pushingToStripe, setPushingToStripe] = useState(false);
  const [syncingEntireStore, setSyncingEntireStore] = useState(false);
  const [savingItem, setSavingItem] = useState(false);
  const [uploadingQuickThumb, setUploadingQuickThumb] = useState(false);
  const [togglingVisibilityId, setTogglingVisibilityId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [stripeStatus, setStripeStatus] = useState<{
    loading: boolean;
    stripeConfigured: boolean;
    stripeMode: StripeKeyMode;
    liveCheckOk?: boolean;
    error?: string;
  }>({
    loading: true,
    stripeConfigured: false,
    stripeMode: 'unconfigured',
  });
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  const autoHydratedImagesRef = useRef(false);

  const refreshStripeStatus = async () => {
    try {
      const res = await fetchStripeStatusFromApi();
      setStripeStatus({
        loading: false,
        stripeConfigured: res.stripeConfigured,
        stripeMode: res.stripeMode,
        liveCheckOk: res.liveCheckOk,
        error: res.liveCheckError || res.error,
      });
    } catch (err: any) {
      setStripeStatus({
        loading: false,
        stripeConfigured: false,
        stripeMode: 'unconfigured',
        liveCheckOk: false,
        error: err?.message,
      });
    }
  };

  useEffect(() => {
    refreshStripeStatus();
  }, []);

  const unsyncedGearCount = useMemo(
    () =>
      gearItems.filter(
        (g) => !isRealStripeProductId(g.stripeProductId) || !isRealStripePriceId(g.stripePriceId)
      ).length,
    [gearItems]
  );

  // Details Popup Modal
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const selectedItem = useMemo(
    () => gearItems.find((g) => g.id === selectedItemId) || null,
    [gearItems, selectedItemId]
  );

  // Add / Edit Form Modal State
  const [formModalOpen, setFormModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GearItem | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState<GearCategory>('Gi / Kimono');
  const [itemDescription, setItemDescription] = useState('');
  const [itemPrice, setItemPrice] = useState('55');
  const [itemStock, setItemStock] = useState('20');
  const [itemColors, setItemColors] = useState<string[]>(['Black', 'White']);
  const [itemSizes, setItemSizes] = useState<string[]>(['S', 'M', 'L', 'XL']);
  const [itemIsActive, setItemIsActive] = useState(true);
  const [itemImageUrl, setItemImageUrl] = useState('');
  const [uploadedImageDataUrl, setUploadedImageDataUrl] = useState('');
  const [clearImageFlag, setClearImageFlag] = useState(false);
  const [customColorInput, setCustomColorInput] = useState('');
  const [customSizeInput, setCustomSizeInput] = useState('');

  const itemsInActiveTab = useMemo(
    () => gearItems.filter((item) => item.category === activeCategoryTab),
    [gearItems, activeCategoryTab]
  );

  // Automatically hydrate missing or updated Stripe product thumbnails onto existing Gear Shop items
  useEffect(() => {
    if (autoHydratedImagesRef.current || gearItems.length === 0) return;
    const needsCheck = gearItems.some(
      (g) => Boolean(g.stripeProductId) && (!g.imageUrl || g.imageUrl.startsWith('http'))
    );
    if (!needsCheck) return;
    autoHydratedImagesRef.current = true;

    let cancelled = false;
    (async () => {
      try {
        const resp = await fetchStripeCatalogFromApi();
        if (cancelled || !resp.stripeConfigured || resp.error || !Array.isArray(resp.gear)) {
          return;
        }
        let updatedCount = 0;
        for (const sg of resp.gear) {
          const freshImg = typeof sg?.imageUrl === 'string' ? sg.imageUrl.trim() : '';
          if (!freshImg) continue;
          const local = gearItems.find(
            (g) =>
              (sg.stripeProductId && g.stripeProductId === sg.stripeProductId) ||
              g.name.trim().toLowerCase() === String(sg.name || '').trim().toLowerCase()
          );
          if (!local) continue;
          const curImg = (local.imageUrl || '').trim();
          if (!curImg || (curImg.startsWith('http') && curImg !== freshImg)) {
            await onUpdateGearItem(local.id, { imageUrl: freshImg });
            updatedCount++;
          }
        }
        if (!cancelled && updatedCount > 0) {
          setStatusBanner({
            type: 'success',
            text: `Synced ${updatedCount} product thumbnail image(s) from your Stripe catalog.`,
          });
        }
      } catch {
        // Non-blocking background sync
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [gearItems, onUpdateGearItem]);

  const openAddModal = () => {
    setEditingItem(null);
    setItemName('');
    setItemCategory(activeCategoryTab);
    setItemDescription('');
    setItemPrice('55');
    setItemStock('20');
    setItemColors(['Black', 'White']);
    setItemSizes(
      activeCategoryTab === 'Gi / Kimono'
        ? ['A0', 'A1', 'A2', 'A3', 'A4']
        : ['S', 'M', 'L', 'XL']
    );
    setItemIsActive(true);
    setItemImageUrl('');
    setUploadedImageDataUrl('');
    setClearImageFlag(false);
    setCustomColorInput('');
    setCustomSizeInput('');
    setFormModalOpen(true);
  };

  const openEditModal = (item: GearItem) => {
    setSelectedItemId(null);
    setEditingItem(item);
    setItemName(item.name);
    setItemCategory(item.category);
    setItemDescription(item.description || '');
    setItemPrice(String(item.price));
    setItemStock(String(item.stock));
    setItemColors(Array.isArray(item.colors) ? [...item.colors] : []);
    setItemSizes(Array.isArray(item.sizes) ? [...item.sizes] : []);
    setItemIsActive(item.isActive !== false);
    setItemImageUrl(item.imageUrl || '');
    setUploadedImageDataUrl('');
    setClearImageFlag(false);
    setCustomColorInput('');
    setCustomSizeInput('');
    setFormModalOpen(true);
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProductImageFile(file);
      setUploadedImageDataUrl(compressed);
      setItemImageUrl(compressed);
      setClearImageFlag(false);
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Unable to process image file',
      });
    }
  };

  const toggleColor = (color: string) => {
    setItemColors((prev) =>
      prev.some((c) => c.toLowerCase() === color.toLowerCase())
        ? prev.filter((c) => c.toLowerCase() !== color.toLowerCase())
        : [...prev, color]
    );
  };

  const addCustomColor = () => {
    const clean = customColorInput.trim().slice(0, 40);
    if (!clean) return;
    if (!itemColors.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setItemColors((prev) => [...prev, clean]);
    }
    setCustomColorInput('');
  };

  const toggleSize = (size: string) => {
    setItemSizes((prev) =>
      prev.some((s) => s.toLowerCase() === size.toLowerCase())
        ? prev.filter((s) => s.toLowerCase() !== size.toLowerCase())
        : [...prev, size]
    );
  };

  const addCustomSize = () => {
    const clean = customSizeInput.trim().slice(0, 24);
    if (!clean) return;
    if (!itemSizes.some((s) => s.toLowerCase() === clean.toLowerCase())) {
      setItemSizes((prev) => [...prev, clean]);
    }
    setCustomSizeInput('');
  };

  const handleToggleStoreVisibility = async (item: GearItem) => {
    const nextVisible = item.isActive === false;
    setTogglingVisibilityId(item.id);
    setStatusBanner(null);
    try {
      await onUpdateGearItem(item.id, { isActive: nextVisible });
      if (isRealStripeProductId(item.stripeProductId)) {
        const stripeRes = await postProductToStripeApi({
          kind: 'gear',
          name: item.name,
          description: item.description || '',
          category: item.category,
          price: item.price,
          stock: item.stock,
          colors: item.colors || [],
          sizes: item.sizes || [],
          stripeProductId: item.stripeProductId,
          stripePriceId: isRealStripePriceId(item.stripePriceId) ? item.stripePriceId : undefined,
          imageUrl: item.imageUrl?.startsWith('https://') ? item.imageUrl : undefined,
          isActive: nextVisible,
        });
        if (
          stripeRes.stripeProductId &&
          (stripeRes.stripeProductId !== item.stripeProductId ||
            (stripeRes.stripePriceId && stripeRes.stripePriceId !== item.stripePriceId))
        ) {
          await onUpdateGearItem(item.id, {
            stripeProductId: stripeRes.stripeProductId,
            ...(stripeRes.stripePriceId ? { stripePriceId: stripeRes.stripePriceId } : {}),
          });
        }
        if (stripeRes.error) {
          setStatusBanner({
            type: 'warning',
            text: `Updated "${item.name}" in app, but Stripe returned: ${stripeRes.error}`,
          });
          return;
        }
        if (!stripeRes.stripeConfigured) {
          setStatusBanner({
            type: 'warning',
            text: `Updated "${item.name}" locally. Set STRIPE_SECRET_KEY in App Secrets to sync visibility to Stripe.`,
          });
          return;
        }
      }
      setStatusBanner({
        type: 'success',
        text: nextVisible
          ? `"${item.name}" is now visible in the Customer Gear Store.`
          : `"${item.name}" is now hidden from the Customer Gear Store.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to update store visibility',
      });
    } finally {
      setTogglingVisibilityId(null);
    }
  };

  const handleQuickThumbnailUpload = async (
    item: GearItem,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingQuickThumb(true);
    setStatusBanner(null);
    try {
      const compressed = await compressProductImageFile(file);
      const stripeRes = await postProductToStripeApi({
        kind: 'gear',
        name: item.name,
        description: item.description || '',
        category: item.category,
        price: item.price,
        stock: item.stock,
        colors: item.colors || [],
        sizes: item.sizes || [],
        stripeProductId: isRealStripeProductId(item.stripeProductId)
          ? item.stripeProductId
          : undefined,
        stripePriceId: isRealStripePriceId(item.stripePriceId) ? item.stripePriceId : undefined,
        imageDataUrl: compressed,
        isActive: item.isActive !== false,
      });
      const finalImg = stripeRes.imageUrl || compressed;
      await onUpdateGearItem(item.id, {
        imageUrl: finalImg,
        ...(stripeRes.stripeProductId ? { stripeProductId: stripeRes.stripeProductId } : {}),
        ...(stripeRes.stripePriceId ? { stripePriceId: stripeRes.stripePriceId } : {}),
      });
      if (stripeRes.error) {
        setStatusBanner({
          type: 'warning',
          text: `Updated "${item.name}" thumbnail in app, but Stripe reported: ${stripeRes.error}`,
        });
      } else if (!stripeRes.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: `Saved "${item.name}" thumbnail locally. Set STRIPE_SECRET_KEY in App Secrets to sync directly to Stripe.`,
        });
      } else if (stripeRes.imageWarning) {
        setStatusBanner({
          type: 'warning',
          text: `Updated "${item.name}" thumbnail in app (Stripe note: ${stripeRes.imageWarning}).`,
        });
      } else {
        setStatusBanner({
          type: 'success',
          text: `Uploaded thumbnail image for "${item.name}" to app & Stripe.`,
        });
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Unable to upload thumbnail image',
      });
    } finally {
      setUploadingQuickThumb(false);
    }
  };

  const handleQuickThumbnailRemove = async (item: GearItem) => {
    setUploadingQuickThumb(true);
    setStatusBanner(null);
    try {
      await onUpdateGearItem(item.id, { imageUrl: '' });
      if (isRealStripeProductId(item.stripeProductId)) {
        const stripeRes = await postProductToStripeApi({
          kind: 'gear',
          name: item.name,
          description: item.description || '',
          category: item.category,
          price: item.price,
          stock: item.stock,
          colors: item.colors || [],
          sizes: item.sizes || [],
          stripeProductId: item.stripeProductId,
          stripePriceId: isRealStripePriceId(item.stripePriceId) ? item.stripePriceId : undefined,
          clearImage: true,
          isActive: item.isActive !== false,
        });
        if (stripeRes.error) {
          setStatusBanner({
            type: 'warning',
            text: `Removed thumbnail locally, but Stripe reported: ${stripeRes.error}`,
          });
          return;
        }
        if (!stripeRes.stripeConfigured) {
          setStatusBanner({
            type: 'warning',
            text: `Removed thumbnail locally. Configure STRIPE_SECRET_KEY in App Secrets to update Stripe.`,
          });
          return;
        }
      }
      setStatusBanner({
        type: 'success',
        text: `Removed thumbnail image from "${item.name}".`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to remove thumbnail image',
      });
    } finally {
      setUploadingQuickThumb(false);
    }
  };

  const handlePullFromStripe = async () => {
    setSyncingStripe(true);
    setStatusBanner(null);
    try {
      const resp = await fetchStripeCatalogFromApi();
      setStripeStatus({
        loading: false,
        stripeConfigured: resp.stripeConfigured,
        stripeMode: resp.stripeMode || (resp.stripeConfigured ? 'unknown' : 'unconfigured'),
        error: resp.error,
      });
      if (resp.error) {
        setStatusBanner({ type: 'error', text: resp.error });
        return;
      }
      if (!resp.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: 'STRIPE_SECRET_KEY is not configured in server secrets. Add it in App Settings -> Secrets, then retry.',
        });
        return;
      }

      const { importedCount, createdCount, updatedCount, preservedLocalCount } =
        await replaceGearItemsFromStripeInDb(resp.gear, gearItems);
      const modeLabel = (resp.stripeMode || 'unknown').toUpperCase();
      if (importedCount === 0) {
        setStatusBanner({
          type: 'warning',
          text: `Stripe (${modeLabel} mode) returned 0 active gear items. All ${preservedLocalCount} existing item(s) were preserved. If you created items in the app first, click "Push to Stripe".`,
        });
      } else {
        setStatusBanner({
          type: 'success',
          text: `Pulled ${importedCount} gear item(s) from Stripe (${modeLabel} mode): ${createdCount} added, ${updatedCount} updated${preservedLocalCount > 0 ? `, ${preservedLocalCount} local-only item(s) preserved` : ''}.`,
        });
      }
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to sync gear from Stripe',
      });
    } finally {
      setSyncingStripe(false);
    }
  };

  const handlePushToStripe = async (pushAll = false) => {
    setPushingToStripe(true);
    setStatusBanner(null);
    try {
      const res = await pushLocalGearToStripeInDb(gearItems, pushAll);
      setStripeStatus({
        loading: false,
        stripeConfigured: res.stripeConfigured,
        stripeMode: res.stripeMode || (res.stripeConfigured ? 'unknown' : 'unconfigured'),
        error: res.errors[0],
      });
      if (!res.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: 'STRIPE_SECRET_KEY is not configured in server secrets. Add it in AI Studio App Settings -> Secrets to create products on Stripe.',
        });
        return;
      }
      if (res.failedCount > 0) {
        setStatusBanner({
          type: res.pushedCount > 0 ? 'warning' : 'error',
          text: `Pushed ${res.pushedCount} gear item(s), ${res.failedCount} failed: ${res.errors.join(' · ')}`,
        });
        return;
      }
      if (res.pushedCount === 0) {
        setStatusBanner({
          type: 'success',
          text: 'All gear items already have valid Stripe product & price IDs.',
        });
        return;
      }
      setStatusBanner({
        type: 'success',
        text: `Pushed ${res.pushedCount} gear item(s) to Stripe (${(res.stripeMode || 'live').toUpperCase()} mode) and saved their Stripe IDs.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to push gear items to Stripe',
      });
    } finally {
      setPushingToStripe(false);
    }
  };

  const handleSyncEntireStore = async () => {
    setSyncingEntireStore(true);
    setStatusBanner(null);
    try {
      const res = await replaceEntireStoreFromStripeInDb(membershipConfigs, gearItems);
      setStripeStatus({
        loading: false,
        stripeConfigured: res.stripeConfigured,
        stripeMode: res.stripeMode || (res.stripeConfigured ? 'unknown' : 'unconfigured'),
        error: res.error,
      });
      if (res.error) {
        setStatusBanner({
          type: res.stripeConfigured ? 'warning' : 'error',
          text: res.error,
        });
        return;
      }
      if (!res.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: 'STRIPE_SECRET_KEY is not configured in server secrets. Add it in AI Studio App Settings -> Secrets.',
        });
        return;
      }

      setStatusBanner({
        type: 'success',
        text: `Full Stripe Store Sync (${(res.stripeMode || 'live').toUpperCase()} mode) complete: merged ${res.membershipCount} membership(s) and ${res.gearCount} gear item(s)${res.preservedLocalCount > 0 ? ` (${res.preservedLocalCount} local-only item(s) preserved)` : ''}. ${res.preservedProtected.join(' & ') || 'Administrator & Trial Member'} kept as-is.`,
      });
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to sync Stripe store',
      });
    } finally {
      setSyncingEntireStore(false);
    }
  };

  const handleSaveGearModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = itemName.trim();
    const numericPrice = Math.max(0, parseFloat(itemPrice) || 0);
    const numericStock = Math.max(0, parseInt(itemStock, 10) || 0);
    if (!cleanName) return;

    setSavingItem(true);
    setStatusBanner(null);

    try {
      const isHttpsUrl = itemImageUrl.trim().startsWith('https://');
      const stripeRes = await postProductToStripeApi({
        kind: 'gear',
        name: cleanName,
        description: itemDescription.trim(),
        category: itemCategory,
        price: numericPrice,
        stock: numericStock,
        colors: itemColors,
        sizes: itemSizes,
        stripeProductId: isRealStripeProductId(editingItem?.stripeProductId)
          ? editingItem?.stripeProductId
          : undefined,
        stripePriceId: isRealStripePriceId(editingItem?.stripePriceId)
          ? editingItem?.stripePriceId
          : undefined,
        imageDataUrl: uploadedImageDataUrl || undefined,
        imageUrl: !uploadedImageDataUrl && isHttpsUrl ? itemImageUrl.trim() : undefined,
        clearImage: clearImageFlag,
        isActive: itemIsActive,
      });

      const finalPriceId =
        stripeRes.stripePriceId ||
        (isRealStripePriceId(editingItem?.stripePriceId) ? editingItem?.stripePriceId : undefined) ||
        editingItem?.stripePriceId ||
        `local_price_${Date.now().toString().slice(-6)}`;
      const finalProductId =
        stripeRes.stripeProductId ||
        (isRealStripeProductId(editingItem?.stripeProductId)
          ? editingItem?.stripeProductId
          : undefined) ||
        editingItem?.stripeProductId;
      const finalImageUrl = clearImageFlag
        ? ''
        : stripeRes.imageUrl || uploadedImageDataUrl || itemImageUrl.trim() || '';

      if (editingItem) {
        await onUpdateGearItem(editingItem.id, {
          name: cleanName,
          category: itemCategory,
          description: itemDescription.trim(),
          imageUrl: finalImageUrl,
          price: numericPrice,
          stock: numericStock,
          colors: itemColors,
          sizes: itemSizes,
          stripeProductId: finalProductId,
          stripePriceId: finalPriceId,
          isActive: itemIsActive,
        });
      } else {
        await onAddGearItem({
          id: `gear-${Date.now()}`,
          name: cleanName,
          category: itemCategory,
          description: itemDescription.trim(),
          imageUrl: finalImageUrl,
          price: numericPrice,
          stock: numericStock,
          colors: itemColors,
          sizes: itemSizes,
          stripeProductId: finalProductId,
          stripePriceId: finalPriceId,
          isActive: itemIsActive,
        });
      }

      setActiveCategoryTab(itemCategory);

      if (stripeRes.error) {
        setStatusBanner({
          type: 'warning',
          text: `Saved "${cleanName}" in app, but Stripe reported: ${stripeRes.error}`,
        });
      } else if (stripeRes.imageWarning) {
        setStatusBanner({
          type: 'warning',
          text: `Saved "${cleanName}" to app & Stripe (${stripeRes.stripeProductId}). Image note: ${stripeRes.imageWarning}`,
        });
      } else if (!stripeRes.stripeConfigured) {
        setStatusBanner({
          type: 'warning',
          text: `Saved "${cleanName}" locally. Configure STRIPE_SECRET_KEY in secrets to sync directly to Stripe.`,
        });
      } else {
        setStatusBanner({
          type: 'success',
          text: `Saved "${cleanName}" & synced image, price ($${numericPrice.toFixed(2)}), and details to Stripe (${stripeRes.stripeProductId}).`,
        });
      }

      setFormModalOpen(false);
    } catch (err: any) {
      setStatusBanner({
        type: 'error',
        text: err?.message || 'Failed to save gear item',
      });
    } finally {
      setSavingItem(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-red-600/15 border border-red-600/30 flex items-center justify-center text-red-500 shrink-0">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-black uppercase tracking-wide text-white">
              Admin Gear Shop &amp; Stripe Catalog
            </h2>
            <p className="text-xs text-zinc-400">
              Browse by category tab, click any item thumbnail to inspect details, edit pricing or images on Stripe, or hide items from the member store.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={syncingStripe || pushingToStripe || syncingEntireStore}
            onClick={() => handlePushToStripe(unsyncedGearCount === 0)}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider rounded-xl border flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap ${
              unsyncedGearCount > 0
                ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/40'
                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 border-zinc-700'
            }`}
            title={
              unsyncedGearCount > 0
                ? 'Create local app gear items in Stripe'
                : 'Push all current gear items & metadata to Stripe'
            }
          >
            <UploadCloud
              className={`w-4 h-4 text-amber-400 ${pushingToStripe ? 'animate-pulse' : ''}`}
            />
            <span>
              {pushingToStripe
                ? 'Pushing...'
                : unsyncedGearCount > 0
                ? `Push ${unsyncedGearCount} Local to Stripe`
                : 'Push All to Stripe'}
            </span>
          </button>

          <button
            type="button"
            disabled={syncingStripe || pushingToStripe || syncingEntireStore}
            onClick={handlePullFromStripe}
            className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold uppercase tracking-wider rounded-xl border border-zinc-700 flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-emerald-400 ${syncingStripe ? 'animate-spin' : ''}`} />
            <span>{syncingStripe ? 'Pulling...' : 'Pull Gear from Stripe'}</span>
          </button>

          <button
            type="button"
            disabled={syncingStripe || pushingToStripe || syncingEntireStore}
            onClick={handleSyncEntireStore}
            className="px-4 py-2.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold uppercase tracking-wider rounded-xl border border-emerald-500/40 flex items-center gap-2 transition-colors disabled:opacity-50 whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 text-emerald-400 ${syncingEntireStore ? 'animate-spin' : ''}`} />
            <span>{syncingEntireStore ? 'Syncing Store...' : 'Pull Full Store'}</span>
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/25 flex items-center gap-2 transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add Gear Item</span>
          </button>
        </div>
      </div>

      {/* Compact Stripe Connection Status Bar */}
      <div
        className={`px-4 py-2.5 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-3 ${
          stripeStatus.loading
            ? 'bg-zinc-900 border-zinc-800 text-zinc-400'
            : stripeStatus.stripeConfigured && stripeStatus.liveCheckOk === false
            ? 'bg-red-600/15 border-red-500/40 text-red-200'
            : stripeStatus.stripeConfigured
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
            : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`w-2 h-2 rounded-full ${
              stripeStatus.loading
                ? 'bg-zinc-500'
                : stripeStatus.stripeConfigured && stripeStatus.liveCheckOk === false
                ? 'bg-red-400'
                : stripeStatus.stripeConfigured
                ? 'bg-emerald-400'
                : 'bg-amber-400'
            }`}
          />
          {stripeStatus.loading ? (
            <span>Checking Stripe server secret status...</span>
          ) : stripeStatus.stripeConfigured && stripeStatus.liveCheckOk === false ? (
            <span>
              Stripe Server Key Rejected ({stripeStatus.stripeMode.toUpperCase()} Mode):{' '}
              {stripeStatus.error || 'Verify STRIPE_SECRET_KEY in App Settings -> Secrets.'}
            </span>
          ) : stripeStatus.stripeConfigured ? (
            <span>
              Stripe Server Key Connected ({stripeStatus.stripeMode.toUpperCase()} Mode) · Pulls merge safely without deleting local-only gear.
            </span>
          ) : (
            <span>
              Stripe Server Key Not Configured — add <code className="font-mono font-bold">STRIPE_SECRET_KEY</code> in App Settings &rarr; Secrets (match Live or Test mode with Settings &rarr; Integrations).
            </span>
          )}
        </div>
        <span className="text-[11px] font-mono text-zinc-300">
          {unsyncedGearCount > 0
            ? `${unsyncedGearCount} local item(s) waiting to push`
            : `${gearItems.length} item(s) linked`}
        </span>
      </div>

      {statusBanner && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-start gap-3 ${
            statusBanner.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
              : statusBanner.type === 'warning'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
              : 'bg-red-600/15 border-red-600/40 text-red-300'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <span>{statusBanner.text}</span>
        </div>
      )}

      {/* 5 Category Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-800 pb-3">
        {GEAR_TABS.map((tab) => {
          const count = gearItems.filter((g) => g.category === tab.id).length;
          const isActive = activeCategoryTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveCategoryTab(tab.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all flex items-center gap-2 border ${
                isActive
                  ? 'bg-red-600 text-white border-red-500 shadow-lg shadow-red-600/20'
                  : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white hover:border-zinc-700'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded ${
                  isActive ? 'bg-black/25 text-white' : 'bg-zinc-950 text-zinc-500'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Compact Thumbnail Grid */}
      {itemsInActiveTab.length === 0 ? (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-12 text-center space-y-3">
          <ShoppingBag className="w-8 h-8 text-zinc-600 mx-auto" />
          <div className="text-sm font-bold text-white">
            No {GEAR_TABS.find((t) => t.id === activeCategoryTab)?.label} items yet
          </div>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            Add a new item under this category or pull existing products from Stripe.
          </p>
          <button
            type="button"
            onClick={openAddModal}
            className="mt-2 px-4 py-2 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Item</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {itemsInActiveTab.map((item) => {
            const isHidden = item.isActive === false;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setConfirmDeleteId(null);
                  setSelectedItemId(item.id);
                }}
                className={`group text-left bg-zinc-900 border rounded-2xl p-3 flex flex-col gap-3 transition-all hover:-translate-y-0.5 hover:border-zinc-600 ${
                  isHidden ? 'border-zinc-800/70 opacity-70' : 'border-zinc-800'
                }`}
              >
                <div className="relative">
                  <ProductThumbnail
                    imageUrl={item.imageUrl}
                    name={item.name}
                    category={item.category}
                    className="w-full aspect-square rounded-xl"
                  />
                  {isHidden && (
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-zinc-950/90 border border-zinc-700 text-[10px] font-bold uppercase text-zinc-300 flex items-center gap-1">
                      <EyeOff className="w-3 h-3" />
                      Hidden
                    </span>
                  )}
                </div>

                <div className="space-y-1 px-0.5">
                  <div className="text-xs font-bold text-white line-clamp-2 leading-snug">
                    {item.name}
                  </div>
                  <div className="text-xs font-mono font-bold tabular-nums text-emerald-400">
                    ${Number(item.price).toFixed(2)}
                  </div>
                  <div
                    className={`text-[10px] font-mono truncate ${
                      isRealStripeProductId(item.stripeProductId) &&
                      isRealStripePriceId(item.stripePriceId)
                        ? 'text-zinc-400'
                        : 'text-amber-400'
                    }`}
                    title={item.stripeProductId || 'Local only (not pushed to Stripe)'}
                  >
                    {isRealStripeProductId(item.stripeProductId) &&
                    isRealStripePriceId(item.stripePriceId)
                      ? item.stripeProductId
                      : 'Local only (needs Push)'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ITEM DETAILS POPUP MODAL */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-xl w-full p-6 relative shadow-2xl my-8 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                setSelectedItemId(null);
                setConfirmDeleteId(null);
              }}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
              aria-label="Close item details"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col sm:flex-row gap-5">
              <div className="w-full sm:w-44 shrink-0 space-y-2">
                <ProductThumbnail
                  imageUrl={selectedItem.imageUrl}
                  name={selectedItem.name}
                  category={selectedItem.category}
                  className="w-full aspect-square rounded-xl"
                />
                <div className="flex items-center gap-1.5">
                  <label
                    className={`flex-1 px-2.5 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[11px] font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      uploadingQuickThumb ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  >
                    <Upload className="w-3 h-3 text-emerald-400 shrink-0" />
                    <span>
                      {uploadingQuickThumb
                        ? 'Saving...'
                        : selectedItem.imageUrl
                        ? 'Change Image'
                        : 'Add Image'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingQuickThumb}
                      onChange={(e) => handleQuickThumbnailUpload(selectedItem, e)}
                      className="hidden"
                    />
                  </label>
                  {selectedItem.imageUrl && (
                    <button
                      type="button"
                      disabled={uploadingQuickThumb}
                      onClick={() => handleQuickThumbnailRemove(selectedItem)}
                      className="p-1.5 rounded-lg bg-zinc-950 hover:bg-red-600/20 border border-zinc-800 text-zinc-400 hover:text-red-400 disabled:opacity-50"
                      title="Remove thumbnail image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 min-w-0 space-y-3 pr-6">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[10px] font-mono uppercase text-amber-400">
                    {selectedItem.category}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      selectedItem.isActive === false
                        ? 'bg-zinc-800 text-zinc-400'
                        : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    }`}
                  >
                    {selectedItem.isActive === false ? 'Hidden from Store' : 'Live in Store'}
                  </span>
                </div>

                <h3 className="text-lg font-black text-white leading-tight">
                  {selectedItem.name}
                </h3>

                <div className="flex items-baseline gap-4">
                  <span className="text-2xl font-black font-mono tabular-nums text-emerald-400">
                    ${Number(selectedItem.price).toFixed(2)}
                  </span>
                  <span className="text-xs font-mono text-zinc-400 tabular-nums">
                    Stock: {selectedItem.stock}
                  </span>
                </div>

                {selectedItem.description ? (
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {selectedItem.description}
                  </p>
                ) : (
                  <p className="text-xs text-zinc-500 italic">No description added yet.</p>
                )}
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-zinc-800 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                  <div className="text-[10px] font-mono uppercase text-zinc-500 mb-1.5">
                    Colors
                  </div>
                  {selectedItem.colors && selectedItem.colors.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedItem.colors.map((c) => (
                        <span
                          key={c}
                          className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-200"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-zinc-500 italic text-[11px]">None configured</span>
                  )}
                </div>

                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                  <div className="text-[10px] font-mono uppercase text-zinc-500 mb-1.5">
                    Sizes
                  </div>
                  {selectedItem.sizes && selectedItem.sizes.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {selectedItem.sizes.map((s) => (
                        <span
                          key={s}
                          className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-zinc-200"
                        >
                          {s}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="text-zinc-500 italic text-[11px]">None configured</span>
                  )}
                </div>
              </div>

              {selectedItem.variantOptions && selectedItem.variantOptions.length > 0 && (
                <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-3">
                  <div className="text-[10px] font-mono uppercase text-zinc-500 mb-1.5">
                    Stripe Price / Variant Options ({selectedItem.variantOptions.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedItem.variantOptions.map((v) => (
                      <span
                        key={v.id}
                        className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[11px] font-mono text-emerald-300"
                      >
                        {v.label} · ${Number(v.price).toFixed(2)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="text-[11px] font-mono text-zinc-500 bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 truncate">
                Stripe IDs: {selectedItem.stripeProductId || 'Local'}{' '}
                {selectedItem.stripePriceId ? `· ${selectedItem.stripePriceId}` : ''}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="mt-5 pt-4 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(selectedItem)}
                  className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Item &amp; Stripe Price</span>
                </button>

                <button
                  type="button"
                  disabled={togglingVisibilityId === selectedItem.id}
                  onClick={() => handleToggleStoreVisibility(selectedItem)}
                  className="px-4 py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border border-zinc-700 disabled:opacity-50"
                >
                  {selectedItem.isActive === false ? (
                    <>
                      <Eye className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Show in Store</span>
                    </>
                  ) : (
                    <>
                      <EyeOff className="w-3.5 h-3.5 text-amber-400" />
                      <span>Hide from Store</span>
                    </>
                  )}
                </button>
              </div>

              {confirmDeleteId === selectedItem.id ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onDeleteGearItem(selectedItem.id);
                      setSelectedItemId(null);
                      setConfirmDeleteId(null);
                    }}
                    className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-bold uppercase"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-3 py-2 rounded-xl bg-zinc-800 text-zinc-300 text-xs font-bold"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(selectedItem.id)}
                  className="p-2.5 rounded-xl bg-zinc-950 hover:bg-red-600/20 border border-zinc-800 text-zinc-400 hover:text-red-400"
                  title="Delete item"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADD / EDIT GEAR FORM MODAL */}
      {formModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-2xl w-full p-6 relative shadow-2xl my-8 max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setFormModalOpen(false)}
              className="absolute right-4 top-4 p-2 rounded-xl bg-zinc-800 text-zinc-400 hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-5">
              <h3 className="text-xl font-black uppercase tracking-wide text-white">
                {editingItem ? 'Edit Gear Item & Sync Stripe' : 'Add Gear Item & Post to Stripe'}
              </h3>
              <p className="text-xs text-zinc-400 mt-1">
                Upload a product image, adjust details or price, configure sizes &amp; colors, and save directly to Stripe and the Customer Gear Store.
              </p>
            </div>

            <form onSubmit={handleSaveGearModal} className="space-y-5">
              {/* Image Upload & Preview Section */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 flex flex-col sm:flex-row items-center gap-4">
                <div className="w-28 h-28 shrink-0">
                  <ProductThumbnail
                    imageUrl={clearImageFlag ? '' : itemImageUrl}
                    name={itemName || 'Preview'}
                    category={itemCategory}
                    className="w-28 h-28 rounded-xl"
                  />
                </div>
                <div className="flex-1 w-full space-y-2.5">
                  <div className="text-xs font-black uppercase tracking-wider text-white flex items-center gap-1.5">
                    <ImagePlus className="w-4 h-4 text-red-400" />
                    <span>Product Image (Saves to Stripe &amp; App)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3.5 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1.5 border border-zinc-700">
                      <Upload className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Upload Image</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageFileSelect}
                        className="hidden"
                      />
                    </label>
                    {(itemImageUrl || uploadedImageDataUrl) && !clearImageFlag && (
                      <button
                        type="button"
                        onClick={() => {
                          setItemImageUrl('');
                          setUploadedImageDataUrl('');
                          setClearImageFlag(true);
                        }}
                        className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-red-600/20 text-zinc-400 hover:text-red-400 text-xs font-bold border border-zinc-800"
                      >
                        Remove Image
                      </button>
                    )}
                  </div>
                  <input
                    type="url"
                    placeholder="Or paste public https:// image URL..."
                    value={itemImageUrl.startsWith('data:') ? '' : itemImageUrl}
                    onChange={(e) => {
                      setUploadedImageDataUrl('');
                      setClearImageFlag(false);
                      setItemImageUrl(e.target.value);
                    }}
                    className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Item Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. WTX Competition Gi"
                    value={itemName}
                    onChange={(e) => setItemName(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Category Tab
                  </label>
                  <select
                    value={itemCategory}
                    onChange={(e) => setItemCategory(e.target.value as GearCategory)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-red-600"
                  >
                    {GEAR_TABS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Price (USD) *
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm font-mono font-bold tabular-nums text-emerald-400 focus:outline-none focus:border-red-600"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                    Inventory Stock
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={itemStock}
                    onChange={(e) => setItemStock(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums text-white focus:outline-none focus:border-red-600"
                  />
                </div>

                <div className="flex items-end">
                  <label className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between cursor-pointer">
                    <span className="text-xs font-bold text-zinc-300">Visible in Store</span>
                    <input
                      type="checkbox"
                      checked={itemIsActive}
                      onChange={(e) => setItemIsActive(e.target.checked)}
                      className="w-4 h-4 accent-red-600"
                    />
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-300 mb-1.5">
                  Item Description
                </label>
                <textarea
                  rows={2}
                  placeholder="Material, fit notes, fabric weight..."
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-red-600 resize-none"
                />
              </div>

              {/* Colors Editor */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-black uppercase tracking-wider text-white">
                  Available Colors ({itemColors.length})
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {COLOR_PRESETS.map((c) => {
                    const active = itemColors.some((x) => x.toLowerCase() === c.toLowerCase());
                    return (
                      <button
                        key={c}
                        type="button"
                        onClick={() => toggleColor(c)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-red-600 text-white border-red-500'
                            : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {c}
                      </button>
                    );
                  })}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Custom color name..."
                    value={customColorInput}
                    onChange={(e) => setCustomColorInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomColor();
                      }
                    }}
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                  <button
                    type="button"
                    onClick={addCustomColor}
                    className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-lg"
                  >
                    Add Color
                  </button>
                </div>

                {itemColors.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {itemColors.map((c) => (
                      <span
                        key={c}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white"
                      >
                        <Tag className="w-3 h-3 text-red-400" />
                        <span>{c}</span>
                        <button
                          type="button"
                          onClick={() => toggleColor(c)}
                          className="text-zinc-400 hover:text-red-400"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Sizes Editor */}
              <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-white">
                    Available Sizes ({itemSizes.length})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {SIZE_PRESET_GROUPS.map((grp) => (
                      <button
                        key={grp.label}
                        type="button"
                        onClick={() => setItemSizes([...grp.sizes])}
                        className="px-2 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] font-mono text-zinc-300"
                      >
                        Use {grp.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add custom size (e.g. A2H, 3XL)..."
                    value={customSizeInput}
                    onChange={(e) => setCustomSizeInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        addCustomSize();
                      }
                    }}
                    className="flex-1 bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white focus:outline-none focus:border-red-600"
                  />
                  <button
                    type="button"
                    onClick={addCustomSize}
                    className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-lg"
                  >
                    Add Size
                  </button>
                </div>

                {itemSizes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {itemSizes.map((s) => (
                      <span
                        key={s}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-700 text-xs font-mono text-white"
                      >
                        <span>{s}</span>
                        <button
                          type="button"
                          onClick={() => toggleSize(s)}
                          className="text-zinc-400 hover:text-red-400"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setFormModalOpen(false)}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="px-6 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg shadow-red-600/30 disabled:opacity-50"
                >
                  {savingItem ? 'Saving & Syncing Stripe...' : 'Save Gear & Sync Stripe'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
