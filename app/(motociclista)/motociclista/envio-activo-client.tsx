'use client';

import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Phone, RotateCcw, WifiOff } from 'lucide-react';
import { CoatiIllustration } from '@/components/coati-illustration';
import { MapaEnvioDynamic } from '@/components/mapa-envio-dynamic';
import { formatArsFromCents, formatTimeAr, sanitizeTelHref } from '@/lib/format';
import type { LatLng } from '@/lib/geo';
import type { EnvioActivoMotociclista } from '@/modules/asignacion/types';
import {
  entregarEnvioAction,
  noEntregarEnvioAction,
  retirarEnvioAction,
} from '@/modules/envios/actions';
import { cancelarEnvioMotociclistaAction } from '@/modules/pagos/actions';
import type { CancelarEnvioMotociclistaResult } from '@/modules/pagos/types';
import type {
  EntregaEnvioResultado,
  NoEntregadoResultado,
} from '@/modules/envios/types';

const MOTIVOS_SOLTAR_ENVIO = [
  'Se rompió la moto',
  'Accidente o problema de salud',
  'Otro',
] as const;

export type CierreEnvioEstado =
  | { tipo: 'entregado'; resultado: EntregaEnvioResultado }
  | { tipo: 'no_entregado'; resultado: NoEntregadoResultado };

