import type {
  EstadoCuentaCorriente,
  PagoCuentaCorrienteItem,
  ResumenCuentaCorrienteComercio,
} from '@/modules/liquidacion/types';

export type { EstadoCuentaCorriente, PagoCuentaCorrienteItem, ResumenCuentaCorrienteComercio };

export type FiltroCuentasComerciosAdmin = 'todos' | 'alerta';

export type CuentaCorrienteAdminEstadoItem = {
  perfilId: string;
  nombreComercio: string;
  cuit: string;
  contactoNombre: string;
  estado: EstadoCuentaCorriente;
  motivo: string | null;
  actualizadaEn: string | null;
  topePropioCentavos: number | null;
  topeGeneralCentavos: number;
  topeCentavos: number;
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
  ultimoPagoEn: string | null;
};

export type ListadoEstadoCuentasComerciosAdmin = {
  filtro: FiltroCuentasComerciosAdmin;
  ccTopeGeneralCentavos: number;
  ccDiaVencimiento: number;
  ccUmbralAvisoPct: number;
  items: CuentaCorrienteAdminEstadoItem[];
};

export type CobroCuentaCorrienteResult = {
  pagoCcId: string;
  orderId: string;
  checkoutUrl: string;
  mode: 'stub' | 'live';
  montoCentavos: number;
};

export type PagoCcSandboxLocal = {
  id: string;
  estado: string;
  montoCentavos: number;
  mpOrderId: string | null;
};

export type ConfigCuentaCorrienteAdmin = {
  ccTopeGeneralCentavos: number;
  ccDiaVencimiento: number;
  ccUmbralAvisoPct: number;
  actualizadoEn: string;
};
