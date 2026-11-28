'use client';

import { useEffect, useState } from 'react';

function calcularTextoTranscurrido(desdeIso: string | null): string {
  if (!desdeIso) return 'Recién pedido';
  const inicio = new Date(desdeIso).getTime();
  if (Number.isNaN(inicio)) return 'Recién pedido';

  const diffMin = Math.max(0, Math.floor((Date.now() - inicio) / 60000));
  if (diffMin < 1) return 'Hace menos de 1 min';
  if (diffMin === 1) return 'Hace 1 min';
  return `Hace ${diffMin} min`;
}

export function TiempoTranscurrido({ desdeIso }: { desdeIso: string | null }) {
  const [texto, setTexto] = useState<string>(() => calcularTextoTranscurrido(desdeIso));

  useEffect(() => {
    const interval = setInterval(() => {
      setTexto(calcularTextoTranscurrido(desdeIso));
    }, 30000);
    return () => clearInterval(interval);
  }, [desdeIso]);

  return <span className="text-xs text-ink-secondary">{texto}</span>;
}
