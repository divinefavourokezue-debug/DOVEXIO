import React, { useState } from 'react';
import { AudioLines } from 'lucide-react';

interface StemlineLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-7 w-7 rounded-lg',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-12 w-12 rounded-2xl',
};

export const StemlineLogo: React.FC<StemlineLogoProps> = ({ size = 'md', className = '' }) => {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden border border-[#3E475C]/80 bg-gradient-to-b from-[#171C2A] to-[#080A10] p-0.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_14px_rgba(37,99,235,0.22)] ${SIZE_CLASSES[size]} ${className}`}
    >
      {imgError ? (
        <div className="flex h-full w-full items-center justify-center rounded-lg bg-gradient-to-br from-[#EF4444] to-[#2563EB] text-white">
          <AudioLines className="h-4 w-4" />
        </div>
      ) : (
        <img
          src="/assets/emblem.webp"
          alt="DOVEXIO BY D.VORTEXX logo"
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-contain"
        />
      )}
    </div>
  );
};
