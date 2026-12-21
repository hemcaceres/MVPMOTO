import type { TipoDestinoCobro } from './validation';

export type EstadoPagoMotociclista = 'por_transferir' | 'pagado' | 'anulado';

export type EstadoConciliacionEnvio =
  | 'cobrado'
  | 'reembolso_parcial'
  | 'reembolso_total'
  | 'cc_pendiente'
  | 'cc_facturado'
  | 'cc_pagado'
  | 'sin_cobro_confirmado';

export type DatosCobroResumen = {
  completos: boolean;
  tipo: TipoDestinoCobro | null;
  cvuCbu: string | null;
  alias: string | null;
  titularNombre: string | null;
  cuilCuit: string | null;
};

export type HistorialCambioDatosCobro = {
  id: string;
  cambios: Record<string, unknown>;
  creadoEn: string;
};

export type DatosCobroMotociclistaData = DatosCobroResumen & {
  actualizadoEn: string | null;
  historial: HistorialCambioDatosCobro[];
};

export type SaldoMotociclistaAdminItem = {
  perfilId: string;
  nombre: string;
  cantidadViajes: number;
  saldoSinPagarCentavos: number;
  cobradoCentavos: number;
  comisionCentavos: number;
  costoMpCentavos: number;
  netoPlataformaCentavos: number;
  desdeEn: string | null;
  ultimoViajeEn: string | null;
  trabajandoAhora: boolean;
  datosCobro: DatosCobroResumen;
  ultimoCambioDatosEn: string | null;
  enviosARevisar: number;
  reembolsosPostPagoCount: number;
  pagosPorTransferirCount: number;
};

export type SaldosMotociclistasAdminData = {
  costoMpPorcentaje: number;
  items: SaldoMotociclistaAdminItem[];
};

export type AsientoSaldoAdminItem = {
  envioId: string | null;
  movimientoId: string | null;
  fecha: string;
  diaBa: string;
  numeroComprobante: string | null;
  ciudadNombre: string | null;
  estadoFinal: string;
  tipoCliente: string | null;
  cobradoCentavos: number;
  comisionCentavos: number;
  motoCentavos: number;
  plusCentavos: number;
  cargoCancelacionCentavos: number;
  ajusteCentavos: number;
  totalMotoCentavos: number;
  costoMpCentavos: number;
  netoPlataformaCentavos: number;
  conciliacionEstado: EstadoConciliacionEnvio | null;
  reembolsoCentavos: number;
  esAjusteSinEnvio: boolean;
  nota: string | null;
};

export type TotalesDetalleSaldoAdmin = {
  cantidadViajes: number;
  cobradoCentavos: number;
  comisionCentavos: number;
  saldoSinPagarCentavos: number;
  plusCentavos: number;
  cargoCancelacionCentavos: number;
  ajusteCentavos: number;
  costoMpCentavos: number;
  netoPlataformaCentavos: number;
  costoMpPorcentaje: number;
  enviosARevisar: number;
};

export type ReembolsoPostPagoAviso = {
  pagoId: string;
  pagoReferencia: string | null;
  pagoPagadoEn: string | null;
  envioId: string;
  numeroComprobante: string;
  reembolsoId: string;
  reembolsoEstado: string;
  reembolsoMontoCentavos: number;
  reembolsoCreadoEn: string;
  motivo: string;
};

export type PagoMotociclistaAdminResumen = {
  id: string;
  montoCentavos: number;
  hasta: string | null;
  creadoEn: string;
  destinoTipo: TipoDestinoCobro;
  destinoCvuCbu: string | null;
  destinoAlias: string | null;
  destinoTitular: string;
  destinoCuilCuit: string | null;
  estado: EstadoPagoMotociclista;
  referenciaOperacion: string | null;
  pagadoEn: string | null;
  anuladoEn: string | null;
  motivoAnulacion: string | null;
  avisoCambioDatosEn: string | null;
  cantidadViajes: number;
  cantidadMovimientos?: number;
  reembolsosPostPagoCount: number;
};

export type DetalleSaldoMotociclistaAdminData = {
  perfilId: string;
  nombre: string;
  hasta: string;
  corteGeneradoEn: string;
  datosCobro: DatosCobroResumen;
  ultimoCambioDatosEn: string | null;
  asientos: AsientoSaldoAdminItem[];
  totales: TotalesDetalleSaldoAdmin;
  reembolsosPostPago: ReembolsoPostPagoAviso[];
  pagos: PagoMotociclistaAdminResumen[];
};

export type ViajePagoMotociclistaItem = {
  fecha: string;
  diaBa: string;
  numeroComprobante: string | null;
  tipo: string;
  estadoFinal: string;
  montoCentavos: number;
  plusCentavos: number;
  esAjuste: boolean;
  nota: string | null;
};

export type PagoMotociclistaItem = {
  id: string;
  estado: 'por_transferir' | 'pagado';
  montoCentavos: number;
  hasta: string | null;
  creadoEn: string;
  pagadoEn: string | null;
  referenciaOperacion: string | null;
  viajes: ViajePagoMotociclistaItem[];
};

/**
 * Vista del Motociclista (P-06 estricto): sin monto cobrado, comisión, costo MP ni datos del cliente.
 */
export type PagosMotociclistaData = {
  saldoSinPagarCentavos: number;
  porTransferirCentavos: number;
  pagadoCentavos: number;
  viajesSinPagar: ViajePagoMotociclistaItem[];
  totalPagos: number;
  pagos: PagoMotociclistaItem[];
};

export type PagoExportRow = {
  id: string;
  nombre: string;
  titularNombre: string;
  destinoTipo: string;
  destinoValor: string;
  cuilCuit: string | null;
  montoCentavos: number;
  estado: string;
  fecha: string;
  referenciaOperacion: string | null;
};

export type CerrarPagoResult = {
  id: string;
  perfilId: string;
  montoCentavos: number;
  hasta: string | null;
  creadoEn: string;
  destinoTipo: TipoDestinoCobro;
  destinoCvuCbu: string | null;
  destinoAlias: string | null;
  destinoTitular: string;
  destinoCuilCuit: string | null;
  estado: EstadoPagoMotociclista;
  avisoCambioDatosEn: string | null;
  cantidadMovimientos: number;
};

export type ConfirmarPagoResult = {
  id: string;
  perfilId: string;
  montoCentavos: number;
  estado: EstadoPagoMotociclista;
  referenciaOperacion: string;
  pagadoEn: string;
};

export type AnularPagoResult = {
  id: string;
  estado: EstadoPagoMotociclista;
  anuladoEn: string;
  motivoAnulacion: string;
  movimientosLiberados: number;
};
