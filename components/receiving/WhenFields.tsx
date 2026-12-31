'use client';

import { useEffect, useState } from 'react';
import { CalendarDays, Clock, UserRound, Pencil } from 'lucide-react';
import { RECEIVING_MAX_BACKDATE_DAYS } from '@/lib/receiving/shared';

function useClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const t = setInterval(tick, 15_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Date, time and PIC name: automatic (now) unless the PIC picks an earlier date. */
export default function WhenFields({
  date,
  time,
  onChange,
  picName,
  disabled,
}: {
  /** YYYY-MM-DD, empty = use the current time */
  date: string;
  /** HH:MM (WIB) */
  time: string;
  onChange: (date: string, time: string) => void;
  picName: string;
  disabled?: boolean;
}) {
  const now = useClock();
  const dateStr = now?.toLocaleDateString('id-ID', { timeZone: 'Asia/Jakarta', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) ?? '…';
  const timeStr = now?.toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' }) ?? '…';
  // WIB "YYYY-MM-DD" / "HH:MM" for the date & time inputs
  const wib = (d: Date) => new Date(d.getTime() + 7 * 3_600_000).toISOString();
  const todayStr = now ? wib(now).slice(0, 10) : '';
  const nowTimeStr = now ? wib(now).slice(11, 16) : '';
  const minDate = now ? wib(new Date(now.getTime() - RECEIVING_MAX_BACKDATE_DAYS * 86_400_000)).slice(0, 10) : '';

  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
      <div className="flex items-center gap-2.5 bg-white rounded-xl border border-gray-100 px-3 py-2.5">
        <CalendarDays className="h-4 w-4 text-primary-600 flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <label htmlFor="when-date" className="text-[11px] text-gray-400">
            Tanggal <span className="text-gray-300">{date ? '(backdate)' : '(otomatis, bisa diubah)'}</span>
          </label>
          {date ? (
            <input
              id="when-date"
              type="date"
              value={date}
              min={minDate}
              max={todayStr}
              disabled={disabled}
              onChange={(e) => onChange(e.target.value, time)}
              className="block w-full text-sm font-semibold text-gray-900 bg-transparent focus:outline-none"
            />
          ) : (
            <button
              id="when-date"
              type="button"
              disabled={disabled}
              onClick={() => onChange(todayStr, nowTimeStr)}
              className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold text-gray-900 hover:text-primary-700"
              aria-label={`Tanggal ${dateStr}. Ubah untuk mencatat transaksi tanggal sebelumnya`}
            >
              <span className="truncate">{dateStr}</span>
              <span className="flex-shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-primary-600 bg-primary-50 rounded-md px-1.5 py-0.5">
                <Pencil className="h-3 w-3" /> Ubah
              </span>
            </button>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2.5 bg-white rounded-xl border border-gray-100 px-3 py-2.5">
        <Clock className="h-4 w-4 text-primary-600 flex-shrink-0" />
        <div className="min-w-0 flex-1">
          <label htmlFor="when-time" className="text-[11px] text-gray-400">
            Jam <span className="text-gray-300">{date ? '(WIB)' : '(otomatis)'}</span>
          </label>
          {date ? (
            <input
              id="when-time"
              type="time"
              value={time}
              disabled={disabled}
              onChange={(e) => onChange(date, e.target.value)}
              className="block w-full text-sm font-semibold text-gray-900 bg-transparent focus:outline-none"
            />
          ) : (
            <p className="text-sm font-semibold text-gray-900 truncate">{timeStr} WIB</p>
          )}
        </div>
        {date && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange('', '')}
            className="text-[11px] font-semibold text-primary-600 hover:underline flex-shrink-0"
          >
            Pakai sekarang
          </button>
        )}
      </div>
      <div className="flex items-center gap-2.5 bg-white rounded-xl border border-gray-100 px-3 py-2.5">
        <UserRound className="h-4 w-4 text-primary-600 flex-shrink-0" />
        <div className="min-w-0">
          <p className="text-[11px] text-gray-400">Nama PIC <span className="text-gray-300">(otomatis)</span></p>
          <p className="text-sm font-semibold text-gray-900 truncate">{picName}</p>
        </div>
      </div>
    </div>
  );
}
