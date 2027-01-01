"use client";

import { useEffect, useRef, type ReactNode } from "react";

const PATHS = {
  plus: "M12 5v14M5 12h14",
  save: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6",
  share: "M12 15V4M8 8l4-4 4 4M5 13v7h14v-7",
  gear: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
  close: "M6 6l12 12M18 6L6 18",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5",
  library: "M5 4v16M9 4v16M13 4.5l4.5 15.5",
  write: "M4 20l1-4L16 5l3 3L8 19zM13 8l3 3",
  check: "M4 13l5 5L20 6",
  copy: "M8 8h12v12H8zM16 8V4H4v12h4",
  versions: "M12 7v5l3 2M4.5 9a8 8 0 1 1-.4 4M4 5v4h4",
  keyboard: "M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M8 14h8",
} as const;
export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

export function Logo() {
  return (
    <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight">
      <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="6" className="fill-pine" />
        <path d="M7 17l6 6 7-13" fill="none" className="stroke-tick" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M25 7v18" className="stroke-on-pine" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <span className="max-[359px]:sr-only">ValidPrompt</span>
    </h1>
  );
}

interface DialogProps {
  title: string;
  onClose: () => void;
  wide?: boolean;
  children: ReactNode;
}

/** The browser's own dialog handles focus, Escape and blocking the page behind. */
export function Dialog({ title, onClose, wide, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className={`max-h-[90dvh] w-[calc(100vw-1.5rem)] overflow-auto rounded-lg border border-line bg-sheet ${wide ? "max-w-5xl" : "max-w-xl"}`}
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-line bg-sheet py-2 pl-5 pr-2">
        <h2 id="dialog-title" className="text-lg font-semibold">{title}</h2>
        <button type="button" className="btn btn-quiet btn-icon" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
      </div>
      <div className="p-5">{children}</div>
    </dialog>
  );
}

interface GrowingTextProps extends Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange"> {
  value: string;
  onValue: (value: string) => void;
  bare?: boolean;
}

export function GrowingText({ value, onValue, bare, className = "", rows = 1, ...rest }: GrowingTextProps) {
  return (
    <div className={`grow prompt-text ${className}`} data-value={value || rest.placeholder}>
      <textarea
        {...rest}
        rows={rows}
        value={value}
        onChange={(e) => onValue(e.target.value)}
        className={bare ? "w-full bg-transparent focus-visible:-outline-offset-2" : "w-full rounded-md border border-field bg-sheet"}
      />
    </div>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
export const formatTime = (time: number) => formatter.format(time);
