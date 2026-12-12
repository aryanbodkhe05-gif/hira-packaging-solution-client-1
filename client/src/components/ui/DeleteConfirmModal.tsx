import { useState } from 'react';
import { Trash2, AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

// Soft-delete confirmation. `typed` requires the user to type DELETE (used for the
// owner-only "Delete All" so a whole view can't be wiped by a stray click).
export function DeleteConfirmModal({ count, noun, typed, danger, title, onConfirm, onClose }: {
  count: number; noun: string; typed?: boolean; danger?: string; title?: string;
  onConfirm: () => void; onClose: () => void;
}) {
  const [text, setText] = useState('');
  const ok = !typed || text.trim().toUpperCase() === 'DELETE';
  return (
    <Modal open onClose={onClose} title={title ?? `Delete ${count} ${noun}${count === 1 ? '' : 's'}?`} size="sm">
      <div className="space-y-4">
        <p className="text-sm text-white/85">
          {danger ?? `${count} ${noun}${count === 1 ? '' : 's'} will move to the Recycle Bin.`} You can restore {count === 1 ? 'it' : 'them'} from there — nothing is permanently removed.
        </p>
        <p className="text-[11px] text-muted flex items-start gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-px" /> Items already consumed in a job card are kept (skipped) so costing never breaks.
        </p>
        {typed && (
          <div>
            <label className="label">Type <span className="font-mono text-red-300">DELETE</span> to confirm</label>
            <input className="input-field font-mono" value={text} onChange={(e) => setText(e.target.value)} placeholder="DELETE" autoFocus />
          </div>
        )}
        <div className="flex gap-3">
          <button onClick={onClose} className="btn-secondary flex-1 justify-center">Cancel</button>
          <button onClick={() => { if (ok) { onConfirm(); onClose(); } }} disabled={!ok}
            className="flex-1 justify-center inline-flex items-center gap-1.5 py-2 px-3 rounded-lg text-sm font-medium bg-red-500/80 hover:bg-red-500 text-white disabled:opacity-40 disabled:cursor-not-allowed">
            <Trash2 className="w-4 h-4" /> Delete
          </button>
        </div>
      </div>
    </Modal>
  );
}
