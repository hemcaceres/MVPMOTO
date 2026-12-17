import type { UsoGoogleMapsAdminData } from '@/modules/admin/types';
import { formatDateTimeAr } from '@/lib/format';

const SERVICIO_LABELS: Record<string, string> = {
  maps_js: 'Mapas (Maps JS)',
  autocomplete: 'Buscador (Autocomplete)',
  place_details: 'Detalle de lugar (Place Details)',
  routes: 'Rutas y distancias (Routes)',
};

export function UsoGoogleMapsPanel({ uso }: { uso: UsoGoogleMapsAdminData }) {
  return (
    <section className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink-primary">Uso mensual de Google Maps</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Período {uso.mes} · Cupo gratuito de Google: 10.000 por servicio (umbral de aviso/cambio en 9.500).
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            uso.usarGoogleMaps
              ? 'bg-status-success/15 text-status-success'
              : 'border border-border-hairline bg-surface-base text-ink-secondary'
          }`}
        >
          {uso.usarGoogleMaps ? 'Google Maps activo' : 'En respaldo OpenStreetMap'}
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {uso.servicios.map((item) => {
          const porcentaje = Math.min(100, Math.round((item.usos / 10000) * 100));
          const superaUmbral = item.usos >= item.umbral;

          return (
            <div
              key={item.servicio}
              className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-base p-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-bold text-ink-primary">
                    {SERVICIO_LABELS[item.servicio] ?? item.servicio}
                  </p>
                  <p className="font-mono text-xs text-ink-secondary">{item.servicio}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    item.enRespaldo
                      ? 'bg-brand-ocre/25 text-ink-primary'
                      : superaUmbral
                        ? 'bg-status-warning/20 text-on-status-warning'
                        : 'bg-status-success/15 text-status-success'
                  }`}
                >
                  {item.enRespaldo ? 'En respaldo OSM' : superaUmbral ? 'Sobre umbral' : 'Normal'}
                </span>
              </div>

              <div className="flex items-baseline justify-between text-sm">
                <span className="font-bold text-ink-primary">
                  {item.usos.toLocaleString('es-AR')}
                </span>
                <span className="text-xs text-ink-secondary">
                  de {item.umbral.toLocaleString('es-AR')} / 10.000
                </span>
              </div>

              <div
                className="h-2 w-full overflow-hidden rounded-full bg-surface-raised"
                role="progressbar"
                aria-valuenow={item.usos}
                aria-valuemin={0}
                aria-valuemax={10000}
                aria-label={`Uso de ${SERVICIO_LABELS[item.servicio] ?? item.servicio}`}
              >
                <div
                  className={`h-full transition-all ${
                    item.enRespaldo || superaUmbral ? 'bg-brand-ocre' : 'bg-brand-selva'
                  }`}
                  style={{ width: `${porcentaje}%` }}
                />
              </div>

              {item.avisoEnviadoAt && (
                <p className="text-[11px] text-ink-secondary">
                  Aviso enviado el {formatDateTimeAr(item.avisoEnviadoAt)}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
