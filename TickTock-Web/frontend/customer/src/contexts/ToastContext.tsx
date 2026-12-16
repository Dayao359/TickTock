import { create } from 'zustand';
import { motion, AnimatePresence } from 'motion/react';
import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react';
import { useIsMobile } from '../hooks/useIsMobile';
import { tr } from '../mobile/language';

type ToastType = 'success' | 'info' | 'error';

interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
  action?: { label: string; run: () => void };
}

interface ToastState {
  toasts: ToastMessage[];
  showToast: (message: string, type?: ToastType, action?: ToastMessage['action']) => string;
  dismiss: (id: string) => void;
}

export const useToastStore = create<ToastState>((set, get) => ({
  toasts: [],
  dismiss: id => set(state => ({toasts: state.toasts.filter(t => t.id !== id)})),
  showToast: (message: string, type: ToastType = 'info', action) => {
    const id = Math.random().toString(36).substring(2, 9);
    set((state) => ({ toasts: [...state.toasts, { id, message, type, action }] }));
    setTimeout(() => get().dismiss(id), 3000);
    return id;
  },
}));

export function useToast() {
  const showToast = useToastStore((state) => state.showToast);
  return { showToast };
}

export function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore(state => state.dismiss);
  const mobile = useIsMobile();

  return (
    <div className={'fixed flex flex-col gap-2 pointer-events-none ' + (mobile ? 'inset-x-4 top-[calc(env(safe-area-inset-top,0px)+8px)] z-[100]' : 'bottom-6 right-6 z-50')}>
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: mobile ? -20 : 20 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
            role="status"
            onClick={mobile ? () => dismiss(toast.id) : undefined}
            className={'px-4 py-3 shadow-lg flex items-center gap-2 pointer-events-auto ' + (mobile ? 'rounded-2xl text-white' : 'bg-surface rounded-xl border border-gray-100')}
            style={mobile ? {backgroundColor: {error:'#EF4444',success:'#22C55E',info:'#3B82F6'}[toast.type]} : undefined}
          >
            {toast.type === 'success' && <CheckCircle2 size={20} className={mobile ? '' : 'text-success'} />}
            {toast.type === 'info' && <Info size={20} className={mobile ? '' : 'text-primary'} />}
            {toast.type === 'error' && <AlertCircle size={20} className={mobile ? '' : 'text-error'} />}
            <span className="flex-1 text-sm font-medium">{toast.message}</span>
            {toast.action && <button className="text-sm underline" onClick={e => {
              e.stopPropagation(); dismiss(toast.id); toast.action?.run();
            }}>{toast.action.label}</button>}
            {mobile && <button aria-label={tr('关闭')} onClick={e => { e.stopPropagation(); dismiss(toast.id); }}><X size={16}/></button>}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
