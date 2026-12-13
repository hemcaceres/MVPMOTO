'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Bike, Package, Store, Upload } from 'lucide-react';
import { CoatiLogo } from '@/components/coati-illustration';
import { ErrorBanner } from '@/components/error-banner';
import { SignOutButton } from '@/components/sign-out-button';
import { createClient } from '@/lib/supabase/client';
import {
  registrarComercio,
  registrarMotociclista,
  registrarParticular,
} from '@/modules/cuentas/actions';
import { MARCA } from '@/lib/marca';

type RolSeleccionado = 'comercio' | 'particular' | 'motociclista' | null;

const CONDICIONES_IVA = [
  'Responsable Inscripto',
  'Monotributista',
  'Exento',
  'Consumidor Final',
];

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_DNI_SIZE_BYTES = 5 * 1024 * 1024;

export function ElegirRolFlow({
  userId,
  email,
}: {
  userId: string;
  email: string | null;
}) {
  const router = useRouter();
  const [rol, setRol] = useState<RolSeleccionado>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Comercio
  const [cNombre, setCNombre] = useState('');
  const [cTelefono, setCTelefono] = useState('');
  const [cNombreComercio, setCNombreComercio] = useState('');
  const [cDireccion, setCDireccion] = useState('');
  const [cCuit, setCCuit] = useState('');
  const [cIva, setCIva] = useState(CONDICIONES_IVA[0]);

  // Particular
  const [pNombre, setPNombre] = useState('');
  const [pTelefono, setPTelefono] = useState('');

  // Motociclista
  const [mNombre, setMNombre] = useState('');
  const [mTelefono, setMTelefono] = useState('');
  const [mDni, setMDni] = useState('');
  const [mCvu, setMCvu] = useState('');
  const [mDniFile, setMDniFile] = useState<File | null>(null);
  const [mConsentimiento, setMConsentimiento] = useState(true);
  const [uploadingDni, setUploadingDni] = useState(false);

  function seleccionarRol(nuevoRol: Exclude<RolSeleccionado, null>) {
    setErrorMsg(null);
    setRol(nuevoRol);
  }

  function handleComercioSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    startTransition(async () => {
      const res = await registrarComercio({
        nombre: cNombre,
        telefono: cTelefono,
        nombreComercio: cNombreComercio,
        direccion: cDireccion,
        cuit: cCuit,
        condicionIva: cIva,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      router.replace(res.data.nextPath);
      router.refresh();
    });
  }

  function handleParticularSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    startTransition(async () => {
      const res = await registrarParticular({
        nombre: pNombre,
        telefono: pTelefono,
      });

      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }

      router.replace(res.data.nextPath);
      router.refresh();
    });
  }

  async function handleMotociclistaSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);

    const dniLimpio = mDni.replace(/\D/g, '');
    const cvuLimpio = mCvu.replace(/\D/g, '');

    if (!mNombre.trim() || !mTelefono.trim()) {
      setErrorMsg('Completá tu nombre y teléfono de contacto.');
      return;
    }
    if (!/^[0-9]{7,9}$/.test(dniLimpio)) {
      setErrorMsg('Ingresá un número de DNI válido (7 a 9 dígitos).');
      return;
    }
    if (!mDniFile) {
      setErrorMsg('Tenés que subir una foto de tu DNI antes de continuar.');
      return;
    }
    if (!ALLOWED_IMAGE_TYPES.includes(mDniFile.type)) {
      setErrorMsg('La foto del DNI tiene que ser JPG, PNG o WEBP.');
      return;
    }
    if (mDniFile.size > MAX_DNI_SIZE_BYTES) {
      setErrorMsg('La foto del DNI no puede pesar más de 5 MB.');
      return;
    }
    if (!/^[0-9]{22}$/.test(cvuLimpio)) {
      setErrorMsg('El CVU o CBU debe tener exactamente 22 dígitos.');
      return;
    }
    if (!mConsentimiento) {
      setErrorMsg('Aceptá el aviso sobre el uso privado de tus datos para continuar.');
      return;
    }

    setUploadingDni(true);
    try {
      const supabase = createClient();
      const extension = mDniFile.name.split('.').pop()?.toLowerCase() || 'png';
      const safeExt = ['jpg', 'jpeg', 'png', 'webp'].includes(extension) ? extension : 'png';
      const storagePath = `${userId}/dni-${Date.now()}.${safeExt}`;

      const { error: uploadError } = await supabase.storage
        .from('dni-documentos')
        .upload(storagePath, mDniFile, {
          contentType: mDniFile.type,
          upsert: false,
        });

      if (uploadError) {
        setErrorMsg('No pudimos subir la foto de tu DNI. Intentá otra vez.');
        setUploadingDni(false);
        return;
      }

      startTransition(async () => {
        const res = await registrarMotociclista({
          nombre: mNombre,
          telefono: mTelefono,
          dniNumero: dniLimpio,
          dniFotoPath: storagePath,
          cvuCbu: cvuLimpio,
        });

        setUploadingDni(false);

        if (!res.ok) {
          setErrorMsg(res.error.message);
          return;
        }

        router.replace(res.data.nextPath);
        router.refresh();
      });
    } catch {
      setUploadingDni(false);
      setErrorMsg('No pudimos subir la foto de tu DNI. Intentá otra vez.');
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-between px-4 py-6">
      <div>
        <header className="mb-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <CoatiLogo className="h-10 w-10 shrink-0" />
            <div>
              <h1 className="text-[20px] font-bold leading-tight text-ink-primary">
                {rol === null ? `¿Cómo vas a usar ${MARCA}?` : 'Completá tus datos'}
              </h1>
              {email && <p className="text-xs text-ink-secondary">{email}</p>}
            </div>
          </div>
        </header>

        {rol === null && (
          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={() => seleccionarRol('comercio')}
              className="flex min-h-[76px] w-full items-center gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-left transition-colors hover:border-ink-primary"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-action-primary text-on-action-primary">
                <Store className="h-6 w-6" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-base font-bold text-ink-primary">
                  Tengo un comercio
                </span>
                <span className="block text-sm text-ink-secondary">
                  Pedí envíos desde tu local con cuenta corriente mensual.
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => seleccionarRol('particular')}
              className="flex min-h-[76px] w-full items-center gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-left transition-colors hover:border-ink-primary"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-action-primary text-on-action-primary">
                <Package className="h-6 w-6" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-base font-bold text-ink-primary">
                  Quiero mandar algo
                </span>
                <span className="block text-sm text-ink-secondary">
                  Mandá paquetes o llaves pagando cada envío con Mercado Pago.
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => seleccionarRol('motociclista')}
              className="flex min-h-[76px] w-full items-center gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4 text-left transition-colors hover:border-ink-primary"
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-brand-tierra text-white">
                <Bike className="h-6 w-6" aria-hidden="true" />
              </span>
              <span>
                <span className="block text-base font-bold text-ink-primary">
                  Quiero repartir
                </span>
                <span className="block text-sm text-ink-secondary">
                  Tomá envíos en Puerto Iguazú con tu moto y ganá por viaje.
                </span>
              </span>
            </button>
          </div>
        )}

        {rol !== null && (
          <button
            type="button"
            disabled={isPending || uploadingDni}
            onClick={() => {
              setRol(null);
              setErrorMsg(null);
            }}
            className="mb-4 inline-flex min-h-[48px] items-center gap-2 rounded-[12px] px-2 text-sm font-semibold text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Volver a elegir</span>
          </button>
        )}

        {rol === 'comercio' && (
          <form onSubmit={handleComercioSubmit} className="flex flex-col gap-4" noValidate>
            <ErrorBanner message={errorMsg} />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="c-nombre" className="text-sm font-semibold text-ink-primary">
                Tu nombre y apellido
              </label>
              <input
                id="c-nombre"
                type="text"
                required
                value={cNombre}
                onChange={(e) => setCNombre(e.target.value)}
                placeholder="Ej. Graciela Gómez"
                className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="c-telefono" className="text-sm font-semibold text-ink-primary">
                Teléfono de contacto (opcional)
              </label>
              <input
                id="c-telefono"
                type="tel"
                value={cTelefono}
                onChange={(e) => setCTelefono(e.target.value)}
                placeholder="Ej. +54 3757 412345"
                className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="c-comercio" className="text-sm font-semibold text-ink-primary">
                Nombre del comercio
              </label>
              <input
                id="c-comercio"
                type="text"
                required
                value={cNombreComercio}
                onChange={(e) => setCNombreComercio(e.target.value)}
                placeholder="Ej. Farmacia Iguazú"
                className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="c-direccion" className="text-sm font-semibold text-ink-primary">
                Dirección del local
              </label>
              <input
                id="c-direccion"
                type="text"
                required
                value={cDireccion}
                onChange={(e) => setCDireccion(e.target.value)}
                placeholder="Ej. Av. Victoria Aguirre 450"
                className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="c-cuit" className="text-sm font-semibold text-ink-primary">
                CUIT (11 números)
              </label>
              <input
                id="c-cuit"
                type="text"
                inputMode="numeric"
                required
                value={cCuit}
                onChange={(e) => setCCuit(e.target.value)}
                placeholder="20304050607"
                className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="c-iva" className="text-sm font-semibold text-ink-primary">
                Condición frente al IVA
              </label>
              <select
                id="c-iva"
                value={cIva}
                onChange={(e) => setCIva(e.target.value)}
                className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              >
                {CONDICIONES_IVA.map((condicion) => (
                  <option key={condicion} value={condicion}>
                    {condicion}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="mt-2 flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isPending ? 'Guardando cuenta…' : 'Crear cuenta de comercio'}
            </button>
          </form>
        )}

        {rol === 'particular' && (
          <form onSubmit={handleParticularSubmit} className="flex flex-col gap-4" noValidate>
            <ErrorBanner message={errorMsg} />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="p-nombre" className="text-sm font-semibold text-ink-primary">
                Tu nombre y apellido
              </label>
              <input
                id="p-nombre"
                type="text"
                required
                value={pNombre}
                onChange={(e) => setPNombre(e.target.value)}
                placeholder="Ej. Lucía Fernández"
                className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="p-telefono" className="text-sm font-semibold text-ink-primary">
                Teléfono de contacto
              </label>
              <input
                id="p-telefono"
                type="tel"
                required
                value={pTelefono}
                onChange={(e) => setPTelefono(e.target.value)}
                placeholder="Ej. +54 3757 498765"
                className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isPending}
              className="mt-2 flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {isPending ? 'Guardando cuenta…' : 'Crear cuenta'}
            </button>
          </form>
        )}

        {rol === 'motociclista' && (
          <form onSubmit={handleMotociclistaSubmit} className="flex flex-col gap-4" noValidate>
            <ErrorBanner message={errorMsg} />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-nombre" className="text-sm font-semibold text-ink-primary">
                Tu nombre y apellido
              </label>
              <input
                id="m-nombre"
                type="text"
                required
                value={mNombre}
                onChange={(e) => setMNombre(e.target.value)}
                placeholder="Ej. Tito Méndez"
                className="min-h-[56px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-telefono" className="text-sm font-semibold text-ink-primary">
                Teléfono de contacto
              </label>
              <input
                id="m-telefono"
                type="tel"
                required
                value={mTelefono}
                onChange={(e) => setMTelefono(e.target.value)}
                placeholder="Ej. +54 3757 455555"
                className="min-h-[56px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-dni" className="text-sm font-semibold text-ink-primary">
                Número de DNI (7 a 9 dígitos)
              </label>
              <input
                id="m-dni"
                type="text"
                inputMode="numeric"
                required
                value={mDni}
                onChange={(e) => setMDni(e.target.value)}
                placeholder="Ej. 30111222"
                className="min-h-[56px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary focus:border-ink-primary focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-dni-foto" className="text-sm font-semibold text-ink-primary">
                Foto del DNI (frente)
              </label>
              <label
                htmlFor="m-dni-foto"
                className="flex min-h-[56px] cursor-pointer items-center gap-3 rounded-[12px] border border-dashed border-border-hairline bg-surface-raised px-3.5 py-3 text-sm font-medium text-ink-primary hover:border-ink-primary"
              >
                <Upload className="h-5 w-5 shrink-0 text-ink-secondary" aria-hidden="true" />
                <span className="truncate">
                  {mDniFile ? mDniFile.name : 'Elegí una foto JPG, PNG o WEBP'}
                </span>
              </label>
              <input
                id="m-dni-foto"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={(e) => setMDniFile(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="m-cvu" className="text-sm font-semibold text-ink-primary">
                CVU o CBU (22 dígitos)
              </label>
              <input
                id="m-cvu"
                type="text"
                inputMode="numeric"
                required
                value={mCvu}
                onChange={(e) => setMCvu(e.target.value)}
                placeholder="22 dígitos para recibir tus ganancias"
                className="min-h-[56px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 font-mono text-base text-ink-primary placeholder:font-sans focus:border-ink-primary focus:outline-none"
              />
            </div>

            <label className="flex min-h-[48px] cursor-pointer items-start gap-3 rounded-[12px] bg-surface-raised p-3.5 text-xs leading-relaxed text-ink-secondary">
              <input
                type="checkbox"
                checked={mConsentimiento}
                onChange={(e) => setMConsentimiento(e.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-ink-primary"
              />
              <span>
                Tus datos privados (DNI, foto del documento y CVU/CBU) se guardan de forma
                confidencial y se usan únicamente para verificar tu identidad y transferir tus
                ganancias.
              </span>
            </label>

            <button
              type="submit"
              disabled={isPending || uploadingDni}
              className="mt-1 flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {uploadingDni || isPending ? 'Subiendo y guardando…' : 'Completar registro'}
            </button>
          </form>
        )}
      </div>

      <div className="mt-8 border-t border-border-hairline pt-4">
        <SignOutButton />
      </div>
    </main>
  );
}
