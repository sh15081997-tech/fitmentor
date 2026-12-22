// Small shared pieces: a centered window and a short message at the bottom.
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Icons } from "./icons";

export function Window({ title, onClose, children, actions }: { title: string; onClose: () => void; children: ComponentChildren; actions?: ComponentChildren }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div class="scrim" onClick={onClose}>
      <div class="window" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2>{title}</h2>
        {children}
        <div class="actions">{actions ?? <button class="btn wide" onClick={onClose}>Понятно</button>}</div>
      </div>
    </div>
  );
}

/** Full-screen page with a back button (norms, AI, colours, the cycle). */
export function Sheet({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: ComponentChildren }) {
  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div class="wiz">
        <div class="wiz-top"><button class="round" aria-label="Назад" onClick={onClose}><Icons.Back /></button></div>
        <h1>{title}</h1>
        {sub && <p class="sub">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

let showToast: (t: string) => void = () => {};

export function toast(text: string) {
  showToast(text);
}

export function ToastHost() {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let timer = 0;
    showToast = (t) => {
      setText(t);
      clearTimeout(timer);
      timer = window.setTimeout(() => setText(null), 3200);
    };
    return () => clearTimeout(timer);
  }, []);
  return text ? <div class="toast" role="status">{text}</div> : null;
}
