'use client';

import Link from 'next/link';
import { ChevronRight, Camera } from 'lucide-react';
import { PackNote, StatusPill } from '@/components/receiving/ReceivingUI';
import { formatDateShort, formatTime } from '@/lib/utils/format';
import { formatQty } from '@/lib/receiving/shared';
import type { Receiving } from '@/types';

/** Card list of transactions; each card opens `${hrefBase}/${id}`. */
export default function ReceivingList({ rows, hrefBase, showPic = false }: { rows: Receiving[]; hrefBase: string; showPic?: boolean }) {
  return (
    <div className="space-y-3">
      {rows.map((r) => {
        const lines = r.receiving_lines ?? [];
        const shown = lines.slice(0, 3);
        return (
          <Link key={r.id} href={`${hrefBase}/${r.id}`} className="block">
            <div className={`bg-white rounded-2xl border border-gray-100 shadow-sm p-4 hover:border-primary-200 hover:shadow-md transition-all group ${r.status === 'void' ? 'opacity-70' : ''}`}>
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-primary-700 text-sm">{r.receipt_code}</span>
                    <span className="text-gray-300">·</span>
                    <span className="text-xs text-gray-500">{formatDateShort(r.received_at)} {formatTime(r.received_at)}</span>
                    <StatusPill r={r} />
                  </div>
                  {showPic && <p className="text-xs text-gray-500 mt-0.5">PIC {r.pic_name}</p>}
                  <ul className={`mt-1.5 text-sm text-gray-800 space-y-0.5 ${r.status === 'void' ? 'line-through' : ''}`}>
                    {shown.map((l) => (
                      <li key={l.id} className="truncate">
                        {l.item_name} — <span className="font-semibold tabular-nums">{formatQty(l.qty)}</span> {l.unit}<PackNote qty={l.qty} item={l} />
                      </li>
                    ))}
                    {lines.length > shown.length && <li className="text-xs text-gray-400">+{lines.length - shown.length} barang lain</li>}
                  </ul>
                  {(r.receiving_photos?.length ?? 0) > 0 && (
                    <p className="mt-1 text-[11px] text-gray-400 inline-flex items-center gap-1"><Camera className="h-3 w-3" />{r.receiving_photos!.length} foto</p>
                  )}
                </div>
                <ChevronRight className="h-4 w-4 text-gray-300 group-hover:text-primary-500 self-center flex-shrink-0" />
              </div>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
