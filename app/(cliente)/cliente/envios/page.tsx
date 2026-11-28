import Link from 'next/link';
import { CoatiIllustration } from '@/components/coati-illustration';
import { formatArsFromCents } from '@/lib/format';
import { listarEnviosActivosCliente } from '@/modules/envios/queries';
import type { EstadoEnvio } from '@/modules/envios/types';

export const dynamic = 'force-dynamic';

const ESTADO_LABEL: Record<EstadoEnvio, string> = {
  pendiente_pago: 'Pendiente de pago',
  buscando: 'Buscando',
  aceptado: 'Aceptado',
  retirado: 'Retirado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  no_entregado: 'No entregado',
};

export default async function ClienteEnviosPage() {
  const envios = await listarEnviosActivosCliente();

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[20px] font-bold text-ink-primary">Mis envíos</h1>
        <p className="text-sm text-ink-secondary">Seguimiento de tus pedidos activos.</p>
      </header>

      {envios.length === 0 ? (
        <div className="flex flex-col items-center rounded-[20px] border border-border-hairline bg-surface-raised px-4 py-8 text-center">
          <CoatiIllustration className="mb-4 h-28 w-36" label="Todavía no tenés envíos" />
          <p className="text-base font-semibold text-ink-primary">Todavía no hiciste envíos.</p>
          <p className="mt-1 text-sm text-ink-secondary">
            Cuando pidas una moto, vas a poder seguirla desde acá.
          </p>
          <Link
            href="/cliente"
            className="mt-5 flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary"
          >
            Pedir moto
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-3">
            {envios.map((envio) => (
              <li key={envio.id}>
                <Link
                  href={`/cliente/envios/${envio.id}`}
                  className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-4 transition-colors hover:border-ink-secondary"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full border border-border-hairline bg-surface-base px-3 py-1 text-xs font-semibold text-ink-primary">
                      {ESTADO_LABEL[envio.estado]}
                    </span>
                    <span className="text-base font-bold text-ink-primary">
                      {formatArsFromCents(envio.precioCentavos)}
                    </span>
                  </div>

                  <div>
                    <p className="text-sm font-semibold text-ink-primary">
                      {envio.destinoDireccion}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {envio.descripcionPaquete} · Para {envio.destinatarioNombre}
                    </p>
                  </div>

                  {envio.pinVisible && (
                    <p className="font-mono text-xs font-bold text-ink-secondary">
                      PIN de entrega: {envio.pinVisible}
                    </p>
                  )}
                </Link>
              </li>
            ))}
          </ul>

          <Link
            href="/cliente"
            className="flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90"
          >
            Pedir moto
          </Link>
        </div>
      )}
    </section>
  );
}
