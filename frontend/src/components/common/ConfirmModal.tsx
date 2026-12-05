import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'accent' | 'warning' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'accent',
  onConfirm,
  onCancel,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const confirmCls =
    tone === 'danger'
      ? 'bg-[#EF4444] hover:bg-[#DC2626] text-white'
      : tone === 'warning'
        ? 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0B1018]'
        : 'bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B1018]';

  return (
    <dialog
      ref={dialogRef}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onCancel();
      }}
      className="m-auto w-full max-w-md rounded-lg border border-[#223044] bg-[#121A26] p-0 text-[#E6EDF7] shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-[#223044] px-5 py-3.5">
        <h3 className="text-sm font-semibold">{title}</h3>
        <button
          type="button"
          onClick={onCancel}
          className="rounded p-1 text-[#8A9AB0] hover:bg-[#223044]/50 hover:text-[#E6EDF7]"
          aria-label="Close dialog"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="px-5 py-4 text-sm text-[#8A9AB0] leading-relaxed">{description}</div>
      <div className="flex justify-end gap-2 border-t border-[#223044] px-5 py-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded border border-[#223044] bg-[#0B1018] px-3.5 py-1.5 text-xs font-medium text-[#E6EDF7] hover:bg-[#1a2536]"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`rounded px-3.5 py-1.5 text-xs font-semibold ${confirmCls}`}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
};
