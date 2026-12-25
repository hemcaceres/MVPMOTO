import type { Database } from '@/lib/database.types';

export type EstadoEnvioLiquidacion = Database['public']['Enums']['estado_envio'];
export type RolClienteLiquidacion = 'comercio' | 'particular';
export type EstadoLiquidacionComercio = 'pendiente' | 'facturado' | 'pagado';
export type TipoMovimiento =
  | 'ganancia_motociclista'
  | 'comision'
  | 'cargo_cuenta_corriente'
  | 'cargo_cancelacion'
  | 'ajuste';
export type SentidoMovimiento = 'debe' | 'haber';

export type EnvioHistorialItem = {
  id: string;
  estado: EstadoEnvioLiquidacion;
  tipoCliente: RolClienteLiquidacion;
  origenDireccion: string;
  destinoDireccion: string;
  distanciaM: number;
  duracionSeg: number;
  descripcionPaquete: string;
  destinatarioNombre: string;
  precioBaseCentavos: number;
  recargoCentavos: number;
  precioCentavos: number;
  cargoCancelacionCentavos: number;
  importeCentavos: number;
  enFranjaCritica: boolean;
  tieneComprobante: boolean;
  buscandoDesde: string | null;
  aceptadoEn: string | null;
  retiradoEn: string | null;
  finalizadoEn: string | null;
  creadoEn: string;
};

export type HistorialClienteData = {
  total: number;
  limite: number;
  offset: number;
  items: EnvioHistorialItem[];
};

export type ComprobanteComercioInfo = {
  nombreComercio: string;
  cuit: string;
  condicionIva: string;
  direccion: string;
};

export type ComprobanteEnvio = {
  envioId: string;
  numeroComprobante: string;
  leyenda: string;
  estado: EstadoEnvioLiquidacion;
  tipoCliente: RolClienteLiquidacion;
  clienteNombre: string;
  comercio: ComprobanteComercioInfo | null;
  origenDireccion: string;
  destinoDireccion: string;
  distanciaM: number;
  duracionSeg: number;
  descripcionPaquete: string;
  destinatarioNombre: string;
  enFranjaCritica: boolean;
  precioBaseCentavos: number;
  recargoCentavos: number;
  precioCentavos: number;
  cargoCancelacionCentavos: number;
  importeTotalCentavos: number;
  esCargoCancelacion: boolean;
  creadoEn: string;
  finalizadoEn: string | null;
  emitidoEn: string;
};

export type EstadoCuentaCorriente = 'habilitada' | 'pausada_manual' | 'pausada_vencimiento';

export type GastoMensualItem = {
  mesInicio: string;
  mesFin: string;
  totalCentavos: number;
  pagadoCentavos?: number;
  pendienteCentavos?: number;
  cantidadEnvios: number;
  cantidadMovimientos: number;
  estado: EstadoLiquidacionComercio;
  facturadoEn: string | null;
  pagadoEn: string | null;
  referencia: string | null;
  esMesActual: boolean;
  esCerrado?: boolean;
  fechaVencimiento?: string | null;
  vencido?: boolean;
};

export type ResumenCuentaCorrienteComercio = {
  perfilId: string;
  estado: EstadoCuentaCorriente;
  motivo: string | null;
  actualizadaEn: string | null;
  topePropioCentavos: number | null;
  topeGeneralCentavos: number;
  topeCentavos: number;
  diaVencimiento: number;
  umbralAvisoPct: number;
  saldoMovimientosCentavos: number;
  saldoEnCursoCentavos: number;
  enviosEnCurso: number;
  saldoDeudorCentavos: number;
  saldoAFavorCentavos: number;
  disponibleCentavos: number;
  porcentajeUsado: number;
  saldoCerradoPendienteCentavos: number;
  saldoVencidoCentavos: number;
  tieneVencido: boolean;
  primerMesVencido: string | null;
  ultimoPagoEn: string | null;
  /** F-18: total que Mercado Pago devolvió o contracargó de pagos de la cuenta corriente. */
  devueltoCentavos: number;
  ultimaDevolucionEn: string | null;
};

export type PagoCuentaCorrienteItem = {
  id: string;
  montoCentavos: number;
  estado: 'pendiente' | 'aprobado' | 'rechazado' | 'cancelado';
  estadoDetalle: string | null;
  mpOrderId: string | null;
  acreditadoEn: string | null;
  creadoEn: string;
  /** F-19 (REV-F18-O03): lo que Mercado Pago devolvió de este pago, y si fue contracargo. */
  montoDevueltoCentavos: number;
  contracargo: boolean;
};

export type GastoMensualComercioData = {
  mesActualInicio: string;
  mesActualCentavos: number;
  mesActualEnvios: number;
  mesActualEstado: EstadoLiquidacionComercio;
  meses: GastoMensualItem[];
  cuentaCorriente?: ResumenCuentaCorrienteComercio | null;
  pagosRecientes?: PagoCuentaCorrienteItem[];
};

export type GananciaPorDiaItem = {
  fecha: string;
  totalCentavos: number;
  pendienteCentavos: number;
  transferidoCentavos: number;
  cantidadViajes: number;
};

export type GananciaPorSemanaItem = {
  semanaInicio: string;
  semanaFin: string;
  totalCentavos: number;
  pendienteCentavos: number;
  transferidoCentavos: number;
  cantidadViajes: number;
};

export type ViajeGananciaItem = {
  movimientoId: string;
  envioId: string | null;
  tipo: TipoMovimiento;
  sentido: SentidoMovimiento;
  montoCentavos: number;
  signedCentavos: number;
  nota: string | null;
  creadoEn: string;
  fechaBa: string;
  transferido: boolean;
  transferidoEn: string | null;
  estadoEnvio: EstadoEnvioLiquidacion | null;
  origenDireccion: string | null;
  destinoDireccion: string | null;
  recargoCentavos: number | null;
  enFranjaCritica: boolean | null;
};

export type GananciasMotociclistaData = {
  hoyFechaBa: string;
  semanaActualInicioBa: string;
  hoyCentavos: number;
  semanaActualCentavos: number;
  pendienteCentavos: number;
  transferidoCentavos: number;
  porDia: GananciaPorDiaItem[];
  porSemana: GananciaPorSemanaItem[];
  totalViajes: number;
  limiteViajes: number;
  offsetViajes: number;
  viajes: ViajeGananciaItem[];
};
