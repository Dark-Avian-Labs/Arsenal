import { MaterialSymbol, useLocale } from '@dark-avian-labs/ui';
import { memo } from 'react';
import { useTranslation } from 'react-i18next';

import type {
  WarframeColumn as Column,
  WarframeRow as Row,
} from '../../../shared/warframeTypes.js';
import {
  warframeColumnLabel,
  warframeStatusLabel,
  type ExitRowPhase,
} from './warframeConstants.js';
import { warframeDisplayName } from './warframeNames.js';
import {
  advancedToggleClass,
  advancedToggleGlyph,
  advancedVariantsVisible,
  isHelminthNonSubsumableRow,
  isRowCompleted,
  statusClass,
} from './warframeUtils.js';

const stepperMark = 'block h-0 w-0 border-x-[3px] border-x-transparent';

function StepperArrows({ className }: { className: string }) {
  return (
    <span
      className={`inline-flex shrink-0 flex-col items-center gap-1 ${className}`}
      aria-hidden="true"
    >
      <span className={`${stepperMark} border-b-[4px] border-b-current`} />
      <span className={`${stepperMark} border-t-[4px] border-t-current`} />
    </span>
  );
}

export type AdvancedPatch = Partial<{
  level: number;
  level_prime: number;
  valence_percent: number | null;
  valence_percent_prime: number | null;
  has_element: boolean;
  has_element_prime: boolean;
  has_orokin: boolean;
  has_orokin_prime: boolean;
  has_arcane: boolean;
  has_arcane_prime: boolean;
  has_exilus: boolean;
  has_exilus_prime: boolean;
}>;

type AdvancedLocalPatch = Partial<{
  level: number;
  level_prime: number;
  valence_percent: number | null;
  valence_percent_prime: number | null;
}>;

interface WarframeTableRowProps {
  row: Row;
  columns: Column[];
  advancedMode: boolean;
  isArcanesSheet: boolean;
  showAllVariants: boolean;
  effectiveMarketLinks: boolean;
  inlineMarketLayout: boolean;
  currentWorksheetName: string;
  exitPhase: ExitRowPhase | undefined;
  onToggle: (row: Row, column: Column) => void | Promise<void>;
  onAdvancedPatch: (row: Row, patch: AdvancedPatch) => void | Promise<void>;
  onDeleteOrphanRow: (row: Row) => void | Promise<void>;
  onHoldStart: (
    initialValue: number,
    direction: 1 | -1,
    min: number,
    max: number,
    applyLocal: (next: number) => void,
    commitRemote: (next: number) => void,
  ) => void;
  onHoldStop: (commitFinal?: boolean) => void;
  updateAdvancedProgressLocal: (rowId: number, patch: AdvancedLocalPatch) => void;
  checklist?: boolean;
}

