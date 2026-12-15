"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import { Icon } from "@/app/components/app-icon";
import { LinkPending } from "@/app/components/link-pending";
import { useDismiss } from "@/app/components/use-dismiss";

type Props = {
  /** Texto de la píldora ("Ordenar") y título del menú. */
  label: string;
  /** Valor activo. */
  value: string;
  /** Cada opción es un enlace a la misma lista con otro `?sort=`: sin formulario, sin JS para navegar. */
  options: readonly { value: string; label: string; href: string }[];
};

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

/** Orden de una lista: píldora "Ordenar: valor" con un menú de enlaces (el orden viaja en la URL). */
export function SortMenu({ label, value, options }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useDismiss(open, root, () => setOpen(false));
  const current = options.find((option) => option.value === value);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={open}
        className={`inline-flex h-10 items-center gap-1.5 rounded-full border bg-surface pr-3 pl-3.5 text-[13px] hover:bg-surface-soft ${focusRing} ${
          open ? "border-foreground bg-surface-soft" : "border-status-off-border"
        }`}
      >
        <span className="text-muted">{label}:</span>
        <strong>{current?.label}</strong>
        <span aria-hidden className={`inline-flex transition-transform ${open ? "rotate-180" : ""}`}>
          <Icon name="chevronDown" size={14} strokeWidth={2.4} />
        </span>
      </button>

      {open ? (
        <div
          role="group"
          aria-label={label}
          className="absolute right-0 z-20 mt-2 min-w-56 rounded-[18px] border border-line bg-surface p-1.5 shadow-[0_14px_32px_rgba(27,31,59,0.16)]"
        >
          <p className="px-3 pt-2 pb-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">{label}</p>
          {options.map((option) => {
            const selected = option.value === value;
            return (
              <Link
                key={option.value}
                href={option.href}
                scroll={false}
                aria-current={selected ? "true" : undefined}
                onClick={() => setOpen(false)}
                className={`flex items-center justify-between gap-4 rounded-xl px-3 py-2.5 text-sm hover:bg-surface-soft ${focusRing} ${
                  selected ? "bg-surface-soft font-bold" : ""
                }`}
              >
                {option.label}
                <span className="inline-flex size-4 items-center justify-center">
                  <LinkPending>{selected ? <Icon name="check" size={16} strokeWidth={2.6} /> : null}</LinkPending>
                </span>
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
