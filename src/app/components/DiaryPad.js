'use client';

import { useState, useEffect, useRef } from 'react';
import { saveDiaryNote } from '@/actions/diary';
import { PenLine, Loader2, Check } from 'lucide-react';

export default function DiaryPad({ initialNote = '' }) {
  const [note, setNote] = useState(initialNote);
  const [saveStatus, setSaveStatus] = useState('idle'); // idle | typing | saving | saved
  const saveTimeoutRef = useRef(null);
  const isFirstRender = useRef(true);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    if (note === initialNote) return;

    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(async () => {
      setSaveStatus('saving');
      const result = await saveDiaryNote(note);
      if (result?.success) {
        setSaveStatus('saved');
        setTimeout(() => setSaveStatus('idle'), 2800);
      } else {
        setSaveStatus('idle');
      }
    }, 1500);

    return () => clearTimeout(saveTimeoutRef.current);
  }, [note, initialNote]);

  return (
    <div className="rounded-2xl surface-card overflow-hidden flex flex-col">
      <div className="px-4 py-3 border-b border-[var(--erp-border)] bg-[var(--erp-surface-subtle)]/60 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[var(--erp-text-primary)]">
          <div className="w-7 h-7 rounded-lg bg-[var(--erp-warning-soft)] border border-[var(--erp-warning-border)] text-[var(--erp-warning)] flex items-center justify-center">
            <PenLine size={14} />
          </div>
          <h3 className="font-semibold text-[13.5px] m-0">Daily Rough Notes</h3>
        </div>

        <div className="text-[11px] font-medium text-[var(--erp-text-muted)]">
          {saveStatus === 'saving' && (
            <span className="inline-flex items-center gap-1 text-[var(--erp-accent)]">
              <Loader2 size={12} className="animate-spin" /> Saving...
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="inline-flex items-center gap-1 text-[var(--erp-success)]">
              <Check size={13} /> Saved
            </span>
          )}
          {saveStatus === 'typing' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
              Unsaved changes
            </span>
          )}
          {saveStatus === 'idle' && <span>Auto-saves</span>}
        </div>
      </div>

      <textarea
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setSaveStatus('typing');
        }}
        placeholder="Jot down rough expenses during the day (e.g. 'Tea 50', 'Petrol 200'). Clear once entered as official payments."
        className="w-full bg-transparent p-4 min-h-[110px] sm:min-h-[130px] text-[13.5px] text-[var(--erp-text-primary)] placeholder:text-[var(--erp-text-muted)] focus:outline-none resize-y leading-relaxed !border-0"
        style={{ scrollbarWidth: 'thin' }}
      />
    </div>
  );
}