export const WarframeTableRow = memo(function WarframeTableRow({
  row,
  columns,
  advancedMode,
  isArcanesSheet,
  showAllVariants,
  effectiveMarketLinks,
  inlineMarketLayout,
  currentWorksheetName,
  exitPhase,
  onToggle,
  onAdvancedPatch,
  onDeleteOrphanRow,
  onHoldStart,
  onHoldStop,
  updateAdvancedProgressLocal,
  checklist = false,
}: WarframeTableRowProps) {
  const { t } = useTranslation();
  const locale = useLocale();
  const displayName = warframeDisplayName(row, locale);
  const itemLabel = displayName || t('warframe.itemFallback');
  const isCompletedRow = isRowCompleted(row, columns, advancedMode, showAllVariants);
  const rowClassName = `${isCompletedRow ? 'warframe-completed-row ' : ''}${
    row.orphaned ? 'sync-mismatch-row ' : ''
  }${exitPhase === 'fill' ? 'warframe-row-exit-fill ' : ''}${
    exitPhase === 'push' ? 'warframe-row-exit-push' : ''
  }`.trim();
  const visibleVariants = advancedVariantsVisible(row, showAllVariants);

  return (
    <tr className={rowClassName}>
      <td className="item-name">
        <div className="flex items-center gap-2">
          <span>{displayName || t('warframe.unnamed')}</span>
          {row.orphaned ? (
            <button
              type="button"
              className="text-muted hover:text-danger rounded-ui-sm inline-flex shrink-0 items-center justify-center p-0.5 transition-colors"
              onClick={() => {
                void onDeleteOrphanRow(row);
              }}
              aria-label={t('warframe.row.removeAria', { name: itemLabel })}
              title={t('warframe.row.removeTitle')}
            >
              <MaterialSymbol name="delete" style={{ fontSize: 16 }} />
            </button>
          ) : null}
        </div>
      </td>
      {advancedMode && isArcanesSheet ? (
        <td className="status-cell">
          <div className={`status-cell-inner ${effectiveMarketLinks ? '' : 'justify-center'}`}>
            {(() => {
              const relevance = row.advanced_relevance?.normal;
              const progress = row.advanced_progress?.normal;
              const max = relevance?.max_level ?? 5;
              const current = progress?.level ?? 0;
              const levelMaxed = current >= max;
              const rowLabel = itemLabel;
              return (
                <>
                  <button
                    type="button"
                    className={`status-btn helminth-btn ${
                      levelMaxed ? 'yes' : 'empty'
                    } min-w-[82px] px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs`}
                    onMouseDown={(event) => {
                      const rect = event.currentTarget.getBoundingClientRect();
                      const direction: 1 | -1 = event.clientY < rect.top + rect.height / 2 ? 1 : -1;
                      onHoldStart(
                        current,
                        direction,
                        0,
                        max,
                        (next) => {
                          updateAdvancedProgressLocal(row.id, { level: next });
                        },
                        (next) => {
                          void onAdvancedPatch(row, { level: next });
                        },
                      );
                    }}
                    onMouseUp={() => onHoldStop(true)}
                    onMouseLeave={() => onHoldStop(true)}
                    onTouchEnd={() => onHoldStop(true)}
                    aria-label={t('warframe.row.rankFor', { name: rowLabel })}
                  >
                    <span className="flex w-full min-w-0 items-center justify-between gap-1">
                      <span className="tabular-nums">{current}</span>
                      <StepperArrows className={levelMaxed ? 'opacity-90' : 'opacity-80'} />
                    </span>
                  </button>
                  {effectiveMarketLinks ? (
                    row.market_href ? (
                      <a
                        href={row.market_href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="status-btn helminth-btn empty text-primary hover:text-primary/90 inline-flex shrink-0 no-underline"
                        aria-label={t('warframe.row.market', { name: rowLabel })}
                        title={t('warframe.row.openMarket')}
                      >
                        <MaterialSymbol
                          name="link_2"
                          className="leading-none"
                          style={{ fontSize: 15 }}
                        />
                      </a>
                    ) : (
                      <span
                        className="status-btn helminth-btn unavailable inline-flex shrink-0 cursor-not-allowed"
                        aria-disabled="true"
                        title={t('warframe.row.notOnMarket')}
                        aria-label={t('warframe.row.noMarket', { name: rowLabel })}
                      >
                        <MaterialSymbol
                          name="link_2"
                          className="leading-none"
                          style={{ fontSize: 15 }}
                        />
                      </span>
                    )
                  ) : null}
                </>
              );
            })()}
          </div>
        </td>
      ) : advancedMode ? (
        <>
          <td className="status-cell align-middle">
            <div className="status-cell-inner justify-end pr-1">
              <div className="text-muted flex flex-col gap-1 text-end text-[10px] leading-tight">
                {visibleVariants.map((variant) => (
                  <span
                    key={`${row.id}-vl-${variant}`}
                    className="flex min-h-[29px] items-center justify-end"
                  >
                    {variant === 'prime'
                      ? t('warframe.variants.prime')
                      : t('warframe.variants.normal')}
                  </span>
                ))}
              </div>
            </div>
          </td>
          <td className="status-cell">
            <div className="status-cell-inner justify-center">
              <div className="flex flex-col gap-1">
                {visibleVariants.map((variant) => {
                  const isPrime = variant === 'prime';
                  const relevance = row.advanced_relevance?.[variant];
                  const progress = row.advanced_progress?.[variant];
                  const enabled = isPrime
                    ? Boolean(row.advanced_relevance?.has_prime_variant)
                    : true;
                  const max = relevance?.max_level ?? 30;
                  const current = progress?.level ?? 0;
                  const levelMaxed = enabled && current >= max;
                  const key = isPrime ? 'level_prime' : 'level';
                  return (
                    <button
                      key={`level-${variant}`}
                      type="button"
                      className={`status-btn helminth-btn ${
                        !enabled ? 'unavailable' : levelMaxed ? 'yes' : 'empty'
                      } min-w-[82px] px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs`}
                      disabled={!enabled}
                      onMouseDown={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        const direction: 1 | -1 =
                          event.clientY < rect.top + rect.height / 2 ? 1 : -1;
                        onHoldStart(
                          current,
                          direction,
                          0,
                          max,
                          (next) => {
                            updateAdvancedProgressLocal(row.id, {
                              [key]: next,
                            } as AdvancedLocalPatch);
                          },
                          (next) => {
                            void onAdvancedPatch(row, { [key]: next } as AdvancedPatch);
                          },
                        );
                      }}
                      onMouseUp={() => onHoldStop(true)}
                      onMouseLeave={() => onHoldStop(true)}
                      onTouchEnd={() => onHoldStop(true)}
                      aria-label={t('warframe.row.levelFor', {
                        variant: isPrime
                          ? t('warframe.variants.prime')
                          : t('warframe.variants.normal'),
                        name: itemLabel,
                      })}
                    >
                      <span className="flex w-full min-w-0 items-center justify-between gap-1">
                        <span className="tabular-nums">{current}</span>
                        <StepperArrows className={levelMaxed ? 'opacity-90' : 'opacity-80'} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </td>
          <td className="status-cell">
            <div className="status-cell-inner justify-center">
              <div className="flex flex-col gap-1">
                {visibleVariants.map((variant) => {
                  const isPrime = variant === 'prime';
                  const relevance = row.advanced_relevance?.[variant];
                  const progress = row.advanced_progress?.[variant];
                  const enabled = Boolean(relevance?.valence);
                  const current = progress?.valence_percent ?? 25;
                  const valenceMax = 60;
                  const valenceMaxed = enabled && current >= valenceMax;
                  const key = isPrime ? 'valence_percent_prime' : 'valence_percent';
                  return (
                    <button
                      key={`valence-${variant}`}
                      type="button"
                      className={`status-btn helminth-btn ${
                        !enabled ? 'unavailable' : valenceMaxed ? 'yes' : 'empty'
                      } min-w-[82px] px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs`}
                      disabled={!enabled}
                      onMouseDown={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        const direction: 1 | -1 =
                          event.clientY < rect.top + rect.height / 2 ? 1 : -1;
                        onHoldStart(
                          current,
                          direction,
                          25,
                          valenceMax,
                          (next) => {
                            updateAdvancedProgressLocal(row.id, {
                              [key]: next,
                            } as AdvancedLocalPatch);
                          },
                          (next) => {
                            void onAdvancedPatch(row, { [key]: next } as AdvancedPatch);
                          },
                        );
                      }}
                      onMouseUp={() => onHoldStop(true)}
                      onMouseLeave={() => onHoldStop(true)}
                      onTouchEnd={() => onHoldStop(true)}
                      aria-label={t('warframe.row.valenceFor', {
                        variant: isPrime
                          ? t('warframe.variants.prime')
                          : t('warframe.variants.normal'),
                        name: itemLabel,
                      })}
                    >
                      <span className="flex w-full min-w-0 items-center justify-between gap-1">
                        <span className="tabular-nums">{current}</span>
                        <StepperArrows className={valenceMaxed ? 'opacity-90' : 'opacity-80'} />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </td>
          {(
            [
              ['has_element', 'element'],
              ['has_orokin', 'orokin'],
              ['has_arcane', 'arcane'],
              ['has_exilus', 'exilus'],
            ] as const
          ).map(([field, relevanceField]) => (
            <td key={`${row.id}-${field}`} className="status-cell">
              <div className="status-cell-inner justify-center">
                <div className="flex flex-col gap-1">
                  {visibleVariants.map((variant) => {
                    const isPrime = variant === 'prime';
                    const checked = Boolean(
                      isPrime
                        ? row.advanced_progress?.prime[
                            field as keyof NonNullable<Row['advanced_progress']>['prime']
                          ]
                        : row.advanced_progress?.normal[
                            field as keyof NonNullable<Row['advanced_progress']>['normal']
                          ],
                    );
                    const relevant = Boolean(
                      row.advanced_relevance?.[variant][
                        relevanceField as keyof NonNullable<Row['advanced_relevance']>['normal']
                      ],
                    );
                    const variantRelevance = row.advanced_relevance?.[variant];
                    const lockedOrokinAuto =
                      field === 'has_orokin' && checked && Boolean(variantRelevance?.auto_orokin);
                    const lockedWarframeArcaneAuto =
                      field === 'has_arcane' && relevant && currentWorksheetName === 'Warframes';
                    const interactive = relevant && !lockedOrokinAuto && !lockedWarframeArcaneAuto;
                    const lockedActive = lockedOrokinAuto || (lockedWarframeArcaneAuto && checked);
                    const key = isPrime ? `${field}_prime` : field;
                    return (
                      <button
                        key={`${row.id}-${key}`}
                        type="button"
                        className={`${advancedToggleClass(checked, interactive, lockedActive)} min-w-[82px] px-[var(--pad-control-sm-x)] py-[var(--pad-control-sm-y)] text-xs`}
                        disabled={!interactive}
                        tabIndex={lockedActive ? -1 : undefined}
                        onClick={() => {
                          void onAdvancedPatch(row, {
                            [key]: !checked,
                          } as AdvancedPatch);
                        }}
                        aria-label={t('warframe.row.fieldFor', {
                          variant: isPrime
                            ? t('warframe.variants.prime')
                            : t('warframe.variants.normal'),
                          field: t(`warframe.fields.${relevanceField}`),
                          name: itemLabel,
                        })}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <span>{advancedToggleGlyph(checked, interactive, lockedActive)}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </td>
          ))}
        </>
      ) : (
        columns.map((column) => {
          const value = row.values?.[String(column.id)] ?? '';
          const rowLabel = itemLabel;
          const columnLabel = warframeColumnLabel(column.name, t);
          const showInlineMarket = inlineMarketLayout && column.name !== 'Helminth';
          const variantHref = showInlineMarket
            ? isArcanesSheet || !/prime/i.test(column.name)
              ? (row.market_href_normal ?? row.market_href)
              : row.market_href_prime
            : undefined;

          const helminthLocked = column.name === 'Helminth' && isHelminthNonSubsumableRow(row);
          const helminthAria =
            column.name === 'Helminth'
              ? value === 'Yes'
                ? t('warframe.row.helminthDone', { name: rowLabel })
                : value === 'Unavailable' || helminthLocked
                  ? t('warframe.row.helminthNA', { name: rowLabel })
                  : t('warframe.row.helminthTodo', { name: rowLabel })
              : t('warframe.row.statusFor', { column: columnLabel, name: rowLabel });
          const statusButton = (
            <button
              type="button"
              className={statusClass(value, column.name, row)}
              onClick={() => {
                void onToggle(row, column);
              }}
              aria-label={helminthAria}
              disabled={value === 'Unavailable' || helminthLocked}
            >
              {value === 'Unavailable' || helminthLocked
                ? '—'
                : warframeStatusLabel(value, t) ||
                  t(column.name === 'Helminth' ? 'collection.no' : 'collection.missing')}
            </button>
          );

          return (
            <td key={`${row.id}-${column.id}`} className="status-cell">
              {checklist ? <span className="wf-check__label">{columnLabel}</span> : null}
              {showInlineMarket ? (
                <div className="status-cell-inner">
                  {statusButton}
                  {variantHref ? (
                    <a
                      href={variantHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="status-btn helminth-btn empty text-primary hover:text-primary/90 inline-flex shrink-0 no-underline"
                      aria-label={t('warframe.row.marketColumn', {
                        column: columnLabel,
                        name: rowLabel,
                      })}
                      title={t('warframe.row.openMarket')}
                    >
                      <MaterialSymbol
                        name="link_2"
                        className="leading-none"
                        style={{ fontSize: 15 }}
                      />
                    </a>
                  ) : (
                    <span
                      className="status-btn helminth-btn unavailable inline-flex shrink-0 cursor-not-allowed"
                      aria-disabled="true"
                      title={t('warframe.row.notOnMarket')}
                      aria-label={t('warframe.row.noMarketColumn', {
                        column: columnLabel,
                        name: rowLabel,
                      })}
                    >
                      <MaterialSymbol
                        name="link_2"
                        className="leading-none"
                        style={{ fontSize: 15 }}
                      />
                    </span>
                  )}
                </div>
              ) : (
                statusButton
              )}
            </td>
          );
        })
      )}
      {effectiveMarketLinks && !inlineMarketLayout ? (
        <td className="status-cell">
          {checklist ? <span className="wf-check__label">{t('warframe.table.market')}</span> : null}
          {row.market_href ? (
            <a
              href={row.market_href}
              target="_blank"
              rel="noopener noreferrer"
              className="status-btn empty text-primary hover:text-primary/90 inline-flex shrink-0 no-underline"
              aria-label={t('warframe.row.marketSell', { name: itemLabel })}
              title={t('warframe.row.openMarket')}
            >
              <MaterialSymbol name="link_2" className="leading-none" style={{ fontSize: 15 }} />
            </a>
          ) : (
            <span
              className="status-btn unavailable inline-flex shrink-0 cursor-not-allowed"
              aria-disabled="true"
              title={t('warframe.row.notOnMarket')}
              aria-label={t('warframe.row.noMarket', { name: itemLabel })}
            >
              <MaterialSymbol name="link_2" className="leading-none" style={{ fontSize: 15 }} />
            </span>
          )}
        </td>
      ) : null}
    </tr>
  );
});
