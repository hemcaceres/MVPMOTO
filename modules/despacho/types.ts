import type { Database } from '@/lib/database.types';

export type TareaSalienteRow = Database['public']['Tables']['tareas_salientes']['Row'];

export type DespachoResumen = {
  tomadas: number;
  completadas: number;
  reintentadas: number;
  fallidas: number;
  liberadas: number;
  descartadas: number;
  presupuestoAgotado: boolean;
};

export type DespacharOutboxOptions = {
  limite?: number;
  leaseSegundos?: number;
  timeBudgetMs?: number;
  onBeforeReconciliarReembolso?: (reembolsoId: string) => void | Promise<void>;
};
