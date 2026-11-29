import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import type { ChatCouncilorItem } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { VerifiedBadge } from '../../VerifiedBadge';

export function NewChatModal({
  open,
  myUid,
  onSelectCouncilor,
  onClose,
}: {
  open: boolean;
  myUid: string;
  onSelectCouncilor: (targetUid: string) => Promise<void>;
  onClose: () => void;
}) {
  const [query, setQuery] = useState('');
  const [councilors, setCouncilors] = useState<ChatCouncilorItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [creatingUid, setCreatingUid] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    apiRequest<{ councilors: ChatCouncilorItem[] }>('/api/chat/councilors', { skipRefresh: true })
      .then((res) => {
        if (active) setCouncilors((res.councilors || []).filter((c) => c.uid !== myUid));
      })
      .catch(() => {
        if (active) setCouncilors([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, myUid]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return councilors;
    return councilors.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.roleLabel.toLowerCase().includes(q) ||
        c.commissionName.toLowerCase().includes(q)
    );
  }, [councilors, query]);

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Nuevo mensaje directo"
      subtitle="Conversación privada 1 a 1 entre consejeros activos"
      maxWidthClass="sm:max-w-md"
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-[var(--cmj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar consejero por nombre, cargo o comisión..."
            className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        <div className="max-h-[55vh] overflow-y-auto space-y-1">
          {loading ? (
            <div className="py-10 flex justify-center">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-xs text-[var(--cmj-text-muted)]">
              No se encontraron consejeros activos con ese criterio.
            </p>
          ) : (
            filtered.map((c) => (
              <button
                key={c.uid}
                type="button"
                disabled={creatingUid === c.uid}
                onClick={async () => {
                  setCreatingUid(c.uid);
                  try {
                    await onSelectCouncilor(c.uid);
                    onClose();
                  } finally {
                    setCreatingUid(null);
                  }
                }}
                className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-[var(--cmj-surface-muted)] cursor-pointer disabled:opacity-60"
              >
                <AvatarBadge
                  name={c.fullName}
                  photoUrl={c.photoUrl}
                  thumbUrl={c.thumbUrl}
                  accentColor={c.accentColor}
                  statusIndicator={c.online ? 'active' : 'inactive'}
                  size="sm"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold flex items-center gap-1 truncate">
                    <span className="truncate">{c.fullName}</span>
                    {c.verificado && <VerifiedBadge size="xs" />}
                  </p>
                  <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                    {c.roleLabel} · {c.commissionName}
                  </p>
                </div>
                {creatingUid === c.uid && <Loader2 className="h-4 w-4 animate-spin text-emerald-600 shrink-0" />}
              </button>
            ))
          )}
        </div>
      </div>
    </ResponsiveModal>
  );
}
