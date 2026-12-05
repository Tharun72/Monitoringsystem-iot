import React from 'react';
import { AlertOctagon, Database, Loader2, RefreshCw, WifiOff } from 'lucide-react';

interface StateOverlayProps {
  kind: 'loading' | 'empty' | 'error' | 'offline';
  title: string;
  message: string;
  onRetry?: () => void;
}

export const StateOverlay: React.FC<StateOverlayProps> = ({ kind, title, message, onRetry }) => {
  const Icon =
    kind === 'loading'
      ? Loader2
      : kind === 'error'
        ? AlertOctagon
        : kind === 'offline'
          ? WifiOff
          : Database;

  return (
    <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-[#223044] bg-[#0B1018]/60 px-4 py-8 text-center">
      <Icon
        className={`mb-2.5 h-7 w-7 ${
          kind === 'loading'
            ? 'animate-spin text-[#38BDF8]'
            : kind === 'error'
              ? 'text-[#EF4444]'
              : 'text-[#8A9AB0]'
        }`}
        aria-hidden="true"
      />
      <p className="text-sm font-medium text-[#E6EDF7]">{title}</p>
      <p className="mt-1 max-w-md text-xs text-[#8A9AB0]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex items-center gap-1.5 rounded border border-[#223044] bg-[#121A26] px-3 py-1.5 text-xs font-medium text-[#E6EDF7] hover:border-[#38BDF8]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
};
