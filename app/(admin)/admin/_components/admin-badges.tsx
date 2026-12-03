import type { EstadoEnvioAdmin, EstadoLiquidacionComercioAdmin } from '@/modules/admin/types';

function BadgePill({ label, className }: { label: string; className: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${className}`}
    >
      {label}
    </span>
  );
}

const ESTADO_ENVIO_META: Record<EstadoEnvioAdmin, { label: string; className: string }> = {
  pendiente_pago: {
    label: 'Pendiente de pago',
    className: 'bg-status-warning text-on-status-warning',
  },
  buscando: {
    label: 'Buscando',
    className: 'bg-surface-raised text-ink-secondary border border-border-hairline',
  },
  aceptado: {
    label: 'Aceptado',
    className: 'bg-action-primary text-on-action-primary',
  },
  retirado: {
    label: 'Retirado',
    className: 'bg-action-primary text-on-action-primary',
  },
  entregado: {
    label: 'Entregado',
    className: 'bg-status-success text-white',
  },
  no_entregado: {
    label: 'No entregado',
    className: 'bg-status-error/15 text-status-error border border-status-error/30',
  },
  cancelado: {
    label: 'Cancelado',
    className: 'bg-surface-raised text-ink-secondary border border-border-hairline',
  },
};

export function EstadoEnvioBadge({ estado }: { estado: EstadoEnvioAdmin }) {
  const meta = ESTADO_ENVIO_META[estado] ?? {
    label: estado,
    className: 'bg-surface-raised text-ink-secondary',
  };
  return <BadgePill label={meta.label} className={meta.className} />;
}

const ESTADO_REEMBOLSO_META: Record<string, { label: string; className: string }> = {
  pendiente: {
    label: 'Pendiente',
    className: 'bg-status-warning text-on-status-warning',
  },
  procesando: {
    label: 'Procesando',
    className: 'bg-surface-raised text-ink-primary border border-border-hairline',
  },
  aprobado: {
    label: 'Aprobado',
    className: 'bg-status-success text-white',
  },
  fallido: {
    label: 'Fallido',
    className: 'bg-status-error text-white',
  },
  rechazado: {
    label: 'Rechazado',
    className: 'bg-surface-raised text-ink-secondary border border-border-hairline',
  },
};

export function EstadoReembolsoBadge({ estado }: { estado: string }) {
  const meta = ESTADO_REEMBOLSO_META[estado] ?? {
    label: estado,
    className: 'bg-surface-raised text-ink-secondary',
  };
  return <BadgePill label={meta.label} className={meta.className} />;
}

const ESTADO_COMERCIO_META: Record<
  EstadoLiquidacionComercioAdmin,
  { label: string; className: string }
> = {
  pendiente: {
    label: 'Pendiente',
    className: 'bg-status-warning text-on-status-warning',
  },
  facturado: {
    label: 'Facturado',
    className: 'bg-action-primary text-on-action-primary',
  },
  pagado: {
    label: 'Pagado',
    className: 'bg-status-success text-white',
  },
};

export function EstadoComercioBadge({ estado }: { estado: EstadoLiquidacionComercioAdmin }) {
  const meta = ESTADO_COMERCIO_META[estado] ?? {
    label: estado,
    className: 'bg-surface-raised text-ink-secondary',
  };
  return <BadgePill label={meta.label} className={meta.className} />;
}

export function esFechaFutura(iso: string | null | undefined): boolean {
  if (!iso) return false;
  return new Date(iso).getTime() > Date.now();
}
