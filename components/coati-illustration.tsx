import React from 'react';
import { MARCA } from '@/lib/marca';

export function CoatiLogo({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect width="128" height="128" rx="28" fill="#121A14" />
      <circle cx="64" cy="64" r="40" fill="#B3401F" />
      <path
        d="M42 74c8-16 20-24 34-24 6 0 11 2 14 6-4 1-8 4-10 8l6 6c-7 6-16 10-26 10-7 0-13-2-18-6Z"
        fill="#E8A317"
      />
      <circle cx="77" cy="57" r="3" fill="#121A14" />
    </svg>
  );
}

export function CoatiIllustration({
  className = 'h-32 w-32',
  label = `Ilustración de un coatí de ${MARCA}`,
  variant = 'default',
}: {
  className?: string;
  label?: string;
  variant?: 'default' | 'celebrando';
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 160 120"
      fill="none"
      className={`${className} motion-reduce:animate-none`}
      role="img"
      aria-label={label}
    >
      {variant === 'celebrando' && (
        <g aria-hidden="true">
          <circle cx="30" cy="24" r="4" fill="#E8A317" />
          <circle cx="130" cy="22" r="4" fill="#1E5631" />
          <circle cx="138" cy="46" r="3" fill="#B3401F" />
          <circle cx="22" cy="52" r="3" fill="#1E5631" />
          <path d="M50 18l5 6M112 16l-5 6M78 12v8" stroke="#E8A317" strokeWidth="3" strokeLinecap="round" />
        </g>
      )}
      {/* Fondo selva suave */}
      <ellipse cx="80" cy="102" rx="56" ry="8" fill="#E2E6E0" />
      {/* Hoja selva */}
      <path
        d="M28 92c0-20 14-36 32-38-4 14-2 28 8 38H28Z"
        fill="#1E5631"
      />
      {/* Cola anillada del coatí */}
      <path
        d="M42 82c-10-16-8-34 2-46 5-6 12-6 14 0 2 6-4 16-2 28 1 8 4 14 6 18H42Z"
        fill="#B3401F"
      />
      <path d="M39 54l12 3M41 44l11 4M45 66l11 2" stroke="#121A14" strokeWidth="4" strokeLinecap="round" />
      {/* Cuerpo */}
      <path
        d="M54 88c0-18 14-32 34-32 14 0 24 8 28 20l14 4c4 1 6 5 4 8-3 5-12 6-22 4H54v-4Z"
        fill="#B3401F"
      />
      {/* Pecho ocre */}
      <path
        d="M78 58c10 0 18 6 21 16 1 5-3 10-9 10H72c-4-8-2-20 6-26Z"
        fill="#E8A317"
      />
      {/* Antifaz y detalle facial */}
      <path d="M98 63c6 0 11 4 13 9l-14 2c-2-4-2-8 1-11Z" fill="#121A14" />
      <circle cx="104" cy="67" r="2.2" fill="#FFFFFF" />
      <circle cx="131" cy="83" r="3" fill="#121A14" />
      {/* Oreja */}
      <circle cx="95" cy="56" r="5" fill="#B3401F" />
      <circle cx="95" cy="56" r="2.5" fill="#E8A317" />
    </svg>
  );
}
