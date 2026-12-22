import type { ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  description: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  disabled?: boolean;
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = '确认删除',
  cancelText = '取消',
  danger = true,
  disabled = false,
  children,
}: ConfirmDialogProps) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      maxWidth="max-w-md"
      footer={
        <>
          <button type="button" className="nb-btn" onClick={onClose}>{cancelText}</button>
          <button type="button" className={danger ? 'nb-btn-danger' : 'nb-btn-accent'} onClick={onConfirm} disabled={disabled}>
            {confirmText}
          </button>
        </>
      }
    >
      <div className="flex gap-3.5">
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-[#171717] ${danger ? 'bg-coral text-[#171717]' : 'bg-lemon text-[#171717]'}`}>
          <AlertTriangle className="h-6 w-6 stroke-[2.5]" />
        </div>
        <p className="pt-0.5 text-sm font-medium leading-relaxed text-ink">{description}</p>
      </div>
      {children && <div className="mt-4">{children}</div>}
    </Modal>
  );
}
