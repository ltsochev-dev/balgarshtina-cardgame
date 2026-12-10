import { create } from 'zustand';

export type ToastTone = 'info' | 'error' | 'success';

export interface Toast {
  id: number;
  text: string;
  tone: ToastTone;
}

interface ToastStore {
  toasts: Toast[];
  push(text: string, tone?: ToastTone): void;
  dismiss(id: number): void;
}

const TOAST_MS = 4000;
const MAX_TOASTS = 3;
let nextId = 0;

export const useToasts = create<ToastStore>((set, get) => ({
  toasts: [],
  push(text, tone = 'info') {
    nextId += 1;
    const id = nextId;
    set({ toasts: [...get().toasts, { id, text, tone }].slice(-MAX_TOASTS) });
    setTimeout(() => get().dismiss(id), TOAST_MS);
  },
  dismiss(id) {
    set({ toasts: get().toasts.filter((toast) => toast.id !== id) });
  },
}));

export function toast(text: string, tone?: ToastTone): void {
  useToasts.getState().push(text, tone);
}
