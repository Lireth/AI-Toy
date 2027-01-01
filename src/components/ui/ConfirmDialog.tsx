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
  danger?: boolean;
  children?: ReactNode;
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmText = '确认删除',
  danger = true,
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
          <button type="button" className="nb-btn" onClick={onClose}>取消</button>
          <button type="button" className={danger ? 'nb-btn-danger' : 'nb-btn-accent'} onClick={onConfirm}>
            {confirmText}
          </button>
        </>
      }
    >
      <div className="flex gap-3.5">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-card ${danger ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent'}`}>
          <AlertTriangle className="h-5 w-5" />
        </div>
        <p className="pt-1 text-sm font-medium leading-relaxed text-ink">{description}</p>
      </div>
      {children && <div className="mt-4">{children}</div>}
    </Modal>
  );
}