export function EnvioActivoClient({
  envio,
  motoPos,
  sinConexion,
  onEstadoActualizado,
  onCierre,
  onCanceladoPorMoto,
}: {
  envio: EnvioActivoMotociclista;
  motoPos: LatLng | null;
  sinConexion: boolean;
  onEstadoActualizado: (next: Partial<EnvioActivoMotociclista>) => void;
  onCierre: (cierre: CierreEnvioEstado) => void;
  onCanceladoPorMoto?: (resultado: CancelarEnvioMotociclistaResult) => void;
}) {
  const [confirmarRetiro, setConfirmarRetiro] = useState(false);
  const [retiroPending, setRetiroPending] = useState(false);
  const [confirmarCancelarMoto, setConfirmarCancelarMoto] = useState(false);
  const [cancelarMotoPending, setCancelarMotoPending] = useState(false);
  const [motivoCancelacion, setMotivoCancelacion] = useState<string>('');
  const [motivoOtroTexto, setMotivoOtroTexto] = useState<string>('');
  const [motivoError, setMotivoError] = useState<string | null>(null);

  const [pinDigitos, setPinDigitos] = useState<string[]>(['', '', '', '']);
  const pinInputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [entregaPending, setEntregaPending] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBloqueado, setPinBloqueado] = useState(envio.pinBloqueado);

  const [confirmarNoEntregado, setConfirmarNoEntregado] = useState(false);
  const [noEntregadoPending, setNoEntregadoPending] = useState(false);
  const [accionError, setAccionError] = useState<string | null>(null);

  const clienteTelHref = sanitizeTelHref(envio.clienteTelefono);
  const destinatarioTelHref = sanitizeTelHref(envio.destinatarioTelefono);
  const nombreClienteVisible = envio.comercioNombre
    ? `${envio.comercioNombre} · ${envio.clienteNombre}`
    : envio.clienteNombre;

  async function handleConfirmarRetiro() {
    if (retiroPending) return;
    setRetiroPending(true);
    setAccionError(null);
    try {
      const res = await retirarEnvioAction(envio.id);
      if (!res.ok) {
        setAccionError(res.error.message);
        return;
      }
      setConfirmarRetiro(false);
      onEstadoActualizado({
        estado: res.data.estado,
        retiradoEn: res.data.retiradoEn,
        destinatarioTelefono: res.data.destinatarioTelefono,
      });
    } catch {
      setAccionError('Sin conexión. Intentá otra vez cuando vuelva la señal.');
    } finally {
      setRetiroPending(false);
    }
  }

  const motivoFinal =
    motivoCancelacion === 'Otro'
      ? motivoOtroTexto.trim()
        ? `Otro: ${motivoOtroTexto.trim()}`
        : ''
      : motivoCancelacion;

  function limpiarDialogoCancelarMoto() {
    setConfirmarCancelarMoto(false);
    setMotivoCancelacion('');
    setMotivoOtroTexto('');
    setMotivoError(null);
  }

  async function handleConfirmarCancelarMoto() {
    if (cancelarMotoPending) return;
    if (!motivoCancelacion) {
      setMotivoError('Elegí un motivo para soltar el envío.');
      return;
    }
    if (motivoCancelacion === 'Otro' && !motivoOtroTexto.trim()) {
      setMotivoError('Escribí el motivo antes de confirmar.');
      return;
    }
    setCancelarMotoPending(true);
    setMotivoError(null);
    setAccionError(null);
    try {
      const res = await cancelarEnvioMotociclistaAction({
        envioId: envio.id,
        motivo: motivoFinal,
      });
      if (!res.ok) {
        setAccionError(res.error.message);
        return;
      }
      limpiarDialogoCancelarMoto();
      onCanceladoPorMoto?.(res.data);
    } catch {
      setAccionError('Sin conexión. Intentá otra vez cuando vuelva la señal.');
    } finally {
      setCancelarMotoPending(false);
    }
  }

  function handlePinChange(index: number, rawValue: string) {
    if (pinBloqueado || entregaPending) return;
    const digitsOnly = rawValue.replace(/\D/g, '');

    if (!digitsOnly) {
      const next = [...pinDigitos];
      next[index] = '';
      setPinDigitos(next);
      setPinError(null);
      return;
    }

    if (digitsOnly.length > 1) {
      const chars = digitsOnly.slice(0, 4).split('');
      const next = ['', '', '', ''];
      for (let i = 0; i < 4; i++) {
        next[i] = chars[i] ?? '';
      }
      setPinDigitos(next);
      setPinError(null);
      const focusIdx = Math.min(chars.length, 3);
      pinInputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...pinDigitos];
    next[index] = digitsOnly;
    setPinDigitos(next);
    setPinError(null);

    if (index < 3) {
      pinInputRefs.current[index + 1]?.focus();
    }
  }

  function handlePinKeyDown(index: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !pinDigitos[index] && index > 0) {
      pinInputRefs.current[index - 1]?.focus();
    }
  }

  async function handleEntregar() {
    if (entregaPending || pinBloqueado) return;
    const pin = pinDigitos.join('');
    if (!/^[0-9]{4}$/.test(pin)) {
      setPinError('Ingresá los 4 dígitos del PIN.');
      return;
    }

    setEntregaPending(true);
    setPinError(null);
    setAccionError(null);
    try {
      const res = await entregarEnvioAction({ envioId: envio.id, pin });
      if (!res.ok) {
        if (res.pinEstado) {
          onEstadoActualizado({
            pinIntentosFallidos: res.pinEstado.intentosFallidos,
            pinIntentosRestantes: res.pinEstado.intentosRestantes,
            pinBloqueado: res.pinEstado.pinBloqueado,
          });
          if (res.pinEstado.pinBloqueado) {
            setPinBloqueado(true);
          }
        }

        if (res.error.code === 'PIN_BLOQUEADO') {
          setPinBloqueado(true);
          setPinError("Llamá al cliente o marcá 'No pude entregar'.");
        } else if (res.error.code === 'PIN_INCORRECTO') {
          const restantes = res.pinEstado?.intentosRestantes;
          if (typeof restantes === 'number') {
            setPinError(
              restantes === 1
                ? 'PIN incorrecto. Te queda 1 intento.'
                : `PIN incorrecto. Te quedan ${restantes} intentos.`
            );
          } else {
            setPinError(res.error.message);
          }
          setPinDigitos(['', '', '', '']);
          pinInputRefs.current[0]?.focus();
        } else {
          setPinError(res.error.message);
        }
        return;
      }

      onCierre({ tipo: 'entregado', resultado: res.data });
    } catch {
      setAccionError('Sin conexión. Intentá otra vez cuando vuelva la señal.');
    } finally {
      setEntregaPending(false);
    }
  }

  async function handleConfirmarNoEntregado() {
    if (noEntregadoPending) return;
    setNoEntregadoPending(true);
    setAccionError(null);
    try {
      const res = await noEntregarEnvioAction({ envioId: envio.id });
      if (!res.ok) {
        setAccionError(res.error.message);
        return;
      }
      onCierre({ tipo: 'no_entregado', resultado: res.data });
    } catch {
      setAccionError('Sin conexión. Intentá otra vez cuando vuelva la señal.');
    } finally {
      setNoEntregadoPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 mx-auto flex w-full max-w-[480px] flex-col bg-surface-base">
      <style>{`nav[aria-label="Navegación principal"] { display: none !important; }`}</style>

      {sinConexion && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center justify-center gap-2 bg-ink-primary px-4 py-2 text-xs font-semibold text-on-action-primary"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Sin conexión. Reintentando…</span>
        </div>
      )}

      <div className="relative h-[200px] w-full shrink-0">
        <MapaEnvioDynamic
          origen={
            typeof envio.origenLat === 'number' && typeof envio.origenLng === 'number'
              ? { lat: envio.origenLat, lng: envio.origenLng }
              : null
          }
          destino={
            typeof envio.destinoLat === 'number' && typeof envio.destinoLng === 'number'
              ? { lat: envio.destinoLat, lng: envio.destinoLng }
              : null
          }
          moto={motoPos}
          rutaGeojson={envio.rutaGeojson ?? null}
          className="h-full w-full"
          ariaLabel="Mapa del envío activo"
        />
      </div>

      <section
        aria-live="polite"
        className="relative z-10 -mt-5 flex flex-1 flex-col gap-4 overflow-y-auto rounded-t-[20px] border-t border-border-hairline bg-surface-base px-4 pt-3 pb-6 shadow-[0_-8px_24px_rgba(18,26,20,0.12)]"
      >
        <div className="mx-auto h-1.5 w-10 rounded-full bg-border-hairline" aria-hidden="true" />

        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-action-primary px-3 py-1 text-xs font-semibold text-on-action-primary">
            {envio.estado === 'retirado' ? 'Retirado' : 'Aceptado'}
          </span>
          <span className="text-xs font-medium text-ink-secondary">
            Dejá la app abierta mientras repartís.
          </span>
        </div>

        {envio.estado === 'aceptado' ? (
          <>
            <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm">
              <div>
                <p className="text-xs text-ink-secondary">Origen (retiro)</p>
                <p className="font-semibold text-ink-primary">{envio.origenDireccion}</p>
              </div>
              <div>
                <p className="text-xs text-ink-secondary">Destino (entrega)</p>
                <p className="font-semibold text-ink-primary">{envio.destinoDireccion}</p>
              </div>
              <div>
                <p className="text-xs text-ink-secondary">Cliente</p>
                <p className="font-semibold text-ink-primary">{nombreClienteVisible}</p>
              </div>
              <div className="border-t border-border-hairline pt-2">
                <p className="text-xs text-ink-secondary">Qué llevás</p>
                <p className="font-medium text-ink-primary">{envio.descripcionPaquete}</p>
              </div>
            </div>

            {accionError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[12px] border border-status-error/30 bg-status-error/10 p-3 text-sm font-semibold text-status-error"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{accionError}</span>
              </div>
            )}

            {clienteTelHref ? (
              <a
                href={clienteTelHref}
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-base font-semibold text-ink-primary transition-colors hover:bg-border-hairline/40"
              >
                <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>Llamar al cliente</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-sm font-semibold text-ink-disabled"
              >
                <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>Sin teléfono cargado</span>
              </button>
            )}

            {!confirmarRetiro ? (
              <button
                type="button"
                disabled={retiroPending || cancelarMotoPending}
                onClick={() => {
                  limpiarDialogoCancelarMoto();
                  setConfirmarRetiro(true);
                }}
                className="flex min-h-[64px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-[20px] font-bold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Retiré el paquete
              </button>
            ) : (
              <div className="flex flex-col gap-2.5 rounded-[12px] border border-border-hairline bg-surface-raised p-3">
                <p className="text-center text-sm font-bold text-ink-primary">
                  ¿Confirmás el retiro?
                </p>
                <button
                  type="button"
                  disabled={retiroPending}
                  onClick={() => void handleConfirmarRetiro()}
                  className="flex min-h-[64px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-[20px] font-bold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {retiroPending ? 'Confirmando…' : 'Confirmar retiro'}
                </button>
                <button
                  type="button"
                  disabled={retiroPending}
                  onClick={() => setConfirmarRetiro(false)}
                  className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-surface-base px-4 text-base font-semibold text-ink-primary"
                >
                  Volver
                </button>
              </div>
            )}

            {!confirmarCancelarMoto ? (
              <button
                type="button"
                disabled={cancelarMotoPending || retiroPending}
                onClick={() => {
                  setConfirmarRetiro(false);
                  setConfirmarCancelarMoto(true);
                }}
                className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] border border-status-error/30 bg-surface-raised px-4 text-base font-semibold text-status-error transition-colors hover:bg-status-error/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Cancelar
              </button>
            ) : (
              <div className="flex flex-col gap-3 rounded-[12px] border border-status-error/30 bg-surface-raised p-3">
                <p
                  role="alert"
                  className="rounded-[8px] bg-status-error/10 px-3 py-2 text-center text-sm font-semibold text-status-error"
                >
                  Si soltás este envío, cuenta para una suspensión.
                </p>

                <fieldset className="flex flex-col gap-2">
                  <legend className="mb-1 text-xs font-semibold text-ink-primary">
                    Elegí el motivo (obligatorio)
                  </legend>
                  {MOTIVOS_SOLTAR_ENVIO.map((opcion) => {
                    const checked = motivoCancelacion === opcion;
                    return (
                      <label
                        key={opcion}
                        className={`flex min-h-[48px] cursor-pointer items-center gap-3 rounded-[10px] border px-3 py-2 text-sm font-medium transition-colors ${
                          checked
                            ? 'border-status-error bg-status-error/5 text-ink-primary'
                            : 'border-border-hairline bg-surface-base text-ink-primary hover:bg-border-hairline/20'
                        }`}
                      >
                        <input
                          type="radio"
                          name="motivo-soltar-envio"
                          value={opcion}
                          checked={checked}
                          disabled={cancelarMotoPending}
                          onChange={() => {
                            setMotivoCancelacion(opcion);
                            setMotivoError(null);
                            if (opcion !== 'Otro') {
                              setMotivoOtroTexto('');
                            }
                          }}
                          className="h-4 w-4 accent-[#A1122B]"
                        />
                        <span>{opcion}</span>
                      </label>
                    );
                  })}
                </fieldset>

                {motivoCancelacion === 'Otro' && (
                  <div className="flex flex-col gap-1">
                    <label
                      htmlFor="motivo-otro-texto"
                      className="text-xs font-semibold text-ink-secondary"
                    >
                      ¿Cuál es el motivo?
                    </label>
                    <input
                      id="motivo-otro-texto"
                      type="text"
                      maxLength={200}
                      disabled={cancelarMotoPending}
                      value={motivoOtroTexto}
                      onChange={(e) => {
                        setMotivoOtroTexto(e.target.value);
                        if (e.target.value.trim()) {
                          setMotivoError(null);
                        }
                      }}
                      placeholder="Contanos brevemente qué pasó"
                      className="min-h-[48px] w-full rounded-[10px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary focus:border-ink-primary focus:outline-none disabled:opacity-50"
                    />
                  </div>
                )}

                {(motivoError || (motivoCancelacion === 'Otro' && !motivoOtroTexto.trim())) && (
                  <p role="alert" className="text-xs font-semibold text-status-error">
                    {motivoError ?? 'Escribí el motivo antes de confirmar.'}
                  </p>
                )}

                <button
                  type="button"
                  disabled={cancelarMotoPending || !motivoFinal}
                  onClick={() => void handleConfirmarCancelarMoto()}
                  className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-status-error px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {cancelarMotoPending ? 'Soltando…' : 'Confirmar cancelación'}
                </button>
                <button
                  type="button"
                  disabled={cancelarMotoPending}
                  onClick={limpiarDialogoCancelarMoto}
                  className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-surface-base px-4 text-base font-semibold text-ink-primary"
                >
                  Volver
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm">
              <div>
                <p className="text-xs text-ink-secondary">Destino (entrega)</p>
                <p className="font-semibold text-ink-primary">{envio.destinoDireccion}</p>
              </div>
              <div>
                <p className="text-xs text-ink-secondary">Destinatario</p>
                <p className="font-semibold text-ink-primary">{envio.destinatarioNombre}</p>
              </div>
              <div className="border-t border-border-hairline pt-2">
                <p className="text-xs text-ink-secondary">Qué llevás</p>
                <p className="font-medium text-ink-primary">{envio.descripcionPaquete}</p>
              </div>
            </div>

            <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-base p-4">
              <p className="text-sm font-semibold text-ink-primary">
                Ingresá el PIN de 4 dígitos
              </p>

              <div className="grid grid-cols-4 gap-2.5">
                {pinDigitos.map((digito, idx) => (
                  <input
                    key={idx}
                    ref={(el) => {
                      pinInputRefs.current[idx] = el;
                    }}
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={1}
                    autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                    aria-label={`Dígito ${idx + 1} del PIN`}
                    disabled={pinBloqueado || entregaPending}
                    value={digito}
                    onChange={(e) => handlePinChange(idx, e.target.value)}
                    onKeyDown={(e) => handlePinKeyDown(idx, e)}
                    className="h-14 w-full rounded-[12px] border border-border-hairline bg-surface-raised text-center font-mono text-[28px] font-bold text-ink-primary focus:border-ink-primary focus:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  />
                ))}
              </div>

              {(pinBloqueado || pinError) && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[12px] border border-[#A1122B]/30 bg-[#A1122B]/10 p-3 text-sm font-semibold text-[#A1122B]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    {pinBloqueado
                      ? "Llamá al cliente o marcá 'No pude entregar'."
                      : pinError}
                  </span>
                </div>
              )}

              {accionError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[12px] border border-[#A1122B]/30 bg-[#A1122B]/10 p-3 text-sm font-semibold text-[#A1122B]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{accionError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={pinBloqueado || entregaPending}
                onClick={() => void handleEntregar()}
                className="flex min-h-[64px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-[20px] font-bold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {entregaPending ? 'Verificando…' : 'Entregar'}
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              {clienteTelHref ? (
                <a
                  href={clienteTelHref}
                  className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-base font-semibold text-ink-primary transition-colors hover:bg-border-hairline/40"
                >
                  <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Llamar al cliente</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-sm font-semibold text-ink-disabled"
                >
                  <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Sin teléfono cargado</span>
                </button>
              )}

              {destinatarioTelHref ? (
                <a
                  href={destinatarioTelHref}
                  className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-base font-semibold text-ink-primary transition-colors hover:bg-border-hairline/40"
                >
                  <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Llamar a {envio.destinatarioNombre}</span>
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-[12px] bg-surface-raised px-4 text-sm font-semibold text-ink-disabled"
                >
                  <Phone className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <span>Sin teléfono cargado</span>
                </button>
              )}

              {!confirmarNoEntregado ? (
                <button
                  type="button"
                  disabled={noEntregadoPending}
                  onClick={() => setConfirmarNoEntregado(true)}
                  className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-base font-semibold text-ink-primary transition-colors hover:bg-surface-raised disabled:cursor-not-allowed disabled:opacity-50"
                >
                  No pude entregar
                </button>
              ) : (
                <div className="flex flex-col gap-2 rounded-[12px] border border-border-hairline bg-surface-raised p-3">
                  <p className="text-center text-sm font-bold text-ink-primary">
                    ¿Confirmás que no pudiste entregar?
                  </p>
                  <button
                    type="button"
                    disabled={noEntregadoPending}
                    onClick={() => void handleConfirmarNoEntregado()}
                    className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-bold text-on-action-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {noEntregadoPending ? 'Cerrando…' : 'Confirmar no entregado'}
                  </button>
                  <button
                    type="button"
                    disabled={noEntregadoPending}
                    onClick={() => setConfirmarNoEntregado(false)}
                    className="flex min-h-[56px] w-full items-center justify-center rounded-[12px] bg-surface-base px-4 text-base font-semibold text-ink-primary"
                  >
                    Volver
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

export function CierreEnvioClient({
  cierre,
  motoPos,
  onListo,
}: {
  cierre: CierreEnvioEstado;
  motoPos: LatLng | null;
  onListo: () => void;
}) {
  if (cierre.tipo === 'entregado') {
    const { resultado } = cierre;
    const hora = resultado.finalizadoEn
      ? formatTimeAr(resultado.finalizadoEn)
      : formatTimeAr(new Date());

    return (
      <div className="fixed inset-0 z-50 mx-auto flex w-full max-w-[480px] flex-col justify-between bg-surface-base px-4 pt-8 pb-6">
        <style>{`nav[aria-label="Navegación principal"] { display: none !important; }`}</style>

        <div
          aria-live="polite"
          className="flex flex-1 flex-col items-center justify-center gap-4 text-center"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1E5631] px-4 py-1.5 text-sm font-semibold text-white">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Entregado</span>
          </span>

          <CoatiIllustration
            variant="celebrando"
            className="h-36 w-44"
            label="Coatí festejando la entrega"
          />

          <div>
            <h1 className="text-[28px] font-bold leading-tight text-ink-primary">
              Entregado a las {hora}
            </h1>
            <p className="mt-2 text-sm text-ink-secondary">
              {resultado.destinoDireccion}
            </p>
          </div>

          <div className="mt-2 flex flex-col items-center gap-2 rounded-[12px] border border-border-hairline bg-surface-raised px-6 py-4">
            <span className="text-base font-semibold text-ink-primary">
              Sumaste{' '}
              <span className="text-[28px] font-bold text-[#1E5631]">
                {formatArsFromCents(resultado.gananciaMotociclistaCentavos)}
              </span>{' '}
              a tus ganancias
            </span>
            {resultado.recargoCentavos > 0 && (
              <span className="inline-flex items-center rounded-full bg-[#E8A317] px-3 py-1 text-xs font-bold text-[#121A14]">
                Incluye Plus +{formatArsFromCents(resultado.recargoCentavos)}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onListo}
          className="flex min-h-[64px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-[20px] font-bold text-on-action-primary transition-opacity hover:opacity-90"
        >
          Listo
        </button>
      </div>
    );
  }

  const { resultado } = cierre;

  return (
    <div className="fixed inset-0 z-50 mx-auto flex w-full max-w-[480px] flex-col bg-surface-base">
      <style>{`nav[aria-label="Navegación principal"] { display: none !important; }`}</style>

      <div className="relative h-[240px] w-full shrink-0">
        <MapaEnvioDynamic
          origen={{ lat: resultado.origenLat, lng: resultado.origenLng }}
          moto={motoPos}
          className="h-full w-full"
          ariaLabel="Mapa de retorno al origen"
        />
      </div>

      <section
        aria-live="polite"
        className="relative z-10 -mt-5 flex flex-1 flex-col justify-between gap-4 rounded-t-[20px] border-t border-border-hairline bg-surface-base px-4 pt-3 pb-6 shadow-[0_-8px_24px_rgba(18,26,20,0.12)]"
      >
        <div className="flex flex-col gap-4">
          <div className="mx-auto h-1.5 w-10 rounded-full bg-border-hairline" aria-hidden="true" />

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-raised px-3 py-1 text-xs font-semibold text-ink-primary border border-border-hairline">
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>No entregado</span>
            </span>
          </div>

          <div>
            <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
              No entregado
            </h1>
            <p className="mt-1 text-sm text-ink-secondary">
              Volvé al origen para devolver el paquete.
            </p>
          </div>

          <div className="rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-sm">
            <p className="text-xs text-ink-secondary">Dirección de origen</p>
            <p className="mt-0.5 font-semibold text-ink-primary">{resultado.origenDireccion}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onListo}
          className="flex min-h-[64px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-[20px] font-bold text-on-action-primary transition-opacity hover:opacity-90"
        >
          Listo
        </button>
      </section>
    </div>
  );
}
