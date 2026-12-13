import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";

export function Modal({ title, children, onClose, className = "" }: {
  title: string; children: ReactNode; onClose: () => void; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!returnFocus.current && document.activeElement instanceof HTMLElement && !dialog?.contains(document.activeElement)) returnFocus.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
      queueMicrotask(() => { if (returnFocus.current?.isConnected) returnFocus.current.focus(); });
    };
  }, []);
  return (
    <dialog ref={ref} className={`editor-modal ${className}`} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <header className="modal-header">
        <h2 id={id}>{title}</h2>
        <button type="button" onClick={onClose} aria-label={`关闭${title}`}>关闭 <span aria-hidden="true">×</span></button>
      </header>
      {children}
    </dialog>
  );
}
