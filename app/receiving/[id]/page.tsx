'use client';

import { use } from 'react';
import PicShell from '@/components/receiving/PicShell';
import ReceivingDetailLoader from '@/components/receiving/ReceivingDetailLoader';

export default function PicReceivingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <PicShell>
      {() => (
        <ReceivingDetailLoader
          apiUrl={`/api/receiving/${id}`}
          itemsUrl="/api/receiving/items"
          backHref="/receiving/history"
          backLabel="Kembali ke Barang Masuk"
          editHint="Koreksi hanya bisa dilakukan di hari yang sama. Hubungi Warehouse bila ada data yang perlu diperbaiki."
        />
      )}
    </PicShell>
  );
}
