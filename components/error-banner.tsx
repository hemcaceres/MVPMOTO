import { AlertCircle } from 'lucide-react';

export function ErrorBanner({ message }: { message: string | null | undefined }) {
  if (!message) return null;

  return (
    <div
      role="alert"
      aria-live="polite"
      className="flex items-start gap-2.5 rounded-[12px] border border-status-error/30 bg-status-error/10 px-3.5 py-3 text-sm font-medium text-status-error"
    >
      <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </div>
  );
}
