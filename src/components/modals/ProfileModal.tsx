import { useState } from 'react';
import { Check, Download, Upload } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useAppStore } from '../../stores/useAppStore';
import { useToast } from '../ui/Toast';
import { AVATAR_EMOJIS } from '../../constants';
import { serializeExport } from '../../services/storage';
import { cn } from '../../utils';

export function ProfileModal({ onClose, onImportClick }: { onClose: () => void; onImportClick: () => void }) {
  const settings = useAppStore((s) => s.data.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const { toast } = useToast();
  const [nickname, setNickname] = useState(settings.nickname);
  const [avatarEmoji, setAvatarEmoji] = useState(settings.avatarEmoji);

  const exportData = () => {
    const data = useAppStore.getState().data;
    const blob = new Blob([serializeExport(data)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-toy-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast('JSON 备份已导出');
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="个人档案与数据"
      subtitle="个性化你的工作台署名（所有数据仅保存在本地浏览器）"
      eyebrow="PROFILE & BACKUP"
      accentColor="#A8DDB5"
      maxWidth="max-w-md"
      footer={
        <>
          <button type="button" className="nb-btn" onClick={onClose}>关闭</button>
          <button
            type="button"
            className="nb-btn-dark"
            onClick={() => {
              updateSettings({ nickname: nickname.trim() || '数字收藏家', avatarEmoji });
              toast('个人资料已更新');
              onClose();
            }}
          >
            <Check className="h-4 w-4" />保存资料
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label htmlFor="nickname" className="nb-label">你的昵称</label>
          <input id="nickname" className="nb-input" maxLength={20} value={nickname} onChange={(e) => setNickname(e.target.value)} />
        </div>
        <div>
          <p className="nb-label">选择头像符号</p>
          <div className="grid grid-cols-6 gap-2">
            {AVATAR_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => setAvatarEmoji(emoji)}
                className={cn('flex h-11 items-center justify-center rounded-xl border-2 border-line text-xl transition', avatarEmoji === emoji ? 'bg-lemon shadow-hard-sm' : 'bg-surface hover:bg-surfaceAlt')}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
        <div className="rounded-xl border-2 border-dashed border-line p-3.5">
          <p className="text-xs font-black text-ink">本地数据安全</p>
          <p className="mt-1 text-xs leading-relaxed text-muted">定期导出 JSON 备份，避免清理浏览器缓存导致数据丢失。</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="nb-btn text-xs" onClick={exportData}><Download className="h-3.5 w-3.5" />导出备份</button>
            <button type="button" className="nb-btn text-xs" onClick={() => { onClose(); onImportClick(); }}><Upload className="h-3.5 w-3.5" />导入备份</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
