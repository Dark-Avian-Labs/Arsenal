import type { TFunction } from 'i18next';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { amountForMonth, isDueInMonth } from '../../../shared/dueThisMonth';
import { formatMonthLabel } from '../../../shared/planMonth';
import { isPaymentProvider } from '../../../shared/providers';
import { formatDueDay, formatDueMonthDay, formatMoney } from '../../lib/format';
import type { Account, Category, Entry } from '../../lib/types';
import { PRINT_FONT_START_PT, splitPrintSections, stepPrintFont } from './printLayout';

type PrintRow = { entry: Entry; signed: number };
type PrintSection = { category: Category; rows: PrintRow[] };

export function PrintView({
  planName,
  categories,
  entries,
  accounts,
  currency,
  locale,
  year,
  month,
}: {
  planName: string;
  categories: Category[];
  entries: Entry[];
  accounts: Account[];
  currency: string;
  locale: string;
  year: number;
  month: number;
}) {
  const { t } = useTranslation();
  const pageRef = useRef<HTMLElement>(null);
  const accountMap = new Map(accounts.map((account) => [account.id, account.name]));
  const monthLabel = formatMonthLabel(year, month, locale);

  const sections: PrintSection[] = [...categories]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((category) => {
      const rows = entries
        .filter((entry) => entry.category_id === category.id && isDueInMonth(entry, year, month))
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((entry) => {
          const amount = amountForMonth(entry, year, month) ?? entry.amount_cents;
          const signed = entry.kind === 'income' ? amount : -amount;
          return { entry, signed };
        });
      return { category, rows };
    })
    .filter((section) => section.rows.length > 0);

  const fitKey = [
    locale,
    currency,
    year,
    month,
    ...sections.map((section) =>
      [
        section.category.id,
        section.category.name,
        ...section.rows.map(
          (row) =>
            `${row.entry.id}:${row.entry.name}:${row.signed}:${row.entry.provider ?? ''}:${row.entry.comment ?? ''}:${row.entry.frequency}:${row.entry.due_day}`,
        ),
      ].join(','),
    ),
  ].join('|');

  const [fontsReady, setFontsReady] = useState(false);
  const [fit, setFit] = useState({
    key: `${fitKey}|${fontsReady}`,
    columns: 1 as 1 | 2,
    pt: PRINT_FONT_START_PT,
    open: false,
  });
  const layoutKey = `${fitKey}|${fontsReady}`;
  if (fit.key !== layoutKey) {
    setFit({ key: layoutKey, columns: 1, pt: PRINT_FONT_START_PT, open: false });
  }

  useEffect(() => {
    let live = true;
    void document.fonts?.ready.then(() => {
      if (live) setFontsReady(true);
    });
    return () => {
      live = false;
    };
  }, []);

  useLayoutEffect(() => {
    const page = pageRef.current;
    if (!page || fit.key !== layoutKey) return;
    if (page.scrollHeight <= page.clientHeight + 1) return;

    const next = stepPrintFont(fit.pt);
    if (next !== null) {
      setFit((prev) => (prev.pt === next ? prev : { ...prev, pt: next }));
      return;
    }
    if (fit.columns === 1) {
      setFit((prev) =>
        prev.columns === 2 && prev.pt === PRINT_FONT_START_PT
          ? prev
          : { ...prev, columns: 2, pt: PRINT_FONT_START_PT },
      );
      return;
    }
    if (!fit.open) setFit((prev) => ({ ...prev, open: true }));
  }, [fit, layoutKey]);

  const [left, right] =
    fit.columns === 2 ? splitPrintSections(sections) : [sections, [] as PrintSection[]];
  const paired = right.length > 0;

  return (
    <div className="print-sheet">
      <div className="print-sheet__toolbar no-print">
        <p className="text-muted text-sm">
          {t('plan.printHint', { month: monthLabel })}{' '}
          {fit.open ? t('plan.printHintOverflow') : null}
        </p>
        <button type="button" className="btn btn-accent shrink-0" onClick={() => window.print()}>
          {t('plan.print')}
        </button>
      </div>

      <div className={`print-sheet__frame${fit.open ? ' print-sheet__frame--open' : ''}`}>
        <div className="print-sheet__scaler">
          <article
            ref={pageRef}
            className={`print-sheet__page${fit.open ? ' print-sheet__page--open' : ''}`}
            style={{ fontSize: `${fit.pt}pt` }}
          >
            <header className="print-sheet__header">
              <h1>{planName}</h1>
              <p>{monthLabel}</p>
            </header>

            {sections.length === 0 ? (
              <p>{t('plan.printEmpty', { month: monthLabel })}</p>
            ) : (
              <div className={`print-sheet__columns${paired ? ' print-sheet__columns--pair' : ''}`}>
                <PrintTable
                  sections={left}
                  accountMap={accountMap}
                  currency={currency}
                  locale={locale}
                  month={month}
                  t={t}
                />
                {paired ? (
                  <PrintTable
                    sections={right}
                    accountMap={accountMap}
                    currency={currency}
                    locale={locale}
                    month={month}
                    t={t}
                  />
                ) : null}
              </div>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}

function dueLabel(entry: Entry, month: number, locale: string, t: TFunction): string {
  if (entry.frequency === 'monthly') return formatDueDay(entry.due_day, locale);
  const when = formatDueMonthDay(month, entry.due_day, locale);
  const freq =
    entry.frequency === 'quarterly'
      ? t('entry.quarterly')
      : entry.frequency === 'halfyearly'
        ? t('entry.halfyearly')
        : entry.frequency === 'yearly'
          ? t('entry.yearly')
          : t('entry.once');
  return `${when} ${freq}`;
}

function printNote(entry: Entry, t: TFunction): string {
  const provider = isPaymentProvider(entry.provider) ? t(`entry.providers.${entry.provider}`) : '';
  return [provider, entry.comment].filter((part) => part).join(', ');
}

function PrintTable({
  sections,
  accountMap,
  currency,
  locale,
  month,
  t,
}: {
  sections: PrintSection[];
  accountMap: Map<string, string>;
  currency: string;
  locale: string;
  month: number;
  t: TFunction;
}) {
  return (
    <table className="print-sheet__table">
      <colgroup>
        <col className="print-sheet__col-name" />
        <col className="print-sheet__col-amount" />
        <col className="print-sheet__col-day" />
        <col className="print-sheet__col-account" />
        <col className="print-sheet__col-comment" />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{t('entry.name')}</th>
          <th scope="col" className="print-sheet__amount">
            {t('entry.amount')}
          </th>
          <th scope="col" className="print-sheet__day">
            {t('plan.printDue')}
          </th>
          <th scope="col">{t('entry.account')}</th>
          <th scope="col">{t('entry.comment')}</th>
        </tr>
      </thead>
      <tbody>
        {sections.map((section) => (
          <Fragment key={section.category.id}>
            <tr className="print-sheet__category">
              <th scope="rowgroup" colSpan={5}>
                {section.category.name}
              </th>
            </tr>
            {section.rows.map(({ entry, signed }) => (
              <tr key={entry.id}>
                <td>
                  {entry.name}
                  {entry.kind === 'credit' ? ` (${t('entry.credit')})` : ''}
                </td>
                <td className="print-sheet__amount">
                  {formatMoney(signed, currency, locale, true)}
                </td>
                <td className="print-sheet__day">{dueLabel(entry, month, locale, t)}</td>
                <td>{entry.account_id ? (accountMap.get(entry.account_id) ?? '') : ''}</td>
                <td>{printNote(entry, t)}</td>
              </tr>
            ))}
          </Fragment>
        ))}
      </tbody>
    </table>
  );
}
