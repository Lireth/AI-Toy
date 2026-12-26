import { useCallback } from 'react';
import { useToast } from '../components/ui/Toast';
import { useAppStore } from '../stores/useAppStore';

/** 显示带“撤销”动作的提示，点击后恢复到对应历史快照 */
export function useUndoSnapshotToast() {
  const { toast } = useToast();
  return useCallback(
    (message: string, snapshotId: string | null) => {
      toast(
        message,
        'success',
        snapshotId
          ? {
              label: '撤销',
              onClick: () => {
                const ok = useAppStore.getState().restoreSnapshot(snapshotId);
                toast(
                  ok ? '已撤销，恢复到操作前状态' : '撤销失败：快照不存在或数据校验未通过',
                  ok ? 'success' : 'error',
                );
              },
            }
          : undefined,
      );
    },
    [toast],
  );
}
