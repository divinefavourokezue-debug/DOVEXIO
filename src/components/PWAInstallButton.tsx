import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#303542] bg-[#20242F] text-[#F1F3F9] hover:border-[#3B82F6] hover:text-[#60A5FA] transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-1.5 text-xs font-medium' : 'px-3.5 py-2 text-xs font-medium'
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#303542] bg-[#20242F] text-[#F1F3F9] hover:border-[#3B82F6] transition-colors whitespace-nowrap shrink-0 ${
            compact ? 'px-2.5 py-1.5 text-xs font-medium' : 'px-3.5 py-2 text-xs font-medium'
          }`}
        >
          <Download className="h-3.5 w-3.5" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-2xl border border-[#303542] bg-[#151821] p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <h3 className="font-display text-base font-semibold text-[#F1F3F9]">
                  Install DOVEXIO on iPhone or iPad
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="rounded-lg p-1 text-[#9299AB] hover:bg-[#20242F] hover:text-[#F1F3F9]"
                  aria-label="Close install instructions"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 space-y-3 text-sm text-[#9299AB]">
                <p className="flex items-center gap-2">
                  <span className="font-mono text-[#60A5FA]">1.</span>
                  <span>Tap the</span>
                  <Share className="inline h-4 w-4 text-[#F1F3F9]" />
                  <span>Share icon in Safari.</span>
                </p>
                <p className="flex items-center gap-2">
                  <span className="font-mono text-[#F87171]">2.</span>
                  <span>Choose Add to Home Screen for full-screen offline studio access.</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg studio-brand-gradient px-4 py-2 text-sm font-semibold text-white hover:brightness-110 transition-all"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
