'use client';

import { useEffect, useRef, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import {
  activarAvisosPush,
  desactivarAvisosPush,
  obtenerPermisoNotificaciones,
  obtenerSuscripcionActual,
  soportaWebPush,
  type PermisoNotificaciones,
} from '@/lib/notificaciones/push-client';
import { desbloquearAudio } from '@/lib/notificaciones/sonido';

export function AvisosCuentaCard({
  initialActivo,
  riderMode = false,
  adminMode = false,
  description,
}: {
  initialActivo: boolean;
  riderMode?: boolean;
  adminMode?: boolean;
  description?: string;
}) {
  const [soportado, setSoportado] = useState(true);
  const [permiso, setPermiso] = useState<PermisoNotificaciones>('default');
  const [suscriptoLocal, setSuscriptoLocal] = useState(initialActivo);
  const [pending, setPending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  // Si la persona tocó Activar/Desactivar mientras corría la sincronización
  // inicial, su resultado manda: la sincronización no lo pisa.
  const accionUsuario = useRef(false);

  useEffect(() => {
    let cancelado = false;
    async function sincronizarEstado() {
      const soporta = soportaWebPush();
      if (!soporta) {
        if (!cancelado) {
          setSoportado(false);
          setPermiso('unsupported');
          setSuscriptoLocal(false);
        }
        return;
      }

      const perm = obtenerPermisoNotificaciones();
      const sub = await obtenerSuscripcionActual();
      // El estado es de ESTE dispositivo y de la cuenta actual. `initialActivo`
      // dice si la cuenta tiene alguna suscripción (puede ser de otro equipo), y
      // la suscripción del navegador puede haber quedado a nombre de otra cuenta
      // que usó el mismo navegador. Si hay suscripción local, se vuelve a
      // registrar: el RPC reasigna el endpoint a la cuenta actual.
      let activoAqui = false;
      if (sub && perm === 'granted') {
        const res = await activarAvisosPush({ solicitarPermiso: false });
        activoAqui = res.ok;
      }
      if (!cancelado) {
        setSoportado(true);
        setPermiso(perm);
        if (!accionUsuario.current) setSuscriptoLocal(activoAqui);
      }
    }

    void sincronizarEstado();
    return () => {
      cancelado = true;
    };
  }, [initialActivo]);

  const estaActivo = soportado && permiso === 'granted' && suscriptoLocal;
  const estaBloqueado = soportado && permiso === 'denied';
  const minHeightClass = riderMode ? 'min-h-[56px]' : 'min-h-[48px]';

  async function handleActivar() {
    if (pending) return;
    accionUsuario.current = true;
    setPending(true);
    setFeedback(null);
    void desbloquearAudio();

    try {
      const res = await activarAvisosPush({ solicitarPermiso: true });
      setPermiso(obtenerPermisoNotificaciones());
      if (res.ok) {
        setSuscriptoLocal(true);
        setFeedback('Avisos activados en este dispositivo.');
      } else {
        setSuscriptoLocal(false);
        setFeedback(res.mensaje);
      }
    } finally {
      setPending(false);
    }
  }

  async function handleDesactivar() {
    if (pending) return;
    accionUsuario.current = true;
    setPending(true);
    setFeedback(null);

    try {
      const res = await desactivarAvisosPush();
      if (res.ok) {
        setSuscriptoLocal(false);
        setFeedback('Avisos desactivados.');
      } else {
        setFeedback(res.mensaje ?? 'No pudimos desactivar los avisos.');
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {estaActivo ? (
            <Bell className="h-5 w-5 text-status-success" aria-hidden="true" />
          ) : (
            <BellOff className="h-5 w-5 text-ink-secondary" aria-hidden="true" />
          )}
          <div>
            <h2 className="text-base font-semibold text-ink-primary">
              {adminMode ? 'Avisos para Administrador' : 'Avisos en el celular'}
            </h2>
            <p className="text-xs text-ink-secondary">
              {description ??
                (adminMode
                  ? 'Te avisamos cuando Google Maps alcanza el límite mensual y pasa a respaldo.'
                  : riderMode
                    ? 'Te avisamos cuando entra una oferta nueva o se cancela un envío.'
                    : 'Te avisamos cuando cambia el estado de tu envío.')}
            </p>
          </div>
        </div>

        <span
          className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${
            estaActivo
              ? 'bg-status-success/15 text-status-success'
              : estaBloqueado
                ? 'bg-status-error/15 text-status-error'
                : 'bg-surface-base text-ink-secondary'
          }`}
        >
          {!soportado
            ? 'No disponible'
            : estaActivo
              ? 'Activos'
              : estaBloqueado
                ? 'Bloqueados'
                : 'Desactivados'}
        </span>
      </div>

      {estaBloqueado && (
        <p className="text-xs text-ink-secondary">
          Tenés los avisos bloqueados en este navegador. Habilitalos desde la configuración del
          sitio para volver a recibirlos.
        </p>
      )}

      {feedback && (
        <p role="status" aria-live="polite" className="text-xs font-medium text-ink-primary">
          {feedback}
        </p>
      )}

      {soportado && !estaBloqueado && (
        <button
          type="button"
          disabled={pending}
          onClick={() => void (estaActivo ? handleDesactivar() : handleActivar())}
          className={`flex w-full items-center justify-center rounded-[12px] px-4 text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${minHeightClass} ${
            estaActivo
              ? 'border border-border-hairline bg-surface-base text-ink-primary hover:bg-border-hairline/40'
              : 'bg-action-primary text-on-action-primary hover:opacity-90'
          }`}
        >
          {pending
            ? estaActivo
              ? 'Desactivando…'
              : 'Activando…'
            : estaActivo
              ? 'Desactivar avisos'
              : 'Activar avisos'}
        </button>
      )}
    </div>
  );
}
