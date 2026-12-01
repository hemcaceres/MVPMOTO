'use client';

let sharedAudioContext: AudioContext | null = null;

function obtenerAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const win = window as Window & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function obtenerAudioContext(): AudioContext | null {
  try {
    if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
      return sharedAudioContext;
    }
    const AudioCtx = obtenerAudioContextClass();
    if (!AudioCtx) return null;
    sharedAudioContext = new AudioCtx();
    return sharedAudioContext;
  } catch {
    return null;
  }
}

export function prefiereMovimientoReducido(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export async function desbloquearAudio(): Promise<boolean> {
  const ctx = obtenerAudioContext();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

function tocarSecuencia(
  notas: Array<{ freq: number; inicio: number; duracion: number; volumen: number }>,
  tipo: OscillatorType = 'sine'
): void {
  const ctx = obtenerAudioContext();
  if (!ctx) return;

  const disparar = () => {
    try {
      const ahora = ctx.currentTime;
      for (const nota of notas) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = tipo;
        osc.frequency.setValueAtTime(nota.freq, ahora + nota.inicio);

        gain.gain.setValueAtTime(0.0001, ahora + nota.inicio);
        gain.gain.exponentialRampToValueAtTime(nota.volumen, ahora + nota.inicio + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, ahora + nota.inicio + nota.duracion);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(ahora + nota.inicio);
        osc.stop(ahora + nota.inicio + nota.duracion + 0.02);
      }
    } catch {
      // Degradar en silencio si el navegador bloquea Web Audio API
    }
  };

  if (ctx.state === 'suspended') {
    void ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          disparar();
        }
      })
      .catch(() => undefined);
    return;
  }

  if (ctx.state === 'running') {
    disparar();
  }
}

export function alertarNuevaOferta(): void {
  if (!prefiereMovimientoReducido() && typeof navigator !== 'undefined') {
    try {
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate([200, 100, 200]);
      }
    } catch {
      // Ignorar si vibración no está disponible o fue bloqueada
    }
  }

  tocarSecuencia(
    [
      { freq: 659.25, inicio: 0, duracion: 0.14, volumen: 0.18 },
      { freq: 880, inicio: 0.15, duracion: 0.2, volumen: 0.2 },
    ],
    'triangle'
  );
}

export function reproducirTonoSuaveCliente(): void {
  tocarSecuencia(
    [
      { freq: 523.25, inicio: 0, duracion: 0.12, volumen: 0.07 },
      { freq: 659.25, inicio: 0.12, duracion: 0.16, volumen: 0.07 },
    ],
    'sine'
  );
}
