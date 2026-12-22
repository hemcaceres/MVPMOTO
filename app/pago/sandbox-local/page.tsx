import Link from 'next/link';
import { notFound } from 'next/navigation';
import { isMpStubAllowed } from '@/integrations/mercadopago';
import { obtenerPagoCcParaSandboxLocal } from '@/modules/cuenta-corriente/queries';
import { obtenerEnvioParaSandboxLocal } from '@/modules/pagos/queries';
import { SandboxLocalClient } from './sandbox-local-client';

export const dynamic = 'force-dynamic';

export default async function SandboxLocalPage({
  searchParams,
}: {
  searchParams: Promise<{ envioId?: string; pagoCcId?: string }>;
}) {
  if (!isMpStubAllowed()) {
    notFound();
  }

  const { envioId, pagoCcId } = await searchParams;
  const ccId = typeof pagoCcId === 'string' ? pagoCcId.trim() : '';

  if (ccId) {
    const pagoCc = await obtenerPagoCcParaSandboxLocal(ccId);
    if (!pagoCc) {
      return (
        <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center gap-4 bg-surface-base px-4 py-8">
          <h1 className="text-[20px] font-bold text-ink-primary">No encontramos el pago</h1>
          <p className="text-sm text-ink-secondary">
            No pudimos cargar los datos del pago de cuenta corriente.
          </p>
          <Link
            href="/cliente/gasto"
            className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
          >
            Volver a Gasto
          </Link>
        </main>
      );
    }

    return <SandboxLocalClient pagoCc={pagoCc} />;
  }

  const id = typeof envioId === 'string' ? envioId.trim() : '';
  if (!id) {
    notFound();
  }

  const envio = await obtenerEnvioParaSandboxLocal(id);
  if (!envio) {
    return (
      <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center gap-4 bg-surface-base px-4 py-8">
        <h1 className="text-[20px] font-bold text-ink-primary">No encontramos el envío</h1>
        <p className="text-sm text-ink-secondary">
          No pudimos cargar los datos del pago para este envío.
        </p>
        <Link
          href="/cliente"
          className="flex min-h-[48px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
        >
          Volver al inicio
        </Link>
      </main>
    );
  }

  return <SandboxLocalClient envio={envio} />;
}
