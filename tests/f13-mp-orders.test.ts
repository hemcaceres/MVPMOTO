import assert from 'node:assert/strict';
import { MPServerError, Order } from 'mercadopago';
import { MPBadRequestError } from 'mercadopago/dist/utils/errors';
import {
  construirCuerpoOrderMp,
  construirCuerpoReembolsoMp,
  crearCobroMpLive,
  duracionIsoMinutos,
  ejecutarReembolsoMpLive,
  normalizarEstadoPagoOrderMp,
  normalizarEstadoReembolsoMp,
  obtenerCobroMpLive,
  pagoDesdeOrderMp,
} from '../integrations/mercadopago/client';
import {
  pagoCcIdDesdeReferencia,
  referenciaPagoCuentaCorriente,
} from '../integrations/mercadopago/referencia';
import { MpError } from '../integrations/mercadopago/types';

// F-13 (T-002): cobro con la API de Orders de Mercado Pago. Pruebas técnicas sin red: las funciones
// puras y el cliente con los métodos de `Order` simulados.

const ENVIO = '5f0c3c1e-8a7b-4b52-9d43-2f6f0e2a1b11';
const TOKEN = 'token-de-prueba';

async function run() {
  // --- AC-001: cuerpo de la Order ---
  assert.equal(duracionIsoMinutos(29.4), 'PT30M');
  assert.equal(duracionIsoMinutos(0.2), 'PT1M');
  assert.equal(duracionIsoMinutos(-5), 'PT1M');

  const input = {
    envioId: ENVIO,
    titulo: 'motoEnvios — Caja chica',
    precioCentavos: 250050,
    payerEmail: 'particular@example.test',
    backUrls: { success: 'https://app/s', failure: 'https://app/f', pending: 'https://app/p' },
    expiracionMinutos: 12.5,
    idempotencyKey: 'idem-1',
  };
  const cuerpo = construirCuerpoOrderMp(input);
  assert.equal(cuerpo.type, 'online');
  assert.equal(cuerpo.processing_mode, 'manual');
  assert.equal(cuerpo.total_amount, '2500.50');
  assert.equal(cuerpo.items.length, 1);
  assert.equal(cuerpo.items[0].unit_price, cuerpo.total_amount, 'el ítem suma el total');
  assert.equal(cuerpo.items[0].quantity, 1);
  assert.equal(cuerpo.items[0].title, 'motoEnvios — Caja chica');
  assert.equal(cuerpo.external_reference, ENVIO);
  assert.equal(cuerpo.expiration_time, 'PT13M');
  assert.deepEqual(cuerpo.payer, { email: 'particular@example.test' });
  assert.equal(cuerpo.config.online.success_url, 'https://app/s');
  assert.equal(cuerpo.config.online.failure_url, 'https://app/f');
  assert.equal(cuerpo.config.online.pending_url, 'https://app/p');
  assert.equal(cuerpo.config.online.auto_return, 'approved');
  assert.equal(cuerpo.config.online.retries.allowed, true, 'AC-003: se puede reintentar tras un rechazo');
  assert.equal('notification_url' in cuerpo, false, 'el webhook se configura en el panel');
  assert.equal(construirCuerpoOrderMp({ ...input, payerEmail: undefined }).payer, undefined);

  // --- AC-002/AC-003: traducción de la Order al pago ---
  const orderAprobada = {
    id: 'ORDTST01ABC',
    status: 'processed',
    status_detail: 'accredited',
    external_reference: ENVIO,
    total_amount: '2500.50',
    currency: 'ARS',
    transactions: {
      payments: [
        { id: 'PAY01VIEJO', status: 'rejected', status_detail: 'cc_rejected_other_reason', amount: '2500.50' },
        // La API de Orders informa el pago aprobado como `processed` (visto en la prueba T-007).
        { id: 'PAY01NUEVO', status: 'processed', status_detail: 'accredited', amount: '2500.50', paid_amount: '2500.50' },
      ],
    },
  };
  const pago = pagoDesdeOrderMp(orderAprobada, 'ORDTST01ABC');
  assert.ok(pago);
  assert.equal(pago.mpOrderId, 'ORDTST01ABC');
  assert.equal(pago.mpPaymentId, 'PAY01NUEVO', 'usa la última transacción de pago');
  assert.equal(pago.estado, 'approved');
  assert.equal(pago.estadoDetalle, 'accredited');
  assert.equal(pago.montoCentavos, 250050);
  assert.equal(pago.moneda, 'ARS');
  assert.equal(pago.envioId, ENVIO);
  assert.equal(pago.payloadResumen.mp_order_id, 'ORDTST01ABC', 'el trigger de 0025 copia la Order');

  const rechazada = pagoDesdeOrderMp(
    {
      id: 'ORDTST01REJ',
      status: 'failed',
      status_detail: 'rejected_by_issuer',
      external_reference: ENVIO,
      total_amount: '100.00',
      transactions: { payments: [{ id: 'PAY01REJ', status: 'failed', status_detail: 'cc_rejected_other_reason' }] },
    },
    'ORDTST01REJ'
  );
  assert.equal(rechazada?.estado, 'rejected');

  // Estados de pago de la API de Orders → estados que usa la app
  assert.equal(normalizarEstadoPagoOrderMp('processed'), 'approved');
  assert.equal(normalizarEstadoPagoOrderMp('failed'), 'rejected');
  assert.equal(normalizarEstadoPagoOrderMp('canceled'), 'cancelled');
  assert.equal(normalizarEstadoPagoOrderMp('expired'), 'cancelled');
  assert.equal(normalizarEstadoPagoOrderMp('action_required'), 'pending');
  assert.equal(normalizarEstadoPagoOrderMp('refunded'), 'refunded');
  assert.equal(normalizarEstadoPagoOrderMp(undefined), 'unknown');
  assert.equal(rechazada?.montoCentavos, 10000, 'sin paid_amount ni amount usa total_amount');

  assert.equal(
    pagoDesdeOrderMp({ id: 'ORDTST01NEW', status: 'created', external_reference: ENVIO }, 'ORDTST01NEW'),
    null,
    'una Order sin transacción de pago no registra nada'
  );

  // --- AC-004/AC-005: cuerpo del reembolso ---
  const baseReembolso = { mpOrderId: 'ORDTST01ABC', mpPaymentId: 'PAY01NUEVO', idempotencyKey: 'reembolso:x' };
  assert.equal(construirCuerpoReembolsoMp({ ...baseReembolso }), undefined, 'sin monto: total');
  assert.equal(
    construirCuerpoReembolsoMp({ ...baseReembolso, montoCentavos: 250050, montoPagoCentavos: 250050 }),
    undefined,
    'monto igual al pagado: total'
  );
  assert.deepEqual(
    construirCuerpoReembolsoMp({ ...baseReembolso, montoCentavos: 200000, montoPagoCentavos: 250050 }),
    { transactions: [{ id: 'PAY01NUEVO', amount: '2000.00' }] },
    'monto menor: parcial sobre la transacción'
  );

  assert.equal(normalizarEstadoReembolsoMp('processed'), 'approved');
  assert.equal(normalizarEstadoReembolsoMp('Approved'), 'approved');
  assert.equal(normalizarEstadoReembolsoMp('refunded'), 'approved');
  assert.equal(normalizarEstadoReembolsoMp('failed'), 'rejected');
  assert.equal(normalizarEstadoReembolsoMp('canceled'), 'cancelled');
  assert.equal(normalizarEstadoReembolsoMp('in_process'), 'in_process');
  assert.equal(normalizarEstadoReembolsoMp(undefined), '');

  // --- Cliente con Order simulado ---
  const proto = Order.prototype as unknown as Record<string, unknown>;
  const original = { create: proto.create, get: proto.get, refund: proto.refund };
  const llamadas: Array<{ metodo: string; arg: Record<string, unknown> }> = [];
  try {
    proto.create = async (arg: Record<string, unknown>) => {
      llamadas.push({ metodo: 'create', arg });
      return { id: 'ORDTST01NEW', checkout_url: 'https://www.mercadopago.com.ar/checkout/v1/redirect?order_id=ORDTST01NEW' };
    };
    const cobro = await crearCobroMpLive(input, TOKEN);
    assert.equal(cobro.orderId, 'ORDTST01NEW');
    assert.ok(cobro.checkoutUrl.startsWith('https://www.mercadopago.com.ar/'));
    assert.equal(cobro.mode, 'live');
    const create = llamadas.find((l) => l.metodo === 'create')!;
    assert.deepEqual(create.arg.requestOptions, { idempotencyKey: 'idem-1' });
    assert.equal((create.arg.body as { total_amount: string }).total_amount, '2500.50');

    proto.create = async () => ({ id: 'ORDTST01NEW' });
    await assert.rejects(crearCobroMpLive(input, TOKEN), (e: unknown) => e instanceof MpError && e.code === 'MP_ERROR');

    proto.create = async () => {
      throw new MPServerError({ status: 500, message: 'internal_error' });
    };
    await assert.rejects(
      crearCobroMpLive(input, TOKEN),
      (e: unknown) => e instanceof MpError && e.code === 'MP_TRANSITORIO' && e.transient
    );

    proto.get = async (arg: Record<string, unknown>) => {
      llamadas.push({ metodo: 'get', arg });
      return orderAprobada;
    };
    const consultado = await obtenerCobroMpLive('ORDTST01ABC', TOKEN);
    assert.equal(consultado?.estado, 'approved');
    assert.equal(llamadas.find((l) => l.metodo === 'get')!.arg.id, 'ORDTST01ABC');

    proto.get = async () => {
      throw new MPServerError({ status: 503, message: 'unavailable' });
    };
    await assert.rejects(obtenerCobroMpLive('ORDTST01ABC', TOKEN), (e: unknown) => e instanceof MpError && e.transient);

    proto.refund = async (arg: Record<string, unknown>) => {
      llamadas.push({ metodo: 'refund', arg });
      return {
        id: 'ORDTST01ABC',
        status: 'processed',
        status_detail: 'partially_refunded',
        transactions: {
          payments: [{ id: 'PAY01NUEVO', status: 'approved' }],
          refunds: [{ id: 'REF01X', transaction_id: 'PAY01NUEVO', amount: '2000.00', status: 'processed' }],
        },
      };
    };
    const reembolso = await ejecutarReembolsoMpLive(
      { ...baseReembolso, montoCentavos: 200000, montoPagoCentavos: 250050 },
      TOKEN
    );
    assert.deepEqual(reembolso, { mpRefundId: 'REF01X', estado: 'approved', montoCentavos: 200000 });
    const refund = llamadas.find((l) => l.metodo === 'refund')!;
    assert.equal(refund.arg.id, 'ORDTST01ABC');
    assert.deepEqual(refund.arg.requestOptions, { idempotencyKey: 'reembolso:x' });
    assert.deepEqual(refund.arg.body, { transactions: [{ id: 'PAY01NUEVO', amount: '2000.00' }] });

    proto.refund = async () => {
      throw new MPBadRequestError({ status: 400, message: 'Refund amount exceeds the available amount', error: 'refund_amount_exceeds' });
    };
    await assert.rejects(ejecutarReembolsoMpLive(baseReembolso, TOKEN), (e: unknown) => {
      assert.ok(e instanceof MpError);
      assert.equal(e.code, 'MP_ERROR');
      assert.equal(e.transient, false);
      assert.match(e.message, /MP 400: Refund amount exceeds/);
      assert.equal(e.message.includes(TOKEN), false, 'el error no incluye el token');
      return true;
    });
  } finally {
    Object.assign(proto, original);
  }

  // ERR-F17-T07-01: la API de Orders rechaza `external_reference` con caracteres fuera de
  // letras, números, `-` y `_` (`cc:<uuid>` fallaba en producción con «does not match pattern»).
  const PATRON_REFERENCIA_MP = /^[A-Za-z0-9_-]{1,64}$/;
  const refCc = referenciaPagoCuentaCorriente(ENVIO);
  assert.equal(refCc, `cc_${ENVIO}`);
  assert.match(refCc, PATRON_REFERENCIA_MP, 'la referencia de pago de cuenta corriente es válida para Orders');
  assert.match(
    String(construirCuerpoOrderMp({ ...input, envioId: refCc }).external_reference),
    PATRON_REFERENCIA_MP
  );
  assert.equal(pagoCcIdDesdeReferencia(refCc), ENVIO);
  assert.equal(pagoCcIdDesdeReferencia(ENVIO), null, 'un envío no se confunde con un pago de cuenta corriente');
  assert.equal(pagoCcIdDesdeReferencia(`cc:${ENVIO}`), null);
  assert.equal(pagoCcIdDesdeReferencia(null), null);

  // --- F-18: devoluciones y contracargos leídos de la Order ---
  assert.equal(pago.montoDevueltoCentavos, 0, 'un pago sin reembolsos no tiene devuelto');
  assert.equal(pago.contracargo, false);

  const parcial = pagoDesdeOrderMp(
    {
      ...orderAprobada,
      status_detail: 'partially_refunded',
      transactions: {
        payments: [{ id: 'PAY01NUEVO', status: 'processed', status_detail: 'partially_refunded', amount: '2500.50', paid_amount: '2500.50' }],
        refunds: [
          { id: 'REF1', transaction_id: 'PAY01NUEVO', status: 'processed', amount: '500.00' },
          { id: 'REF2', transaction_id: 'PAY01NUEVO', status: 'processed', amount: '250.25' },
          { id: 'REF3', transaction_id: 'PAY01NUEVO', status: 'failed', amount: '100.00' },
          { id: 'REF4', transaction_id: 'OTRO', status: 'processed', amount: '999.00' },
        ],
      },
    } as unknown as Parameters<typeof pagoDesdeOrderMp>[0],
    'ORDTST01ABC'
  );
  assert.ok(parcial);
  assert.equal(parcial.estado, 'approved');
  assert.equal(parcial.montoDevueltoCentavos, 75025, 'suma sólo reembolsos acreditados de esta transacción');
  assert.equal(parcial.contracargo, false);

  const total = pagoDesdeOrderMp(
    {
      ...orderAprobada,
      status: 'refunded',
      status_detail: 'refunded',
      transactions: {
        payments: [{ id: 'PAY01NUEVO', status: 'refunded', status_detail: 'refunded', amount: '2500.50', paid_amount: '0' }],
      },
    } as unknown as Parameters<typeof pagoDesdeOrderMp>[0],
    'ORDTST01ABC'
  );
  assert.ok(total);
  assert.equal(total.estado, 'refunded');
  assert.equal(total.montoCentavos, 250050, 'con paid_amount en 0 usa el monto de la transacción');
  assert.equal(total.montoDevueltoCentavos, 250050, 'refunded sin detalle = todo lo pagado');

  const contracargo = pagoDesdeOrderMp(
    {
      ...orderAprobada,
      status: 'charged_back',
      status_detail: 'in_process',
      transactions: {
        payments: [{ id: 'PAY01NUEVO', status: 'charged_back', status_detail: 'in_process', amount: '2500.50', paid_amount: '2500.50' }],
      },
    } as unknown as Parameters<typeof pagoDesdeOrderMp>[0],
    'ORDTST01ABC'
  );
  assert.ok(contracargo);
  assert.equal(contracargo.contracargo, true);
  assert.equal(contracargo.estado, 'charged_back');

  console.log('OK: F-13 cobro, consulta y reembolsos con la API de Orders.');
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
