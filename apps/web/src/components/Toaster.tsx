import { useToasts } from '@/lib/toasts';
import { cn } from '@/lib/utils';

export function Toaster() {
  const toasts = useToasts((store) => store.toasts);
  const dismiss = useToasts((store) => store.dismiss);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-[60] flex flex-col items-center gap-2 px-3"
    >
      {toasts.map((toast) => (
        <button
          key={toast.id}
          type="button"
          onClick={() => dismiss(toast.id)}
          className={cn(
            'pointer-events-auto max-w-md rounded-xl border px-4 py-3 text-left text-sm font-semibold shadow-xl shadow-black/40',
            toast.tone === 'error' && 'border-danger/50 bg-[#2B1F22] text-foreground',
            toast.tone === 'success' && 'border-success/50 bg-[#1C2A29] text-foreground',
            toast.tone === 'info' && 'border-border bg-surface text-foreground',
          )}
        >
          {toast.text}
        </button>
      ))}
    </div>
  );
}
