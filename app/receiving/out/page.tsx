'use client';

import PicShell from '@/components/receiving/PicShell';
import OutList from '@/components/receiving/OutList';

export default function PicOutPage() {
  return <PicShell>{() => <OutList view="out" />}</PicShell>;
}
