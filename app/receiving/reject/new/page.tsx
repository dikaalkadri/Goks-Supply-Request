'use client';

import PicShell from '@/components/receiving/PicShell';
import OutForm from '@/components/receiving/OutForm';

export default function NewRejectPage() {
  return <PicShell>{(me) => <OutForm me={me} view="reject" />}</PicShell>;
}
