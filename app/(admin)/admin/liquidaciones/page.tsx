import Link from 'next/link';
import { ErrorBanner } from '@/components/error-banner';
import {
  listarCuentasAjusteAdmin,
  listarCuentasCorrientesComerciosAdmin,
  listarLiquidacionesMotociclistasAdmin,
  listarMovimientosAdmin,
  listarReembolsosAdmin,
} from '@/modules/admin/queries';
import type { EstadoLiquidacionComercioAdmin } from '@/modules/admin/types';
import {
  AjustesMovimientosPanel,
  ReembolsosPanel,
  type CuentaAjusteOption,
} from './ajustes-reembolsos';
import {
  CuentasCorrientesComerciosPanel,
  LiquidacionesMotociclistasPanel,
} from './liquidaciones-moto-comercio';

export const dynamic = 'force-dynamic';

type TabKey = 'motociclistas' | 'comercios' | 'ajustes' | 'reembolsos';

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: 'motociclistas', label: 'Ganancias Motociclistas' },
  { key: 'comercios', label: 'Cuentas Corrientes Comercios' },
  { key: 'ajustes', label: 'Ajustes manuales' },
  { key: 'reembolsos', label: 'Reembolsos' },
];

export default async function AdminLiquidacionesPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    desde?: string;
    hasta?: string;
    soloPendientes?: string;
    mesInicio?: string;
    estadoComercio?: string;
    estadoReembolso?: string;
  }>;
}) {
  const sp = await searchParams;
  const tab: TabKey = TABS.some((t) => t.key === sp.tab) ? (sp.tab as TabKey) : 'motociclistas';
  const periodoDesde = sp.desde?.trim() || null;
  const periodoHasta = sp.hasta?.trim() || null;
  const soloPendientes = sp.soloPendientes === '1';
  const mesInicio = sp.mesInicio?.trim() || null;
  const estadoComercio =
    sp.estadoComercio === 'pendiente' ||
    sp.estadoComercio === 'facturado' ||
    sp.estadoComercio === 'pagado'
      ? (sp.estadoComercio as EstadoLiquidacionComercioAdmin)
      : null;
  const estadoReembolso = sp.estadoReembolso?.trim() || null;

  const [motosRes, comerciosRes, cuentasAjusteRes, movimientosRes, reembolsosRes] = await Promise.all([
    listarLiquidacionesMotociclistasAdmin({
      periodoDesde,
      periodoHasta,
      soloPendientes,
    }),
    listarCuentasCorrientesComerciosAdmin({
      mesInicio,
      estado: estadoComercio,
    }),
    listarCuentasAjusteAdmin(),
    listarMovimientosAdmin({ limite: 30, offset: 0 }),
    listarReembolsosAdmin({ estado: estadoReembolso, limite: 50, offset: 0 }),
  ]);

  const cuentasAjuste: CuentaAjusteOption[] = cuentasAjusteRes.ok
    ? cuentasAjusteRes.data.map((c) => ({
        perfilId: c.perfilId,
        label:
          c.rol === 'comercio'
            ? `Comercio: ${c.nombreComercio ?? c.nombre}${c.cuit ? ` (${c.cuit})` : ''}`
            : `Motociclista: ${c.nombre}`,
      }))
    : [];

  return (
    <section className="flex flex-col gap-6">
      <header>
        <h1 className="text-[28px] font-bold leading-tight text-ink-primary">
          Liquidaciones y finanzas
        </h1>
        <p className="mt-1 text-base text-ink-secondary">
          Ganancias de motociclistas, cuentas corrientes de comercios, ajustes y reembolsos.
        </p>
      </header>

      <nav aria-label="Secciones de liquidaciones" className="flex flex-wrap gap-2">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <Link
              key={t.key}
              href={`/admin/liquidaciones?tab=${t.key}`}
              className={`inline-flex min-h-[48px] items-center rounded-[12px] px-4 text-sm font-semibold transition-colors ${
                active
                  ? 'bg-action-primary text-on-action-primary'
                  : 'border border-border-hairline bg-surface-raised text-ink-primary hover:bg-surface-base'
              }`}
            >
              {t.label}
            </Link>
          );
        })}
      </nav>

      {tab === 'motociclistas' && (
        <div className="flex flex-col gap-4">
          <form
            method="get"
            action="/admin/liquidaciones"
            className="flex flex-wrap items-end gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
          >
            <input type="hidden" name="tab" value="motociclistas" />
            <div className="flex flex-col gap-1">
              <label htmlFor="liq-desde" className="text-xs font-semibold text-ink-secondary">
                Desde (cerrado BA)
              </label>
              <input
                id="liq-desde"
                name="desde"
                type="date"
                defaultValue={periodoDesde ?? (motosRes.ok ? motosRes.data.periodoDesde : '')}
                className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="liq-hasta" className="text-xs font-semibold text-ink-secondary">
                Hasta (exclusivo)
              </label>
              <input
                id="liq-hasta"
                name="hasta"
                type="date"
                defaultValue={periodoHasta ?? (motosRes.ok ? motosRes.data.periodoHasta : '')}
                className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
              />
            </div>

            <label className="flex min-h-[48px] cursor-pointer items-center gap-2 rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm font-semibold text-ink-primary">
              <input
                type="checkbox"
                name="soloPendientes"
                value="1"
                defaultChecked={soloPendientes}
                className="h-5 w-5 accent-action-primary"
              />
              <span>Solo pendientes</span>
            </label>

            <button
              type="submit"
              className="min-h-[48px] rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary"
            >
              Consultar
            </button>
          </form>

          {!motosRes.ok ? (
            <ErrorBanner message={motosRes.error.message} />
          ) : (
            <LiquidacionesMotociclistasPanel
              periodoDesde={motosRes.data.periodoDesde}
              periodoHasta={motosRes.data.periodoHasta}
              items={motosRes.data.items}
            />
          )}
        </div>
      )}

      {tab === 'comercios' && (
        <div className="flex flex-col gap-4">
          <form
            method="get"
            action="/admin/liquidaciones"
            className="flex flex-wrap items-end gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
          >
            <input type="hidden" name="tab" value="comercios" />
            <div className="flex flex-col gap-1">
              <label htmlFor="cc-mes" className="text-xs font-semibold text-ink-secondary">
                Inicio de mes (YYYY-MM-01)
              </label>
              <input
                id="cc-mes"
                name="mesInicio"
                type="date"
                defaultValue={mesInicio ?? (comerciosRes.ok ? comerciosRes.data.mesInicio : '')}
                className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label htmlFor="cc-estado" className="text-xs font-semibold text-ink-secondary">
                Estado
              </label>
              <select
                id="cc-estado"
                name="estadoComercio"
                defaultValue={estadoComercio ?? ''}
                className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
              >
                <option value="">Todos</option>
                <option value="pendiente">Pendiente</option>
                <option value="facturado">Facturado</option>
                <option value="pagado">Pagado</option>
              </select>
            </div>

            <button
              type="submit"
              className="min-h-[48px] rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary"
            >
              Consultar
            </button>
          </form>

          {!comerciosRes.ok ? (
            <ErrorBanner message={comerciosRes.error.message} />
          ) : (
            <CuentasCorrientesComerciosPanel
              mesInicio={comerciosRes.data.mesInicio}
              esCerrado={comerciosRes.data.esCerrado}
              items={comerciosRes.data.items}
            />
          )}
        </div>
      )}

      {tab === 'ajustes' &&
        (!movimientosRes.ok ? (
          <ErrorBanner message={movimientosRes.error.message} />
        ) : (
          <AjustesMovimientosPanel
            cuentas={cuentasAjuste}
            movimientos={movimientosRes.data.items}
          />
        ))}

      {tab === 'reembolsos' && (
        <div className="flex flex-col gap-4">
          <form
            method="get"
            action="/admin/liquidaciones"
            className="flex flex-wrap items-end gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
          >
            <input type="hidden" name="tab" value="reembolsos" />
            <div className="flex flex-col gap-1">
              <label htmlFor="reemb-estado" className="text-xs font-semibold text-ink-secondary">
                Estado del reembolso
              </label>
              <select
                id="reemb-estado"
                name="estadoReembolso"
                defaultValue={estadoReembolso ?? ''}
                className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
              >
                <option value="">Todos</option>
                <option value="fallido">Fallido (requiere reintento)</option>
                <option value="pendiente">Pendiente</option>
                <option value="procesando">Procesando</option>
                <option value="aprobado">Aprobado</option>
                <option value="rechazado">Rechazado</option>
              </select>
            </div>

            <button
              type="submit"
              className="min-h-[48px] rounded-[12px] bg-action-primary px-5 text-sm font-semibold text-on-action-primary"
            >
              Filtrar
            </button>
          </form>

          {!reembolsosRes.ok ? (
            <ErrorBanner message={reembolsosRes.error.message} />
          ) : (
            <ReembolsosPanel items={reembolsosRes.data.items} />
          )}
        </div>
      )}
    </section>
  );
}
