'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatDateTimeAr } from '@/lib/format';
import { actualizarConfigAdminAction } from '@/modules/admin/actions';
import type { ConfigAdminData } from '@/modules/admin/types';

export function ConfigForm({ initialConfig }: { initialConfig: ConfigAdminData }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [radioInicialM, setRadioInicialM] = useState(String(initialConfig.radioInicialM));
  const [radioPasoM, setRadioPasoM] = useState(String(initialConfig.radioPasoM));
  const [radioPasoMinutos, setRadioPasoMinutos] = useState(String(initialConfig.radioPasoMinutos));
  const [expiracionBuscandoMinutos, setExpiracionBuscandoMinutos] = useState(
    String(initialConfig.expiracionBuscandoMinutos)
  );
  const [expiracionPendientePagoMinutos, setExpiracionPendientePagoMinutos] = useState(
    String(initialConfig.expiracionPendientePagoMinutos)
  );
  const [suspensionUmbralCancelaciones, setSuspensionUmbralCancelaciones] = useState(
    String(initialConfig.suspensionUmbralCancelaciones)
  );
  const [suspensionVentanaDias, setSuspensionVentanaDias] = useState(
    String(initialConfig.suspensionVentanaDias)
  );
  const [suspensionDuracionHoras, setSuspensionDuracionHoras] = useState(
    String(initialConfig.suspensionDuracionHoras)
  );
  const [maxIntentosPin, setMaxIntentosPin] = useState(String(initialConfig.maxIntentosPin));
  const [ubicacionFrescuraSeg, setUbicacionFrescuraSeg] = useState(
    String(initialConfig.ubicacionFrescuraSeg)
  );
  const [usarGoogleMaps, setUsarGoogleMaps] = useState(Boolean(initialConfig.usarGoogleMaps));
  const [respaldoAlLimiteGratis, setRespaldoAlLimiteGratis] = useState(
    initialConfig.respaldoAlLimiteGratis ?? true
  );

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    startTransition(async () => {
      const res = await actualizarConfigAdminAction({
        radioInicialM: Number(radioInicialM),
        radioPasoM: Number(radioPasoM),
        radioPasoMinutos: Number(radioPasoMinutos),
        expiracionBuscandoMinutos: Number(expiracionBuscandoMinutos),
        expiracionPendientePagoMinutos: Number(expiracionPendientePagoMinutos),
        suspensionUmbralCancelaciones: Number(suspensionUmbralCancelaciones),
        suspensionVentanaDias: Number(suspensionVentanaDias),
        suspensionDuracionHoras: Number(suspensionDuracionHoras),
        maxIntentosPin: Number(maxIntentosPin),
        ubicacionFrescuraSeg: Number(ubicacionFrescuraSeg),
        usarGoogleMaps,
        respaldoAlLimiteGratis,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setSuccessMsg(
        `Configuración guardada (${formatDateTimeAr(res.data.actualizadoEn)}). Aplica a todas las ciudades.`
      );
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-6 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-bold text-ink-primary">Reglas generales</h2>
          <p className="mt-1 text-xs text-ink-secondary">
            Última actualización: {formatDateTimeAr(initialConfig.actualizadoEn)}
          </p>
        </div>
      </div>

      <ErrorBanner message={errorMsg} />
      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-[12px] border border-status-success/30 bg-status-success/10 px-3.5 py-3 text-sm font-medium text-status-success"
        >
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-radio-inicial" className="text-xs font-semibold text-ink-secondary">
            Radio inicial despacho (m)
          </label>
          <input
            id="cfg-radio-inicial"
            type="number"
            min="100"
            required
            value={radioInicialM}
            onChange={(e) => setRadioInicialM(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-radio-paso" className="text-xs font-semibold text-ink-secondary">
            Paso ampliación radio (m)
          </label>
          <input
            id="cfg-radio-paso"
            type="number"
            min="100"
            required
            value={radioPasoM}
            onChange={(e) => setRadioPasoM(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-radio-min" className="text-xs font-semibold text-ink-secondary">
            Intervalo ampliación (min)
          </label>
          <input
            id="cfg-radio-min"
            type="number"
            min="1"
            required
            value={radioPasoMinutos}
            onChange={(e) => setRadioPasoMinutos(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-exp-buscando" className="text-xs font-semibold text-ink-secondary">
            Expiración buscando (min)
          </label>
          <input
            id="cfg-exp-buscando"
            type="number"
            min="1"
            required
            value={expiracionBuscandoMinutos}
            onChange={(e) => setExpiracionBuscandoMinutos(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-exp-pago" className="text-xs font-semibold text-ink-secondary">
            Expiración pendiente pago (min)
          </label>
          <input
            id="cfg-exp-pago"
            type="number"
            min="1"
            required
            value={expiracionPendientePagoMinutos}
            onChange={(e) => setExpiracionPendientePagoMinutos(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-susp-umbral" className="text-xs font-semibold text-ink-secondary">
            Umbral cancelaciones moto
          </label>
          <input
            id="cfg-susp-umbral"
            type="number"
            min="1"
            required
            value={suspensionUmbralCancelaciones}
            onChange={(e) => setSuspensionUmbralCancelaciones(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-susp-ventana" className="text-xs font-semibold text-ink-secondary">
            Ventana cancelaciones (días)
          </label>
          <input
            id="cfg-susp-ventana"
            type="number"
            min="1"
            required
            value={suspensionVentanaDias}
            onChange={(e) => setSuspensionVentanaDias(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-susp-horas" className="text-xs font-semibold text-ink-secondary">
            Duración suspensión auto (h)
          </label>
          <input
            id="cfg-susp-horas"
            type="number"
            min="1"
            required
            value={suspensionDuracionHoras}
            onChange={(e) => setSuspensionDuracionHoras(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-max-pin" className="text-xs font-semibold text-ink-secondary">
            Máx. intentos PIN
          </label>
          <input
            id="cfg-max-pin"
            type="number"
            min="1"
            required
            value={maxIntentosPin}
            onChange={(e) => setMaxIntentosPin(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-frescura" className="text-xs font-semibold text-ink-secondary">
            Frescura ubicación moto (s)
          </label>
          <input
            id="cfg-frescura"
            type="number"
            min="10"
            required
            value={ubicacionFrescuraSeg}
            onChange={(e) => setUbicacionFrescuraSeg(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>
      </div>

      <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-base p-4">
        <div>
          <h3 className="text-base font-bold text-ink-primary">Google Maps y respaldo</h3>
          <p className="mt-0.5 text-xs text-ink-secondary">
            Controlá si la app usa Google Maps (mapas, buscador y rutas) o OpenStreetMap / OpenRouteService.
          </p>
        </div>

        <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-3">
          <input
            id="cfg-usar-google-maps"
            type="checkbox"
            checked={usarGoogleMaps}
            onChange={(e) => setUsarGoogleMaps(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-action-primary"
          />
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-ink-primary">Usar Google Maps</span>
            <span className="text-xs text-ink-secondary">
              Activa Google Maps JS, Places Autocomplete y Routes en toda la aplicación.
            </span>
          </span>
        </label>

        <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-3">
          <input
            id="cfg-respaldo-limite-gratis"
            type="checkbox"
            checked={respaldoAlLimiteGratis}
            onChange={(e) => setRespaldoAlLimiteGratis(e.target.checked)}
            className="mt-0.5 h-5 w-5 shrink-0 accent-action-primary"
          />
          <span className="flex flex-col">
            <span className="text-sm font-semibold text-ink-primary">
              Pasar a OpenStreetMap al llegar al límite gratis
            </span>
            <span className="text-xs text-ink-secondary">
              Al alcanzar 9.500 usos mensuales en un servicio, cambia automáticamente al respaldo hasta el mes siguiente y avisa por mail y push.
            </span>
          </span>
        </label>
      </div>

      <button
        type="submit"
        disabled={isPending}
        className="min-h-[48px] w-fit rounded-[12px] bg-action-primary px-6 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {isPending ? 'Guardando configuración…' : 'Guardar configuración'}
      </button>
    </form>
  );
}
