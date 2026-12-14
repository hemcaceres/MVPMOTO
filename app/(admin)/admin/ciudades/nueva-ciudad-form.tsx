'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ErrorBanner } from '@/components/error-banner';
import { crearCiudadAdminAction } from '@/modules/admin/actions';

const INPUT_CLASS =
  'min-h-[48px] rounded-[12px] border border-border-hairline bg-surface-base px-3 text-sm text-ink-primary';

export function NuevaCiudadForm({
  ciudades,
}: {
  ciudades: Array<{ id: string; nombre: string; codigo: string }>;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [nombre, setNombre] = useState('');
  const [provincia, setProvincia] = useState('');
  const [codigo, setCodigo] = useState('');
  const [centroLat, setCentroLat] = useState('');
  const [centroLng, setCentroLng] = useState('');
  const [copiarDe, setCopiarDe] = useState(ciudades[0]?.id ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const lat = Number(centroLat.replace(',', '.'));
    const lng = Number(centroLng.replace(',', '.'));
    if (!/^[A-Za-z]{3}$/.test(codigo.trim())) {
      setErrorMsg('El código tiene que tener 3 letras, por ejemplo IGU.');
      return;
    }
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      setErrorMsg('Ingresá la latitud y la longitud del centro de la ciudad.');
      return;
    }
    startTransition(async () => {
      const res = await crearCiudadAdminAction({
        codigo,
        nombre,
        provincia,
        centroLat: lat,
        centroLng: lng,
        copiarTarifasDe: copiarDe,
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      router.push(`/admin/ciudades/${res.data.id}`);
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-[12px] border border-border-hairline bg-surface-raised p-4"
    >
      <div>
        <h2 className="text-xl font-bold text-ink-primary">Nueva ciudad</h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Se crea pausada, con una zona inicial de unos 4 km alrededor del centro y las tarifas de la
          ciudad que elijas. Después ajustás la zona y las tarifas, y la activás.
        </p>
      </div>

      <ErrorBanner message={errorMsg} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="nueva-nombre" className="text-xs font-semibold text-ink-secondary">
            Nombre
          </label>
          <input id="nueva-nombre" type="text" required maxLength={80} value={nombre}
            onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Posadas" className={INPUT_CLASS} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="nueva-provincia" className="text-xs font-semibold text-ink-secondary">
            Provincia
          </label>
          <input id="nueva-provincia" type="text" required maxLength={80} value={provincia}
            onChange={(e) => setProvincia(e.target.value)} placeholder="Ej. Misiones" className={INPUT_CLASS} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="nueva-codigo" className="text-xs font-semibold text-ink-secondary">
            Código (3 letras, va en el comprobante)
          </label>
          <input id="nueva-codigo" type="text" required maxLength={3} value={codigo}
            onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="Ej. POS"
            className={`${INPUT_CLASS} uppercase`} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="nueva-lat" className="text-xs font-semibold text-ink-secondary">
            Centro: latitud
          </label>
          <input id="nueva-lat" type="text" inputMode="decimal" required value={centroLat}
            onChange={(e) => setCentroLat(e.target.value)} placeholder="Ej. -27.3671" className={INPUT_CLASS} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="nueva-lng" className="text-xs font-semibold text-ink-secondary">
            Centro: longitud
          </label>
          <input id="nueva-lng" type="text" inputMode="decimal" required value={centroLng}
            onChange={(e) => setCentroLng(e.target.value)} placeholder="Ej. -55.8961" className={INPUT_CLASS} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="nueva-copiar" className="text-xs font-semibold text-ink-secondary">
            Copiar tarifas de
          </label>
          <select id="nueva-copiar" required value={copiarDe}
            onChange={(e) => setCopiarDe(e.target.value)} className={INPUT_CLASS}>
            {ciudades.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre} ({c.codigo})
              </option>
            ))}
          </select>
        </div>
      </div>

      <button
        type="submit"
        disabled={isPending || ciudades.length === 0}
        className="min-h-[48px] w-fit rounded-[12px] bg-action-primary px-6 text-sm font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-50"
      >
        {isPending ? 'Creando ciudad…' : 'Crear ciudad'}
      </button>
    </form>
  );
}
