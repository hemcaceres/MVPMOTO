'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CheckCircle2, Plus, Trash2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { formatDateTimeAr } from '@/lib/format';
import { actualizarConfigAdminAction } from '@/modules/admin/actions';
import type { ConfigAdminData, FranjaCriticaConfig } from '@/modules/admin/types';

const DIAS_SEMANA: Array<{ value: number; short: string; label: string }> = [
  { value: 0, short: 'Dom', label: 'Domingo' },
  { value: 1, short: 'Lun', label: 'Lunes' },
  { value: 2, short: 'Mar', label: 'Martes' },
  { value: 3, short: 'Mié', label: 'Miércoles' },
  { value: 4, short: 'Jue', label: 'Jueves' },
  { value: 5, short: 'Vie', label: 'Viernes' },
  { value: 6, short: 'Sáb', label: 'Sábado' },
];

function centsToInput(cents: number): string {
  return String(cents / 100);
}

function inputToCents(val: string): number {
  const num = Number(val.replace(',', '.'));
  return Number.isFinite(num) ? Math.round(num * 100) : NaN;
}

export function ConfigForm({ initialConfig }: { initialConfig: ConfigAdminData }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [tarifaPorKm, setTarifaPorKm] = useState(centsToInput(initialConfig.tarifaPorKmCentavos));
  const [precioMinimo, setPrecioMinimo] = useState(
    centsToInput(initialConfig.precioMinimoCentavos)
  );
  const [porcentajeComision, setPorcentajeComision] = useState(
    String(initialConfig.porcentajeComision)
  );
  const [recargoFranja, setRecargoFranja] = useState(
    centsToInput(initialConfig.recargoFranjaCentavos)
  );
  const [cargoCancelacion, setCargoCancelacion] = useState(
    centsToInput(initialConfig.cargoCancelacionCentavos)
  );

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

  const [franjas, setFranjas] = useState<FranjaCriticaConfig[]>(initialConfig.franjasCriticas);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  function toggleDia(idx: number, dia: number) {
    setFranjas((prev) =>
      prev.map((f, i) => {
        if (i !== idx) return f;
        const exists = f.dias.includes(dia);
        const dias = exists
          ? f.dias.filter((d) => d !== dia)
          : [...f.dias, dia].sort((a, b) => a - b);
        return { ...f, dias };
      })
    );
  }

  function updateFranjaTime(idx: number, field: 'desde' | 'hasta', value: string) {
    setFranjas((prev) => prev.map((f, i) => (i === idx ? { ...f, [field]: value } : f)));
  }

  function addFranja() {
    if (franjas.length >= 24) return;
    setFranjas((prev) => [...prev, { dias: [5, 6], desde: '20:00', hasta: '23:59' }]);
  }

  function removeFranja(idx: number) {
    setFranjas((prev) => prev.filter((_, i) => i !== idx));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const tarifaCents = inputToCents(tarifaPorKm);
    const minimoCents = inputToCents(precioMinimo);
    const recargoCents = inputToCents(recargoFranja);
    const cargoCents = inputToCents(cargoCancelacion);
    const comision = Number(porcentajeComision);

    if (cargoCents > minimoCents) {
      setErrorMsg('El cargo por cancelación no puede superar el precio mínimo.');
      return;
    }

    if (!Number.isFinite(comision) || comision < 0 || comision > 100) {
      setErrorMsg('El porcentaje de comisión debe estar entre 0 y 100.');
      return;
    }

    for (const f of franjas) {
      if (f.dias.length === 0) {
        setErrorMsg('Cada franja crítica debe tener al menos un día seleccionado.');
        return;
      }
      if (!f.desde || !f.hasta || f.desde === f.hasta) {
        setErrorMsg('Cada franja crítica debe tener horarios desde y hasta distintos.');
        return;
      }
    }

    startTransition(async () => {
      const res = await actualizarConfigAdminAction({
        tarifaPorKmCentavos: tarifaCents,
        precioMinimoCentavos: minimoCents,
        porcentajeComision: comision,
        recargoFranjaCentavos: recargoCents,
        cargoCancelacionCentavos: cargoCents,
        franjasCriticas: franjas,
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
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      setSuccessMsg(
        `Configuración guardada (${formatDateTimeAr(res.data.actualizadoEn)}). Aplica a nuevas cotizaciones.`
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
          <h2 className="text-xl font-bold text-ink-primary">Parámetros operativos y tarifas</h2>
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
          <label htmlFor="cfg-tarifa" className="text-xs font-semibold text-ink-secondary">
            Tarifa por km (ARS)
          </label>
          <input
            id="cfg-tarifa"
            type="number"
            step="0.01"
            min="1"
            required
            value={tarifaPorKm}
            onChange={(e) => setTarifaPorKm(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-minimo" className="text-xs font-semibold text-ink-secondary">
            Precio mínimo (ARS)
          </label>
          <input
            id="cfg-minimo"
            type="number"
            step="0.01"
            min="1"
            required
            value={precioMinimo}
            onChange={(e) => setPrecioMinimo(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-comision" className="text-xs font-semibold text-ink-secondary">
            Comisión plataforma (%)
          </label>
          <input
            id="cfg-comision"
            type="number"
            step="0.1"
            min="0"
            max="100"
            required
            value={porcentajeComision}
            onChange={(e) => setPorcentajeComision(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-recargo" className="text-xs font-semibold text-ink-secondary">
            Recargo franja crítica (ARS)
          </label>
          <input
            id="cfg-recargo"
            type="number"
            step="0.01"
            min="0"
            required
            value={recargoFranja}
            onChange={(e) => setRecargoFranja(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor="cfg-cancelacion" className="text-xs font-semibold text-ink-secondary">
            Cargo cancelación (ARS, ≤ mínimo)
          </label>
          <input
            id="cfg-cancelacion"
            type="number"
            step="0.01"
            min="0"
            required
            value={cargoCancelacion}
            onChange={(e) => setCargoCancelacion(e.target.value)}
            className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
          />
        </div>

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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-ink-primary">Franjas críticas</h3>
            <p className="text-xs text-ink-secondary">
              Horarios en Buenos Aires donde se aplica el recargo y el Plus para motociclistas.
            </p>
          </div>
          <button
            type="button"
            onClick={addFranja}
            disabled={franjas.length >= 24}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-xs font-semibold text-ink-primary hover:bg-surface-base disabled:opacity-50"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Agregar franja</span>
          </button>
        </div>

        {franjas.length === 0 ? (
          <p className="text-sm text-ink-secondary">Sin franjas críticas configuradas.</p>
        ) : (
          <div className="space-y-3">
            {franjas.map((franja, idx) => (
              <div
                key={idx}
                className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-ink-secondary">Franja #{idx + 1}</span>
                  <button
                    type="button"
                    onClick={() => removeFranja(idx)}
                    aria-label={`Eliminar franja ${idx + 1}`}
                    className="inline-flex min-h-[48px] items-center gap-1 rounded-[12px] px-3 text-xs font-semibold text-status-error hover:bg-status-error/10"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                    <span>Quitar</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {DIAS_SEMANA.map((d) => {
                    const active = franja.dias.includes(d.value);
                    return (
                      <button
                        key={d.value}
                        type="button"
                        aria-pressed={active}
                        aria-label={`${d.label} franja ${idx + 1}`}
                        onClick={() => toggleDia(idx, d.value)}
                        className={`min-h-[48px] min-w-[48px] rounded-[12px] px-3 text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-action-primary text-on-action-primary'
                            : 'border border-border-hairline bg-surface-base text-ink-secondary hover:text-ink-primary'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-3">
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor={`franja-desde-${idx}`}
                      className="text-xs font-semibold text-ink-secondary"
                    >
                      Desde
                    </label>
                    <input
                      id={`franja-desde-${idx}`}
                      type="time"
                      value={franja.desde}
                      onChange={(e) => updateFranjaTime(idx, 'desde', e.target.value)}
                      className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor={`franja-hasta-${idx}`}
                      className="text-xs font-semibold text-ink-secondary"
                    >
                      Hasta
                    </label>
                    <input
                      id={`franja-hasta-${idx}`}
                      type="time"
                      value={franja.hasta}
                      onChange={(e) => updateFranjaTime(idx, 'hasta', e.target.value)}
                      className="min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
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
