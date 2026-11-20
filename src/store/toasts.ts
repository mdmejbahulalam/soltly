import { create } from 'zustand';

export interface ToastItem {
  id: number;
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

interface ToastState {
  toasts: ToastItem[];
  push: (toast: Omit<ToastItem, 'id'>) => number;
  dismiss: (id: number) => void;
}

let nextId = 1;

export const useToasts = create<ToastState>((set) => ({
  toasts: [],
  push: (toast) => {
    const id = nextId++;
    set((s) => ({ toasts: [...s.toasts, { ...toast, id }] }));
    return id;
  },
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

/** Call from anywhere, including event handlers outside React. Returns the toast id. */
export function toast(item: Omit<ToastItem, 'id'>): number {
  return useToasts.getState().push(item);
}

export function dismissToast(id: number) {
  useToasts.getState().dismiss(id);
}
