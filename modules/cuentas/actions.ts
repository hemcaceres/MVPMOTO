'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { err, ok, type Result } from '@/lib/result';
import { mapearErrorAuth, parsearRespuestaRpc } from './errors';
import { rutaInicioPorRol } from './queries';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function enviarOtpEmail(emailInput: string): Promise<Result<{ email: string }>> {
  const email = emailInput.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return err('email_invalido', 'Escribí un email válido para enviarte el código.');
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: true,
    },
  });

  if (error) {
    return err('otp_envio', mapearErrorAuth(error.message));
  }

  return ok({ email });
}

export async function verificarOtpEmail(
  emailInput: string,
  tokenInput: string
): Promise<Result<{ nextPath: string }>> {
  const email = emailInput.trim().toLowerCase();
  const token = tokenInput.trim();

  if (!EMAIL_REGEX.test(email)) {
    return err('email_invalido', 'Escribí un email válido.');
  }
  if (!token) {
    return err('codigo_vacio', 'Ingresá el código que te llegó por email.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: 'email',
  });

  if (error || !data.user) {
    return err('otp_invalido', mapearErrorAuth(error?.message));
  }

  const { data: perfil } = await supabase
    .from('perfiles')
    .select('rol')
    .eq('id', data.user.id)
    .maybeSingle();

  revalidatePath('/', 'layout');

  return ok({
    nextPath: perfil ? rutaInicioPorRol(perfil.rol) : '/elegir-rol',
  });
}

export async function cerrarSesion(): Promise<never> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath('/', 'layout');
  redirect('/ingresar');
}

export type AltaComercioInput = {
  nombre: string;
  telefono: string;
  nombreComercio: string;
  direccion: string;
  cuit: string;
  condicionIva: string;
};

export async function registrarComercio(
  input: AltaComercioInput
): Promise<Result<{ nextPath: string }>> {
  const nombre = input.nombre.trim();
  const telefono = input.telefono.trim();
  const nombreComercio = input.nombreComercio.trim();
  const direccion = input.direccion.trim();
  const cuit = input.cuit.replace(/\D/g, '');
  const condicionIva = input.condicionIva.trim();

  if (!nombre || !nombreComercio || !direccion || !condicionIva) {
    return err('datos_incompletos', 'Completá todos los datos obligatorios del comercio.');
  }

  if (!/^[0-9]{11}$/.test(cuit)) {
    return err('cuit_invalido', 'El CUIT debe tener 11 números.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('registrar_comercio', {
    p_nombre: nombre,
    p_telefono: telefono,
    p_nombre_comercio: nombreComercio,
    p_direccion: direccion,
    p_cuit: cuit,
    p_condicion_iva: condicionIva,
  });

  if (error) {
    return err('rpc_error', 'No pudimos guardar los datos del comercio. Intentá otra vez.');
  }

  const parsed = parsearRespuestaRpc(
    data,
    'No pudimos guardar los datos del comercio. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err('rpc_rechazo', parsed.message);
  }

  revalidatePath('/', 'layout');
  return ok({ nextPath: '/cliente' });
}

export type AltaParticularInput = {
  nombre: string;
  telefono: string;
};

export async function registrarParticular(
  input: AltaParticularInput
): Promise<Result<{ nextPath: string }>> {
  const nombre = input.nombre.trim();
  const telefono = input.telefono.trim();

  if (!nombre || !telefono) {
    return err('datos_incompletos', 'Completá tu nombre y teléfono de contacto.');
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('registrar_particular', {
    p_nombre: nombre,
    p_telefono: telefono,
  });

  if (error) {
    return err('rpc_error', 'No pudimos guardar tu cuenta. Intentá otra vez.');
  }

  const parsed = parsearRespuestaRpc(data, 'No pudimos guardar tu cuenta. Intentá otra vez.');
  if (!parsed.ok) {
    return err('rpc_rechazo', parsed.message);
  }

  revalidatePath('/', 'layout');
  return ok({ nextPath: '/cliente' });
}

export type AltaMotociclistaInput = {
  nombre: string;
  telefono: string;
  dniNumero: string;
  dniFotoPath: string;
  cvuCbu: string;
};

export async function registrarMotociclista(
  input: AltaMotociclistaInput
): Promise<Result<{ nextPath: string }>> {
  const nombre = input.nombre.trim();
  const telefono = input.telefono.trim();
  const dni = input.dniNumero.replace(/\D/g, '');
  const cvu = input.cvuCbu.replace(/\D/g, '');
  const dniFotoPath = input.dniFotoPath.trim();

  if (!nombre || !telefono) {
    return err('datos_incompletos', 'Completá tu nombre y teléfono de contacto.');
  }
  if (!/^[0-9]{7,9}$/.test(dni)) {
    return err('dni_invalido', 'Ingresá un número de DNI válido (7 a 9 dígitos).');
  }
  if (!/^[0-9]{22}$/.test(cvu)) {
    return err('cvu_invalido', 'El CVU o CBU debe tener exactamente 22 dígitos.');
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return err('no_autenticado', 'Tenés que ingresar antes de completar tu cuenta.');
  }

  if (!dniFotoPath || !dniFotoPath.startsWith(`${user.id}/`)) {
    return err('foto_dni_invalida', 'Tenés que subir la foto de tu DNI antes de continuar.');
  }

  const { data, error } = await supabase.rpc('registrar_motociclista', {
    p_nombre: nombre,
    p_telefono: telefono,
    p_dni_numero: dni,
    p_dni_foto_path: dniFotoPath,
    p_cvu_cbu: cvu,
  });

  if (error) {
    return err('rpc_error', 'No pudimos registrar tu cuenta de motociclista. Intentá otra vez.');
  }

  const parsed = parsearRespuestaRpc(
    data,
    'No pudimos registrar tu cuenta de motociclista. Intentá otra vez.'
  );
  if (!parsed.ok) {
    return err('rpc_rechazo', parsed.message);
  }

  revalidatePath('/', 'layout');
  return ok({ nextPath: '/motociclista' });
}
