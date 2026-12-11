import React, { useState } from 'react';
import { Download, Flame, Share, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { sanitizeSafeImageUrl } from '../services/firestoreSheets';

interface PWAInstallButtonProps {
  menuLogoUrl?: string;
  shortName?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  menuLogoUrl = '',
  shortName = 'WTXC',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const safeLogo = sanitizeSafeImageUrl(menuLogoUrl);
  const displayShortName = (shortName || 'WTXC').trim().slice(0, 12) || 'WTXC';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors shadow-sm"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 text-xs font-bold transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-red-400" />
          <span className="hidden sm:inline">Add to Home</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-5 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-black uppercase tracking-wide text-white">
                    Add {displayShortName} to Home Screen
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Save the portal with your academy icon on iPhone or iPad.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg bg-zinc-950 text-zinc-400 hover:text-white border border-zinc-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-col items-center py-2 gap-1.5">
                <div className="w-16 h-16 rounded-2xl bg-zinc-950 border border-zinc-700 flex items-center justify-center overflow-hidden shadow-lg">
                  {safeLogo ? (
                    <img
                      src={safeLogo}
                      alt={displayShortName}
                      className="w-full h-full object-contain p-1.5"
                    />
                  ) : (
                    <Flame className="w-8 h-8 text-red-500" />
                  )}
                </div>
                <span className="text-xs font-bold text-white">{displayShortName}</span>
              </div>

              <ol className="space-y-2.5 text-xs text-zinc-300 bg-zinc-950 border border-zinc-800 rounded-xl p-4">
                <li className="flex items-start gap-2">
                  <span className="font-black text-red-400">1.</span>
                  <span>
                    Tap the <strong className="text-white inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 inline" /> Share</strong> button in Safari&apos;s toolbar.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-black text-red-400">2.</span>
                  <span>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="font-black text-red-400">3.</span>
                  <span>
                    Confirm the name <strong className="text-white">{displayShortName}</strong> and tap <strong className="text-white">Add</strong>.
                  </span>
                </li>
              </ol>

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-black uppercase tracking-wider transition-colors"
              >
                Got It
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-500/95 px-3.5 py-2 text-xs font-bold text-zinc-950 shadow-lg">
      <WifiOff className="w-3.5 h-3.5" />
      <span>Offline Mode — Cached data in use</span>
    </div>
  );
};
