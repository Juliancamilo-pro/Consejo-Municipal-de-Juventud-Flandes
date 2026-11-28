import React, { useEffect, useRef } from 'react';
import { CMJ_EMOJIS } from './cmjEmojis';

export function EmojiPicker({
  open,
  onSelect,
  onClose,
  title = 'Stickers y reacciones CMJ',
  align = 'left',
}: {
  open: boolean;
  onSelect: (emojiKey: string) => void;
  onClose: () => void;
  title?: string;
  align?: 'left' | 'right';
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-label={title}
      className={`absolute bottom-full mb-2 ${
        align === 'right' ? 'right-0' : 'left-0'
      } z-40 w-72 rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] p-3 shadow-xl`}
    >
      <p className="text-[11px] font-bold text-[var(--cmj-text-muted)] px-1 pb-2 border-b border-[var(--cmj-border)]">
        {title}
      </p>
      <div className="grid grid-cols-5 gap-1.5 pt-2">
        {CMJ_EMOJIS.map((emoji) => (
          <button
            key={emoji.key}
            type="button"
            title={emoji.label}
            aria-label={emoji.label}
            onClick={() => {
              onSelect(emoji.key);
              onClose();
            }}
            className="min-h-[44px] flex flex-col items-center justify-center rounded-xl hover:bg-[var(--cmj-surface-muted)] active:scale-95 transition-transform cursor-pointer p-1.5"
          >
            {emoji.render('h-7 w-7')}
          </button>
        ))}
      </div>
    </div>
  );
}
