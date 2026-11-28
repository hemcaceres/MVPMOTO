'use client';

import { useEffect, useState } from 'react';

function calcularTextoTranscurrido(
  desdeIso: string | null,
  hastaIso?: string | null
): string {
  if (!desdeIso) return 'Recién pedido';
  const inicio = new Date(desdeIso).getTime();
  if (Number.isNaN(inicio)) return 'Recién pedido';

  const fin = hastaIso ? new Date(hastaIso).getTime() : Date.now();
  const referencia = Number.isNaN(fin) ? Date.now() : fin;
  const diffMin = Math.max(0, Math.floor((referencia - inicio) / 60000));
  if (diffMin < 1) return 'Hace menos de 1 min';
  if (diffMin === 1) return 'Hace 1 min';
  return `Hace ${diffMin} min`;
}

export function TiempoTranscurrido({
  desdeIso,
  hastaIso = null,
}: {
  desdeIso: string | null;
  hastaIso?: string | null;
}) {
  const [ahoraTexto, setAhoraTexto] = useState<string>(() =>
    calcularTextoTranscurrido(desdeIso, hastaIso)
  );

  useEffect(() => {
    if (hastaIso) return;
    const interval = setInterval(() => {
      setAhoraTexto(calcularTextoTranscurrido(desdeIso));
    }, 30000);
    return () => clearInterval(interval);
  }, [desdeIso, hastaIso]);

  const texto = hastaIso ? calcularTextoTranscurrido(desdeIso, hastaIso) : ahoraTexto;

  return <span className="text-xs text-ink-secondary">{texto}</span>;
}
