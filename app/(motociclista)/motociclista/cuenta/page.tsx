import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { ErrorBanner } from '@/components/error-banner';
import { AvisosCuentaCard } from '@/components/notificaciones/avisos-cuenta-card';
import { SignOutPushButton } from '@/components/notificaciones/sign-out-push-button';
import { formatearHoraSuspensionBsAs } from '@/modules/asignacion/errors';
import { obtenerDatosMotociclista, obtenerEstadoCuenta } from '@/modules/cuentas/queries';
import { obtenerEstadoPushUsuarioAction } from '@/modules/notificaciones/actions';
import { obtenerDatosCobroMotociclista } from '@/modules/pagos-motociclista/queries';
import { DatosCobroForm } from './datos-cobro-form';

export const dynamic = 'force-dynamic';

async function obtenerAhoraMs(): Promise<number> {
  return Date.now();
}

export default async function MotociclistaCuentaPage() {
  const [estado, ahoraMs, estadoPush] = await Promise.all([
    obtenerEstadoCuenta(),
    obtenerAhoraMs(),
    obtenerEstadoPushUsuarioAction(),
  ]);
  if (!estado.autenticado || !estado.perfil) return null;

  const [{ motociclista, privado }, datosCobroRes] = await Promise.all([
    obtenerDatosMotociclista(estado.userId),
    obtenerDatosCobroMotociclista(),
  ]);
  const pushActivo = estadoPush.ok ? estadoPush.data.activa : false;
  const datosCompletos = motociclista?.datos_privados_completos ?? false;
  const suspendidoAdmin = motociclista?.suspendido_admin ?? false;
  const suspendidoHasta = motociclista?.suspendido_hasta ?? null;
  const suspendidoTemporal =
    !suspendidoAdmin &&
    Boolean(suspendidoHasta && new Date(suspendidoHasta).getTime() > ahoraMs);
  const horaReconexion =
    suspendidoTemporal && suspendidoHasta
      ? formatearHoraSuspensionBsAs(suspendidoHasta)
      : '';

  return (
    <section className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-[20px] font-bold text-ink-primary">Cuenta</h1>
          <p className="text-sm text-ink-secondary">Motociclista</p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
            datosCompletos
              ? 'bg-status-success/15 text-status-success'
              : 'bg-surface-raised text-ink-secondary'
          }`}
        >
          {datosCompletos && <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />}
          <span>{datosCompletos ? 'Datos privados completos' : 'Datos incompletos'}</span>
        </span>
      </header>

      {(suspendidoAdmin || suspendidoTemporal) && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-[12px] border border-status-error/30 bg-status-error/10 p-4 text-sm text-ink-primary"
        >
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-status-error" aria-hidden="true" />
          <div className="flex flex-col gap-1">
            <p className="font-semibold text-status-error">
              {suspendidoAdmin ? 'Cuenta suspendida por administración' : 'Cuenta suspendida'}
            </p>
            <p className="text-ink-primary">
              {suspendidoAdmin
                ? 'Tu cuenta está suspendida por administración. Contactate con soporte para más información.'
                : horaReconexion
                  ? `Podés volver a conectarte a las ${horaReconexion}.`
                  : 'Tu cuenta está suspendida temporalmente.'}
            </p>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-[12px] border border-border-hairline bg-surface-raised p-4">
        <div>
          <p className="text-xs text-ink-secondary">Nombre</p>
          <p className="text-base font-semibold text-ink-primary">{estado.perfil.nombre}</p>
        </div>

        {estado.email && (
          <div>
            <p className="text-xs text-ink-secondary">Email</p>
            <p className="text-base text-ink-primary">{estado.email}</p>
          </div>
        )}

        <div>
          <p className="text-xs text-ink-secondary">Teléfono</p>
          <p className="text-base text-ink-primary">
            {estado.perfil.telefono || 'No informado'}
          </p>
        </div>

        {privado && (
          <>
            <div className="border-t border-border-hairline pt-3">
              <p className="text-xs text-ink-secondary">DNI</p>
              <p className="font-mono text-base text-ink-primary">{privado.dni_numero}</p>
            </div>
            <div>
              <p className="text-xs text-ink-secondary">Foto del DNI</p>
              <p className="text-sm font-medium text-status-success">
                Documento cargado en resguardo privado
              </p>
            </div>
          </>
        )}
      </div>

      {!datosCobroRes.ok ? (
        <ErrorBanner message={datosCobroRes.error.message} />
      ) : (
        <DatosCobroForm initialData={datosCobroRes.data} />
      )}

      <AvisosCuentaCard initialActivo={pushActivo} riderMode />

      <SignOutPushButton tall />
    </section>
  );
}
