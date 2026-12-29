import { connection } from 'next/server';
import { Suspense } from 'react';
import { LiveApproveHarness } from './LiveApproveHarness';

// Dev-only: the Ejecutar card in the Live chat, clicked through on invented data (Por aprobar →
// Aplicando… → Aplicado en Meta → Deshacer → Deshecho), for the owner's demo of "Aprobar aplica
// el cambio". `page.dev.tsx` is a page extension only when NODE_ENV is development
// (next.config.ts), so a production build never discovers this route.

async function Harness() {
  await connection();
  return <LiveApproveHarness />;
}

export default function LiveApprovePage() {
  return (
    <Suspense fallback={null}>
      <Harness />
    </Suspense>
  );
}
