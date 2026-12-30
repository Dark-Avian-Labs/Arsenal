import { apiJson, Button, Input } from '@dark-avian-labs/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { monthKey, formatMonthLabel } from '../../../shared/planMonth';
import { FormSelect } from '../../components/ui/FormSelect';
import { centsToInput, parseAmountToCents, formatMoney } from '../../lib/format';
import { household } from '../../lib/household';
import { canEdit, type Account, type Contribution, type PlanDetail } from '../../lib/types';

export function AccountBreakdownView({
  data,
  reload,
}: {
  data: PlanDetail;
  reload: () => Promise<void>;
}) {
  const {
    t,
    i18n: { language: locale },
  } = useTranslation();
  const money = (n: number, signed = false) => formatMoney(n, data.plan.currency, locale, signed);
  const period = monthKey(data.month.year, data.month.month);
  const [draft, setDraft] = useState<Contribution | null>(null);
  const [purpose, setPurpose] = useState<Account['purpose']>('personal');
  const [input, setInput] = useState<{ index: number; raw: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const editable = canEdit(data.role);
  const target = data.accounts.find((a) => a.id === draft?.account_id);
  const personal = data.accounts.filter((a) => a.id !== target?.id && a.purpose === 'personal');
  const rows = household(data, draft && purpose === 'shared' ? draft : undefined);
  const preview = rows.find((r) => r.account?.id === target?.id);
  const needed = Math.max(0, -(preview?.netCents ?? 0));
  const invalid = input && (parseAmountToCents(input.raw, locale) ?? Infinity) > needed;
  function open(a: Account, monthly: boolean) {
    const rules = data.contributions?.filter((c) => c.account_id === a.id);
    const existing =
      (monthly && rules?.find((c) => c.period === period)) || rules?.find((c) => !c.period);
    const others = data.accounts.filter((b) => b.id !== a.id && b.purpose === 'personal');
    setPurpose(a.purpose ?? 'personal');
    setError('');
    setInput(null);
    setDraft({
      account_id: a.id,
      first_id: others[0]?.id ?? '',
      second_id: others[1]?.id ?? '',
      share: 5000,
      first_cents: null,
      ...existing,
      period: monthly ? period : '',
    });
  }
  async function save(reset = false) {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      await apiJson('/api/plans/' + data.plan.id + '/accounts/' + draft.account_id + '/funding', {
        method: 'PUT',
        body: JSON.stringify({
          period: draft.period,
          purpose,
          split: reset || purpose !== 'shared' ? null : draft,
        }),
      });
      await reload();
      setDraft(null);
    } catch {
      setError(t('budget.splitError'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="account-deck">
        {rows.map(({ account: a, incomeCents, expenseCents, netCents, transfer, payments }) => {
          const shared = a?.purpose === 'shared';
          const override = data.contributions?.some(
            (c) => c.account_id === a?.id && c.period === period,
          );
          const available = netCents + transfer;
          return (
            <section
              key={a?.id ?? 'unassigned'}
              className={'glass-shell budget-card account-swatch--' + a?.color}
            >
              <header>
                <span className="account-swatch" />
                <h2>{a?.name ?? t('budget.unassigned')}</h2>
                {a && editable && (
                  <button className="text-muted" disabled={busy} onClick={() => open(a, false)}>
                    {t('budget.' + (a.purpose ?? 'personal'))} ▾
                  </button>
                )}
              </header>
              <dl>
                {[
                  [t('plan.income'), money(incomeCents)],
                  [t('plan.expenses'), money(expenseCents)],
                  [t('budget.transfer'), money(transfer, true)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
              <div className="budget-balance">
                <span>{t('budget.available')}</span>
                <strong className={available < 0 ? 'text-danger' : ''}>
                  {money(available, true)}
                </strong>
              </div>
              {shared && (
                <>
                  <p className="text-muted text-sm">
                    {t('budget.needed')} · {money(Math.max(0, -netCents))}
                  </p>
                  <dl>
                    {payments.map(({ name, cents }, i) => (
                      <div key={i}>
                        <dt>{name}</dt>
                        <dd>{money(cents)}</dd>
                      </div>
                    ))}
                  </dl>
                  {editable && (
                    <Button
                      disabled={busy || !payments.length}
                      variant="accent"
                      onClick={() => open(a, true)}
                    >
                      {t(override ? 'budget.override' : 'budget.adjust')}
                    </Button>
                  )}
                </>
              )}
            </section>
          );
        })}
      </div>
      {editable && !data.accounts.some((a) => a.purpose === 'shared') && !draft && (
        <p className="glass-shell budget-note">
          {t(data.accounts.length < 3 ? 'budget.onboard' : 'budget.setup')}
        </p>
      )}
      {target && draft && (
        <section className="glass-shell budget-card split-editor">
          <header>
            <h2>{target.name}</h2>
            <span className="text-muted">
              {draft.period
                ? formatMonthLabel(data.month.year, data.month.month, locale)
                : t('budget.defaults')}
            </span>
          </header>
          {!draft.period && (
            <div className="budget-tabs">
              {(['personal', 'shared', 'savings'] as const).map((v) => (
                <button key={v} aria-pressed={purpose === v} onClick={() => setPurpose(v)}>
                  {t('budget.' + v)}
                </button>
              ))}
            </div>
          )}
          {target.purpose === 'shared' && purpose !== 'shared' && <p>{t('budget.clear')}</p>}
          {purpose === 'shared' &&
            (personal.length < 2 ? (
              <p>{t('budget.two')}</p>
            ) : (
              <>
                <div className="budget-pair">
                  {(['first_id', 'second_id'] as const).map((key, i) => (
                    <div key={key} className="grid gap-2">
                      <FormSelect
                        label={t('budget.contributor') + ' ' + (i + 1)}
                        value={draft[key]}
                        options={personal.map((a) => ({ value: a.id, label: a.name }))}
                        onChange={(v) => setDraft({ ...draft, [key]: v })}
                      />
                      {draft.period ? (
                        <Input
                          aria-label={t('entry.amount') + ' ' + (i + 1)}
                          inputMode="decimal"
                          value={
                            input?.index === i
                              ? input.raw
                              : centsToInput(preview?.payments[i]?.cents ?? 0, locale)
                          }
                          onChange={(e) => {
                            const raw = e.target.value;
                            setInput({ index: i, raw });
                            const value = parseAmountToCents(raw, locale);
                            if (value == null || value > needed) return;
                            const first = i ? needed - value : value;
                            setDraft({
                              ...draft,
                              share: needed ? Math.round((first / needed) * 10000) : 5000,
                              first_cents: first,
                            });
                          }}
                        />
                      ) : (
                        <strong>{money(preview?.payments[i]?.cents ?? 0)}</strong>
                      )}
                    </div>
                  ))}
                </div>
                <input
                  aria-label={t('budget.adjust')}
                  className="w-full"
                  type="range"
                  min={0}
                  max={10000}
                  step={25}
                  value={draft.share}
                  onChange={(e) => {
                    setInput(null);
                    setDraft({ ...draft, share: e.target.valueAsNumber, first_cents: null });
                  }}
                />
                <div className="flex justify-between">
                  <span>{draft.share / 100}%</span>
                  <button
                    className="text-accent"
                    onClick={() => {
                      setInput(null);
                      setDraft({ ...draft, first_cents: null, share: 5000 });
                    }}
                  >
                    50 / 50
                  </button>
                  <span>{(10000 - draft.share) / 100}%</span>
                </div>
                {invalid && <p role="alert">{t('budget.limit', { amount: money(needed) })}</p>}
              </>
            ))}
          {error && (
            <p className="text-danger" role="alert">
              {error}
            </p>
          )}
          <footer>
            {draft.period && (
              <button className="text-accent" disabled={busy} onClick={() => void save(true)}>
                {t('budget.reset')}
              </button>
            )}
            <Button
              className="ml-auto"
              variant="cancel"
              disabled={busy}
              onClick={() => setDraft(null)}
            >
              {t('app.cancel')}
            </Button>
            <Button
              variant="accent"
              disabled={
                busy ||
                (purpose === 'shared' &&
                  (!!invalid ||
                    !draft.first_id ||
                    !draft.second_id ||
                    draft.first_id === draft.second_id))
              }
              onClick={() => void save()}
            >
              {t('app.save')}
            </Button>
          </footer>
        </section>
      )}
    </>
  );
}
