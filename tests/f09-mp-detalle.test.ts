import assert from 'node:assert/strict';
import { MPBadRequestError } from 'mercadopago/dist/utils/errors';
import { detalleErrorMp } from '../integrations/mercadopago/client';

// F-09 (T-008): el error de reembolso guarda en ultimo_error un resumen corto, sin secretos,
// de lo que respondió Mercado Pago, para poder diagnosticar desde el panel o la base.
assert.equal(
  detalleErrorMp(new MPBadRequestError({ status: 400, message: 'Invalid   refund\namount', error: 'bad_request' })),
  'MP 400: Invalid refund amount'
);
assert.equal(detalleErrorMp(new Error('timeout')), 'timeout');
assert.equal(detalleErrorMp(null), '');
assert.equal(detalleErrorMp({ status: 403, message: 'x'.repeat(400) }).length, 160);

console.log('OK: detalleErrorMp resume el error de Mercado Pago sin secretos.');
