import type { ReactNode } from "react";

/**
 * Anchos del contenedor (no de la ventana) desde los que filtros y herramientas van en una sola fila.
 * Por debajo, los filtros ocupan la primera fila y las herramientas la segunda.
 * Las clases son literales para que Tailwind las detecte.
 */
const ROW_FROM = {
  "4xl": { box: "@4xl:flex-row @4xl:items-center @4xl:justify-between", tools: "@4xl:border-t-0 @4xl:pl-0 @4xl:flex-nowrap @4xl:shrink-0", filters: "@4xl:pr-0", form: "@4xl:[&>form]:grow-0" },
  "5xl": { box: "@5xl:flex-row @5xl:items-center @5xl:justify-between", tools: "@5xl:border-t-0 @5xl:pl-0 @5xl:flex-nowrap @5xl:shrink-0", filters: "@5xl:pr-0", form: "@5xl:[&>form]:grow-0" },
  "6xl": { box: "@6xl:flex-row @6xl:items-center @6xl:justify-between", tools: "@6xl:border-t-0 @6xl:pl-0 @6xl:flex-nowrap @6xl:shrink-0", filters: "@6xl:pr-0", form: "@6xl:[&>form]:grow-0" },
  "7xl": { box: "@7xl:flex-row @7xl:items-center @7xl:justify-between", tools: "@7xl:border-t-0 @7xl:pl-0 @7xl:flex-nowrap @7xl:shrink-0", filters: "@7xl:pr-0", form: "@7xl:[&>form]:grow-0" },
  "[1440px]": { box: "@[1440px]:flex-row @[1440px]:items-center @[1440px]:justify-between", tools: "@[1440px]:border-t-0 @[1440px]:pl-0 @[1440px]:flex-nowrap @[1440px]:shrink-0", filters: "@[1440px]:pr-0", form: "@[1440px]:[&>form]:grow-0" },
} as const;

type Props = {
  /** Pastillas de filtro (con su `role="group"`). */
  filters: ReactNode;
  /** Buscador, orden y vista. */
  tools: ReactNode;
  /** Ancho del contenedor desde el que todo cabe en una fila. Depende de cuántos filtros y herramientas tenga la vista. */
  rowFrom: keyof typeof ROW_FROM;
  /** Texto para lectores de pantalla (p. ej. "5 pedidos precisan de ti"). */
  children?: ReactNode;
};

/** Contenedor de filtros y herramientas de las listas: una fila si cabe y, si no, filtros arriba y herramientas debajo. */
export function ListToolbar({ filters, tools, rowFrom, children }: Props) {
  const bp = ROW_FROM[rowFrom];
  return (
    <div className="@container">
      <div className={`flex flex-col rounded-[28px] border border-line bg-surface ${bp.box}`}>
        <div className={`min-w-0 p-2 ${bp.filters}`}>{filters}</div>
        <div className={`flex flex-wrap items-center gap-2 border-t border-line p-2 [&>form]:grow [&>form]:max-w-sm ${bp.form} ${bp.tools}`}>{tools}</div>
        {children}
      </div>
    </div>
  );
}
