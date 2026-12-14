import type { MpMode } from '@/integrations/mercadopago';

export type EstadoReembolso = 'pendiente' | 'procesando' | 'aprobado' | 'rechazado' | 'fallido';

export type MotivoReembolso =
  | 'expiracion'
  | 'cancelacion_buscando'
  | 'cancelacion_aceptado'
  | 'pago_tardio'
  | 'pago_duplicado'
  | 'monto_divergente'
  | 'admin';

export type CobroPagoEnvio = {
  envioId: string;
  /** Id de la Order de Mercado Pago (F-13). */
  orderId: string;
  /** URL de pago a la que se redirige al Particular. */
  checkoutUrl: string;
  mode: MpMode;
  precioCentavos: number;
  expiraEn: string;
};

export type PagoResumen = {
  id: string;
  envioId: string;
  mpPaymentId: string;
  mpPreferenceId: string | null;
  estado: string;
  estadoDetalle: string | null;
  montoCentavos: number;
  moneda: string;
  esTardio: boolean;
  esDuplicado: boolean;
  esMontoDivergente: boolean;
  creadoEn: string;
};

export type ReembolsoResumen = {
  id: string;
  envioId: string;
  pagoId: string;
  motivo: MotivoReembolso;
  montoCentavos: number;
  estado: EstadoReembolso;
  creadoEn: string;
};

export type CancelarEnvioClienteResult = {
  envioId: string;
  estado: 'cancelado';
  cargoAplicadoCentavos: number;
  reembolsoEncolado: boolean;
  reembolsoMontoCentavos: number;
};

export type CancelarEnvioMotociclistaResult = {
  envioId: string;
  estado: 'buscando';
  buscandoDesde: string;
  suspendido: boolean;
  suspendidoHasta: string | null;
  cancelacionesRecientes: number;
};

export type EnvioSandboxLocal = {
  id: string;
  estado: string;
  precioCentavos: number;
  mpPreferenceId: string | null;
};

export type ProcesarWebhookMpResult = {
  status: number;
  ok: boolean;
  ignored?: boolean;
  code?: string;
  message?: string;
  data?: {
    envioId: string;
    pagoId: string;
    idempotente: boolean;
    estadoEnvio: string;
    resultado: string;
    reembolsoId: string | null;
  };
};
