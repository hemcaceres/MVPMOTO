'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CoatiLogo } from '@/components/coati-illustration';
import { ErrorBanner } from '@/components/error-banner';
import { enviarOtpEmail, verificarOtpEmail } from '@/modules/cuentas/actions';
import { MARCA } from '@/lib/marca';

export function IngresarForm() {
  const router = useRouter();
  const [step, setStep] = useState<'email' | 'otp'>('email');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleEnviarEmail(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    startTransition(async () => {
      const res = await enviarOtpEmail(email);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setEmail(res.data.email);
      setToken('');
      setStep('otp');
      setInfoMsg(`Te enviamos un código a ${res.data.email}.`);
    });
  }

  function handleVerificarOtp(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    startTransition(async () => {
      const res = await verificarOtpEmail(email, token);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      router.replace(res.data.nextPath);
      router.refresh();
    });
  }

  function handleReenviar() {
    setErrorMsg(null);
    setInfoMsg(null);
    startTransition(async () => {
      const res = await enviarOtpEmail(email);
      if (!res.ok) {
        setErrorMsg(res.error.message);
        return;
      }
      setInfoMsg(`Te mandamos un código nuevo a ${res.data.email}.`);
    });
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[480px] flex-col justify-center px-4 py-8">
      <div className="mb-8 flex flex-col items-start gap-3">
        <CoatiLogo className="h-12 w-12" />
        <h1 className="text-[28px] font-bold leading-tight text-ink-primary">
          Ingresá a {MARCA}
        </h1>
        <p className="text-base text-ink-secondary">
          {step === 'email'
            ? 'Te mandamos un código a tu email para entrar sin contraseña.'
            : 'Escribí el código que recibiste en tu correo.'}
        </p>
      </div>

      {step === 'email' ? (
        <form onSubmit={handleEnviarEmail} className="flex flex-col gap-4" noValidate>
          <ErrorBanner message={errorMsg} />

          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-base font-semibold text-ink-primary">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="tuemail@ejemplo.com"
              className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 text-base text-ink-primary placeholder:text-ink-disabled focus:border-ink-primary focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="mt-2 flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {isPending ? 'Enviando código…' : 'Enviar código'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleVerificarOtp} className="flex flex-col gap-4" noValidate>
          <ErrorBanner message={errorMsg} />

          {infoMsg && (
            <p className="rounded-[12px] bg-surface-raised px-3.5 py-3 text-sm text-ink-primary">
              {infoMsg}
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="otp-code" className="text-base font-semibold text-ink-primary">
              Código de acceso
            </label>
            <input
              id="otp-code"
              name="token"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Pegá o escribí tu código"
              className="min-h-[48px] w-full rounded-[12px] border border-border-hairline bg-surface-raised px-3.5 font-mono text-lg tracking-wider text-ink-primary placeholder:font-sans placeholder:text-base placeholder:tracking-normal placeholder:text-ink-disabled focus:border-ink-primary focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="mt-2 flex h-[56px] w-full items-center justify-center rounded-[12px] bg-action-primary px-4 text-base font-semibold text-on-action-primary transition-opacity hover:opacity-90 disabled:opacity-60"
          >
            {isPending ? 'Verificando…' : 'Confirmar código'}
          </button>

          <div className="flex flex-col gap-2 pt-2 sm:flex-row">
            <button
              type="button"
              disabled={isPending}
              onClick={handleReenviar}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-[12px] bg-surface-raised px-4 text-base font-semibold text-ink-primary hover:bg-border-hairline/50 disabled:opacity-60"
            >
              Reenviar código
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setStep('email');
                setToken('');
                setErrorMsg(null);
                setInfoMsg(null);
              }}
              className="flex min-h-[48px] flex-1 items-center justify-center rounded-[12px] border border-border-hairline bg-surface-base px-4 text-base font-semibold text-ink-secondary hover:text-ink-primary disabled:opacity-60"
            >
              Cambiar email
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
