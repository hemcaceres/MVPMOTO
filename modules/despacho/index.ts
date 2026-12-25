import { ejecutarReembolsoMp, isMpStubAllowed, MpError } from '@/integrations/mercadopago';
import {
  enviarWebPush,
  WebPushError,
  type PushNotificationPayload,
} from '@/integrations/webpush';
import { createAdminClient } from '@/lib/supabase/admin';
import { enviarEmailTransaccional } from '@/modules/notificaciones/email';
import type {
  DespacharOutboxOptions,
  DespachoResumen,
  TareaSalienteRow,
} from './types';
import { MARCA } from '@/lib/marca';

export const DESPACHO_TIME_BUDGET_MS = 20_000;
export const DESPACHO_LEASE_SEGUNDOS = 120;
export const WEBPUSH_TIMEOUT_MS = 5_000;
export const MP_REEMBOLSO_TIMEOUT_MS = 10_000;

const FORBIDDEN_PAYLOAD_KEYS = new Set([
  'pin',
  'pin_visible',
  'telefono',
  'destinatario_telefono',
  'motociclista_telefono',
  'dni_numero',
  'cvu_cbu',
]);

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timeout (${ms} ms) en ${label}`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function sanitizePushPayload(raw: unknown): PushNotificationPayload {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!FORBIDDEN_PAYLOAD_KEYS.has(key)) {
      clean[key] = value;
    }
  }
  const rawUrl = typeof clean.url === 'string' ? clean.url.trim() : '/';
  const safeUrl = rawUrl.startsWith('/') && !rawUrl.startsWith('//') ? rawUrl : '/';

  return {
    evento: typeof clean.evento === 'string' ? clean.evento : 'aviso',
    titulo: typeof clean.titulo === 'string' ? clean.titulo : MARCA,
    cuerpo: typeof clean.cuerpo === 'string' ? clean.cuerpo : 'Tenés una novedad en tu envío.',
    url: safeUrl,
    envio_id: typeof clean.envio_id === 'string' ? clean.envio_id : undefined,
    oferta_id: typeof clean.oferta_id === 'string' ? clean.oferta_id : undefined,
    reembolso_id: typeof clean.reembolso_id === 'string' ? clean.reembolso_id : undefined,
    distancia_al_origen_m:
      typeof clean.distancia_al_origen_m === 'number' ? clean.distancia_al_origen_m : undefined,
  };
}

async function procesarReembolso(
  admin: ReturnType<typeof createAdminClient>,
  tarea: TareaSalienteRow,
  resumen: DespachoResumen,
  options?: DespacharOutboxOptions
): Promise<void> {
  if (!tarea.reembolso_id) {
    await admin.rpc('fallar_tarea_saliente', {
      p_tarea_id: tarea.id,
      p_error: 'Tarea de reembolso sin reembolso_id.',
      p_reintentable: false,
    });
    resumen.fallidas += 1;
    return;
  }

  const { data: reembolso, error: remErr } = await admin
    .from('reembolsos')
    .select('id, envio_id, pago_id, motivo, monto_centavos, estado, idempotency_key')
    .eq('id', tarea.reembolso_id)
    .maybeSingle();

  if (remErr || !reembolso) {
    await admin.rpc('fallar_tarea_saliente', {
      p_tarea_id: tarea.id,
      p_error: 'Reembolso no encontrado en base de datos.',
      p_reintentable: false,
    });
    resumen.fallidas += 1;
    return;
  }

  if (reembolso.estado === 'aprobado') {
    await admin.rpc('completar_tarea_saliente', { p_tarea_id: tarea.id });
    resumen.completadas += 1;
    return;
  }

  const { data: pago, error: pagoErr } = await admin
    .from('pagos')
    .select('mp_payment_id, mp_order_id, monto_centavos')
    .eq('id', reembolso.pago_id)
    .maybeSingle();

  if (pagoErr || !pago?.mp_payment_id) {
    await admin.rpc('reconciliar_reembolso_despacho', {
      p_reembolso_id: reembolso.id,
      p_tarea_id: tarea.id,
      p_estado: 'fallido',
      p_error_detalle: 'Pago asociado sin mp_payment_id.',
      p_reintentable: false,
    });
    resumen.fallidas += 1;
    return;
  }

  // F-13: el reembolso se pide sobre la Order. En `stub` no hay Orders: el id del pago simulado hace de Order.
  const mpOrderId = pago.mp_order_id ?? (isMpStubAllowed() ? pago.mp_payment_id : null);
  if (!mpOrderId) {
    await admin.rpc('reconciliar_reembolso_despacho', {
      p_reembolso_id: reembolso.id,
      p_tarea_id: tarea.id,
      p_estado: 'fallido',
      p_error_detalle:
        'Pago sin mp_order_id (anterior a la API de Orders): reembolsarlo a mano en Mercado Pago.',
      p_reintentable: false,
    });
    resumen.fallidas += 1;
    return;
  }

  let mpRes;
  try {
    mpRes = await withTimeout(
      ejecutarReembolsoMp({
        mpOrderId,
        mpPaymentId: pago.mp_payment_id,
        montoCentavos: reembolso.monto_centavos,
        montoPagoCentavos: pago.monto_centavos,
        idempotencyKey: reembolso.idempotency_key,
      }),
      MP_REEMBOLSO_TIMEOUT_MS,
      'ejecutarReembolsoMp'
    );
  } catch (error) {
    const isTransient =
      (error instanceof MpError && error.transient) ||
      (error instanceof Error && error.message.startsWith('Timeout ('));
    const isRejected = error instanceof MpError && error.code === 'MP_RECHAZADO';
    const message = error instanceof Error ? error.message : 'Error al ejecutar reembolso.';

    const { data: recData } = await admin.rpc('reconciliar_reembolso_despacho', {
      p_reembolso_id: reembolso.id,
      p_tarea_id: tarea.id,
      p_estado: isRejected ? 'rechazado' : isTransient ? 'pendiente' : 'fallido',
      p_error_detalle: message,
      p_reintentable: isTransient,
    });

    const tareaEstado =
      recData && typeof recData === 'object' && 'tarea_estado' in recData
        ? String((recData as { tarea_estado?: unknown }).tarea_estado)
        : isTransient
          ? 'pendiente'
          : 'fallida';

    if (tareaEstado === 'pendiente') {
      resumen.reintentadas += 1;
    } else {
      resumen.fallidas += 1;
    }
    return;
  }

  if (options?.onBeforeReconciliarReembolso) {
    await options.onBeforeReconciliarReembolso(reembolso.id);
  }

  const estadoMp = mpRes.estado.trim().toLowerCase();
  if (estadoMp === 'rejected' || estadoMp === 'cancelled') {
    await admin.rpc('reconciliar_reembolso_despacho', {
      p_reembolso_id: reembolso.id,
      p_tarea_id: tarea.id,
      p_estado: 'rechazado',
      p_error_detalle: `Mercado Pago devolvió estado terminal de rechazo (${estadoMp}).`,
      p_reintentable: false,
    });
    resumen.fallidas += 1;
    return;
  }

  if (estadoMp !== 'approved') {
    const detalleTransitorio = estadoMp
      ? `Reembolso en estado transitorio en Mercado Pago (${estadoMp}).`
      : 'Mercado Pago devolvió un estado vacío para el reembolso.';
    const { data: recData } = await admin.rpc('reconciliar_reembolso_despacho', {
      p_reembolso_id: reembolso.id,
      p_tarea_id: tarea.id,
      p_estado: 'pendiente',
      p_error_detalle: detalleTransitorio,
      p_reintentable: true,
    });
    const tareaEstado =
      recData && typeof recData === 'object' && 'tarea_estado' in recData
        ? String((recData as { tarea_estado?: unknown }).tarea_estado)
        : 'pendiente';
    if (tareaEstado === 'pendiente') {
      resumen.reintentadas += 1;
    } else {
      resumen.fallidas += 1;
    }
    return;
  }

  const { data: recData, error: recErr } = await admin.rpc('reconciliar_reembolso_despacho', {
    p_reembolso_id: reembolso.id,
    p_tarea_id: tarea.id,
    p_estado: 'aprobado',
    p_mp_refund_id: mpRes.mpRefundId,
  });
  const recOk =
    !recErr &&
    !(recData && typeof recData === 'object' && 'ok' in recData && (recData as { ok?: unknown }).ok === false);
  if (!recOk) {
    const recErrMsg =
      recErr?.message ??
      (recData && typeof recData === 'object' && 'error' in recData
        ? String((recData as { error?: unknown }).error)
        : 'Error al reconciliar reembolso aprobado.');
    await admin.rpc('fallar_tarea_saliente', {
      p_tarea_id: tarea.id,
      p_error: recErrMsg,
      p_reintentable: true,
    });
    resumen.reintentadas += 1;
    return;
  }
  resumen.completadas += 1;
}

async function esPushOfertaObsoleta(
  admin: ReturnType<typeof createAdminClient>,
  tarea: TareaSalienteRow
): Promise<boolean> {
  if (!tarea.envio_id || !tarea.oferta_id) {
    return true;
  }

  const [{ data: envio }, { data: oferta }] = await Promise.all([
    admin.from('envios').select('estado').eq('id', tarea.envio_id).maybeSingle(),
    admin.from('ofertas').select('estado').eq('id', tarea.oferta_id).maybeSingle(),
  ]);

  if (!envio || envio.estado !== 'buscando') {
    return true;
  }
  if (!oferta || oferta.estado !== 'pendiente') {
    return true;
  }
  return false;
}

async function procesarPush(
  admin: ReturnType<typeof createAdminClient>,
  tarea: TareaSalienteRow,
  resumen: DespachoResumen
): Promise<void> {
  if (tarea.tipo === 'push_oferta') {
    const obsoleta = await esPushOfertaObsoleta(admin, tarea);
    if (obsoleta) {
      await admin.rpc('completar_tarea_saliente', { p_tarea_id: tarea.id });
      resumen.descartadas += 1;
      resumen.completadas += 1;
      return;
    }
  }

  if (!tarea.destinatario_id) {
    await admin.rpc('completar_tarea_saliente', { p_tarea_id: tarea.id });
    resumen.completadas += 1;
    return;
  }

  const { data: suscripciones, error: subErr } = await admin
    .from('suscripciones_push')
    .select('id, endpoint, p256dh, auth')
    .eq('perfil_id', tarea.destinatario_id)
    .eq('activa', true);

  if (subErr) {
    await admin.rpc('fallar_tarea_saliente', {
      p_tarea_id: tarea.id,
      p_error: 'Error al consultar suscripciones push.',
      p_reintentable: true,
    });
    resumen.reintentadas += 1;
    return;
  }

  if (!suscripciones || suscripciones.length === 0) {
    if (tarea.tipo === 'pago_motociclista_confirmado') {
      const { data: emails, error: emailErr } = await admin.rpc('obtener_email_perfil', {
        p_perfil_id: tarea.destinatario_id,
      });
      const dest = !emailErr && Array.isArray(emails) && emails.length > 0 ? emails[0] : null;
      if (dest && typeof dest.email === 'string' && dest.email.trim().length > 0) {
        const payload = sanitizePushPayload(tarea.payload);
        const mailRes = await enviarEmailTransaccional({
          to: [{ email: dest.email.trim(), name: String(dest.nombre ?? 'Motociclista') }],
          subject: payload.titulo,
          textContent: `${payload.cuerpo}\n\nPodés ver el detalle en tu sección Ganancias.`,
          htmlContent: `<div style="font-family:sans-serif;line-height:1.5;color:#111827;"><h2 style="margin:0 0 8px;">${escapeHtml(payload.titulo)}</h2><p>${escapeHtml(payload.cuerpo)}</p><p>Podés ver el detalle en tu sección <strong>Ganancias</strong>.</p></div>`,
        });
        if (!mailRes.ok && mailRes.transient) {
          const { data: failRes } = await admin.rpc('fallar_tarea_saliente', {
            p_tarea_id: tarea.id,
            p_error: mailRes.motivo ?? 'Error transitorio al enviar mail de pago.',
            p_reintentable: true,
          });
          const estado =
            failRes && typeof failRes === 'object' && 'estado' in failRes
              ? String((failRes as { estado?: unknown }).estado)
              : 'pendiente';
          if (estado === 'fallida') {
            resumen.fallidas += 1;
          } else {
            resumen.reintentadas += 1;
          }
          return;
        }
      }
    }
    await admin.rpc('completar_tarea_saliente', { p_tarea_id: tarea.id });
    resumen.completadas += 1;
    return;
  }

  const payload = sanitizePushPayload(tarea.payload);
  let hasTransientError = false;
  let hasPermanentError = false;
  let lastError = '';

  const enviadasOk: string[] = [];

  for (const sub of suscripciones) {
    try {
      await enviarWebPush(sub, payload, WEBPUSH_TIMEOUT_MS);
      enviadasOk.push(sub.id);
    } catch (error) {
      if (error instanceof WebPushError && error.gone) {
        await admin.rpc('invalidar_suscripcion_push', { p_suscripcion_id: sub.id });
        continue;
      }
      if (error instanceof WebPushError && error.transient) {
        hasTransientError = true;
        lastError = error.message;
        continue;
      }
      hasPermanentError = true;
      lastError = error instanceof Error ? error.message : 'Error al enviar Web Push.';
    }
  }

  if (enviadasOk.length > 0) {
    // Registro de último envío aceptado por el servicio push (best-effort: si
    // falla no cambia el resultado de la tarea).
    await admin
      .from('suscripciones_push')
      .update({ ultimo_envio_en: new Date().toISOString() })
      .in('id', enviadasOk)
      .then(
        () => undefined,
        () => undefined
      );
  }

  if (hasTransientError) {
    const { data: failRes } = await admin.rpc('fallar_tarea_saliente', {
      p_tarea_id: tarea.id,
      p_error: lastError || 'Error transitorio Web Push.',
      p_reintentable: true,
    });
    const estado =
      failRes && typeof failRes === 'object' && 'estado' in failRes
        ? String((failRes as { estado?: unknown }).estado)
        : 'pendiente';
    if (estado === 'fallida') {
      resumen.fallidas += 1;
    } else {
      resumen.reintentadas += 1;
    }
    return;
  }

  if (hasPermanentError) {
    await admin.rpc('fallar_tarea_saliente', {
      p_tarea_id: tarea.id,
      p_error: lastError || 'Error permanente Web Push.',
      p_reintentable: false,
    });
    resumen.fallidas += 1;
    return;
  }

  await admin.rpc('completar_tarea_saliente', { p_tarea_id: tarea.id });
  resumen.completadas += 1;
}

async function procesarAvisoCuentaCorriente(
  admin: ReturnType<typeof createAdminClient>,
  tarea: TareaSalienteRow,
  resumen: DespachoResumen
): Promise<void> {
  if (!tarea.destinatario_id) {
    await admin.rpc('completar_tarea_saliente', { p_tarea_id: tarea.id });
    resumen.completadas += 1;
    return;
  }

  const rawPayload =
    tarea.payload && typeof tarea.payload === 'object' && !Array.isArray(tarea.payload)
      ? (tarea.payload as Record<string, unknown>)
      : {};
  const canalRaw = typeof rawPayload.canal === 'string' ? rawPayload.canal : 'push_y_email';
  const enviarPush = canalRaw !== 'email';
  const enviarEmail = canalRaw !== 'push';
  const pushYaEnviado = rawPayload.push_enviado === true;
  const emailYaEnviado = rawPayload.email_enviado === true;
  const payload = sanitizePushPayload(tarea.payload);
  const emailAsunto =
    typeof rawPayload.email_asunto === 'string' && rawPayload.email_asunto.trim().length > 0
      ? rawPayload.email_asunto.trim()
      : `${payload.titulo} — ${MARCA}`;
  // F-19: los avisos de envíos usan su propio pie (por defecto, el de cuenta corriente).
  const emailPie =
    typeof rawPayload.email_pie === 'string' && rawPayload.email_pie.trim().length > 0
      ? rawPayload.email_pie.trim()
      : null;

  let pushTransientError = false;
  let emailTransientError = false;
  let lastError = '';

  if (enviarPush && !pushYaEnviado) {
    const { data: suscripciones, error: subErr } = await admin
      .from('suscripciones_push')
      .select('id, endpoint, p256dh, auth')
      .eq('perfil_id', tarea.destinatario_id)
      .eq('activa', true);

    if (subErr) {
      pushTransientError = true;
      lastError = 'Error al consultar suscripciones push.';
    } else if (suscripciones && suscripciones.length > 0) {
      const enviadasOk: string[] = [];
      for (const sub of suscripciones) {
        try {
          await enviarWebPush(sub, payload, WEBPUSH_TIMEOUT_MS);
          enviadasOk.push(sub.id);
        } catch (error) {
          if (error instanceof WebPushError && error.gone) {
            await admin.rpc('invalidar_suscripcion_push', { p_suscripcion_id: sub.id });
            continue;
          }
          if (error instanceof WebPushError && error.transient) {
            pushTransientError = true;
            lastError = error.message;
          }
        }
      }
      if (enviadasOk.length > 0) {
        await admin
          .from('suscripciones_push')
          .update({ ultimo_envio_en: new Date().toISOString() })
          .in('id', enviadasOk)
          .then(
            () => undefined,
            () => undefined
          );
      }
    }
  }

  if (enviarEmail && !emailYaEnviado) {
    const { data: emails, error: emailErr } = await admin.rpc('obtener_email_perfil', {
      p_perfil_id: tarea.destinatario_id,
    });
    const dest = !emailErr && Array.isArray(emails) && emails.length > 0 ? emails[0] : null;
    if (dest && typeof dest.email === 'string' && dest.email.trim().length > 0) {
      const mailRes = await enviarEmailTransaccional({
        to: [{ email: dest.email.trim(), name: String(dest.nombre ?? 'Comercio') }],
        subject: emailAsunto,
        textContent: `${payload.cuerpo}\n\n${emailPie ?? `Podés ver el estado de tu cuenta corriente en ${MARCA}.`}`,
        htmlContent: `<div style="font-family:sans-serif;line-height:1.5;color:#111827;"><h2 style="margin:0 0 8px;">${escapeHtml(payload.titulo)}</h2><p>${escapeHtml(payload.cuerpo)}</p><p style="color:#4b5563;font-size:13px;">${emailPie ? escapeHtml(emailPie) : `Podés consultar el detalle en tu panel de <strong>${escapeHtml(MARCA)}</strong>.`}</p></div>`,
      });
      if (!mailRes.ok && mailRes.transient) {
        emailTransientError = true;
        lastError = mailRes.motivo ?? 'Error transitorio al enviar mail de cuenta corriente.';
      }
    }
  }

  if (pushTransientError || emailTransientError) {
    const pushCompletadoAhora = enviarPush && !pushYaEnviado && !pushTransientError;
    const emailCompletadoAhora = enviarEmail && !emailYaEnviado && !emailTransientError;
    if (pushCompletadoAhora || emailCompletadoAhora) {
      const nuevoPayload = {
        ...rawPayload,
        ...(pushCompletadoAhora ? { push_enviado: true } : {}),
        ...(emailCompletadoAhora ? { email_enviado: true } : {}),
      };
      await admin
        .from('tareas_salientes')
        .update({ payload: nuevoPayload })
        .eq('id', tarea.id);
    }

    const { data: failRes } = await admin.rpc('fallar_tarea_saliente', {
      p_tarea_id: tarea.id,
      p_error: lastError || 'Error transitorio en aviso de cuenta corriente.',
      p_reintentable: true,
    });
    const estado =
      failRes && typeof failRes === 'object' && 'estado' in failRes
        ? String((failRes as { estado?: unknown }).estado)
        : 'pendiente';
    if (estado === 'fallida') {
      resumen.fallidas += 1;
    } else {
      resumen.reintentadas += 1;
    }
    return;
  }

  await admin.rpc('completar_tarea_saliente', { p_tarea_id: tarea.id });
  resumen.completadas += 1;
}

export async function despacharOutbox(
  options?: DespacharOutboxOptions
): Promise<DespachoResumen> {
  const startedAt = Date.now();
  const timeBudgetMs = options?.timeBudgetMs ?? DESPACHO_TIME_BUDGET_MS;
  const limite = options?.limite ?? 20;
  const leaseSegundos = Math.max(60, options?.leaseSegundos ?? DESPACHO_LEASE_SEGUNDOS);

  const resumen: DespachoResumen = {
    tomadas: 0,
    completadas: 0,
    reintentadas: 0,
    fallidas: 0,
    liberadas: 0,
    descartadas: 0,
    presupuestoAgotado: false,
  };

  const admin = createAdminClient();
  const { data: tareas, error } = await admin.rpc('tomar_tareas_salientes', {
    p_limite: limite,
    p_lease_segundos: leaseSegundos,
  });

  if (error) {
    throw new Error(`No pudimos tomar tareas salientes: ${error.message}`);
  }

  const lote = (tareas ?? []) as TareaSalienteRow[];
  resumen.tomadas = lote.length;

  for (let i = 0; i < lote.length; i += 1) {
    if (Date.now() - startedAt >= timeBudgetMs) {
      const restantes = lote.slice(i).map((t) => t.id);
      if (restantes.length > 0) {
        await admin.rpc('liberar_tareas_salientes', { p_tarea_ids: restantes });
        resumen.liberadas = restantes.length;
      }
      resumen.presupuestoAgotado = true;
      break;
    }

    const tarea = lote[i];
    if (tarea.tipo === 'reembolso') {
      await procesarReembolso(admin, tarea, resumen, options);
    } else if (tarea.tipo === 'aviso_cuenta_corriente') {
      await procesarAvisoCuentaCorriente(admin, tarea, resumen);
    } else {
      await procesarPush(admin, tarea, resumen);
    }
  }

  return resumen;
}
