import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/usePWAInstall';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-16 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-[#3B82F6]/45 bg-[#151821]/95 px-3 py-2 text-xs font-medium text-[#60A5FA] shadow-xl backdrop-blur-md">
      <WifiOff className="h-3.5 w-3.5" />
      <span>Offline mode — studio, mastering & WAV export remain active.</span>
    </div>
  );
};
