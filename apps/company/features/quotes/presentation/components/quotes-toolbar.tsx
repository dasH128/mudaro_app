import Form from "next/form";
import Link from "next/link";

import { Icon } from "@/app/components/app-icon";
import { ListToolbar } from "@/app/components/list-toolbar";
import type { Locale } from "@/app/i18n/config";
import { ROUTES, localePath } from "@/app/lib/routes";
import { DEFAULT_SORT, SORTS, type QuoteSort } from "@/features/quotes/domain/filters";
import { PROPOSAL_STATUSES, type QuoteStatus } from "@/features/quotes/domain/types";
import { quotesHref } from "../quotes-href";
import type { QuotesText } from "../quotes-text";
import { SortMenu } from "@/app/components/sort-menu";

type Props = {
  lang: Locale;
  t: QuotesText;
  status: QuoteStatus | undefined;
  q: string;
  sort: QuoteSort;
  total: number;
  counts: Record<QuoteStatus, number>;
};

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";
const chip = `inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-bold ${focusRing}`;
const field =
  "flex h-10 items-center rounded-full border border-status-off-border px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary";

export function QuotesToolbar({ lang, t, status, q, sort, total, counts }: Props) {
  const { list } = t;
  const tabs = [
    { key: undefined, label: list.tabs.all, count: total },
    ...PROPOSAL_STATUSES.map((key) => ({ key, label: list.tabs[key], count: counts[key] })),
  ];

  return (
    <ListToolbar
      rowFrom="5xl"
      filters={
        <div role="group" aria-label={list.filterLabel} className="inline-flex flex-wrap gap-1">
          {tabs.map((tab) => {
            const selected = tab.key === status;
            return (
              <Link
                key={tab.key ?? "all"}
                href={quotesHref(lang, { status: tab.key, q, sort })}
                aria-current={selected ? "true" : undefined}
                className={`${chip} ${selected ? "border-foreground bg-foreground text-background" : "border-transparent text-foreground hover:bg-surface-soft"}`}
              >
                {tab.label} <span className="opacity-70">{tab.count}</span>
              </Link>
            );
          })}
        </div>
      }
      tools={
        <>
          {/* GET a la misma ruta: filtros y orden viajan en la URL */}
          <Form action={localePath(lang, ROUTES.quotes.list)} className="mr-auto w-52.5 min-w-0 basis-52.5">
            {status ? <input type="hidden" name="status" value={status} /> : null}
            {sort !== DEFAULT_SORT ? <input type="hidden" name="sort" value={sort} /> : null}
            <label className={`${field} w-full gap-2`}>
              <Icon name="search" size={16} className="text-muted" />
              <span className="sr-only">{list.searchLabel}</span>
              <input
                type="search"
                name="q"
                defaultValue={q}
                placeholder={list.searchPlaceholder}
                className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-field-placeholder"
              />
            </label>
          </Form>
          <SortMenu
            label={list.sortLabel}
            value={sort}
            options={SORTS.map((value) => ({ value, label: list.sort[value], href: quotesHref(lang, { status, q, sort: value }) }))}
          />
        </>
      }
    />
  );
}
