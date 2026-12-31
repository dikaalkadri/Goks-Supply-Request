'use client';

import PicShell from '@/components/receiving/PicShell';
import OutList from '@/components/receiving/OutList';

export default function PicRejectPage() {
  return <PicShell>{() => <OutList view="reject" />}</PicShell>;
}
