import { SelectDropdown } from '@dark-avian-labs/ui';
import { CLASS_DISPLAY_NAMES, outOfRangeArtifactLabels } from '@shared/catalog';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Inventory } from './Inventory';
import { ArtifactPortrait, artifactStatLines } from './tabShared';
import type { ArtifactView } from './types';
import { classIconSrc } from './worIcons';

function ArtifactMark({ row }: { row: ArtifactView }) {
  const { t } = useTranslation();
  if (row.exclusive_hero_portrait) {
    return (
      <img
        className="gear-tile__overlay gear-tile__overlay--tl object-top"
        onError={(e) => (e.currentTarget.hidden = true)}
        src={row.exclusive_hero_portrait}
        alt={row.exclusive_hero_name ?? t('wearer.exclusive')}
      />
    );
  }
  const classKey = row.class;
  const src = classKey ? classIconSrc(classKey) : undefined;
  if (!classKey || !src) return null;
  return (
    <img
      className="gear-tile__overlay gear-tile__overlay--tl gear-tile__overlay--class invert-on-light"
      src={src}
      alt={CLASS_DISPLAY_NAMES[classKey] ?? classKey}
    />
  );
}

export function ArtifactsTab({
  artifacts,
  onAdd,
  onEdit,
  onDelete,
}: {
  artifacts: ArtifactView[];
  onDelete: (id: number) => Promise<void>;
  onAdd: () => void;
  onEdit: (row: ArtifactView) => void;
}) {
  const { t } = useTranslation();
  const artifactsByName = useMemo(
    () =>
      artifacts
        .slice()
        .sort(
          (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }) || a.id - b.id,
        ),
    [artifacts],
  );

  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('');
  const filtered = artifactsByName.filter(
    (row) =>
      (!group || group === row.class) &&
      [row.name, row.exclusive_hero_name, row.equipped_hero_name]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  const portrait = (row: ArtifactView, size: number) => (
    <ArtifactPortrait
      title={row.name}
      src={row.portrait_path}
      size={size}
      promotion={row.promotion}
      rarity={row.rarity}
      starRating={row.star_rating}
      mark={<ArtifactMark row={row} />}
    />
  );
  return (
    <Inventory
      kind="artifacts"
      items={filtered}
      total={artifacts.length}
      onAdd={onAdd}
      onEdit={onEdit}
      onDelete={onDelete}
      reset={() => {
        setQuery('');
        setGroup('');
      }}
      filters={
        <>
          <input
            type="search"
            className="form-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={t('inventory.search')}
            placeholder={t('inventory.search')}
          />
          <SelectDropdown
            buttonAriaLabel={t('filters.class')}
            value={group}
            onChange={setGroup}
            options={[
              { value: '', label: t('inventory.classes') },
              ...Object.entries(CLASS_DISPLAY_NAMES)
                .filter(([key]) => artifacts.some((row) => row.class === key))
                .map(([value, label]) => ({ value, label })),
            ]}
          />
        </>
      }
      renderTile={(row) => (
        <>
          <span className="gear-stamp__face">
            {portrait(row, 88)}
            {row.equipped_hero_portrait && (
              <img
                className="gear-tile__overlay gear-tile__overlay--br object-top"
                onError={(e) => (e.currentTarget.hidden = true)}
                src={row.equipped_hero_portrait}
                alt={row.equipped_hero_name ?? t('wearer.equipped')}
              />
            )}
          </span>
          <span className="artifact-stamp__name">{row.name}</span>
          <span className="text-muted text-xs">
            {t('artifactForm.level')} {row.level}
          </span>
          {!!outOfRangeArtifactLabels(row).length && (
            <span className="inventory-warning">
              {t('common.outOfRange', { labels: outOfRangeArtifactLabels(row).join(', ') })}
            </span>
          )}
        </>
      )}
      renderDetails={(row) => (
        <>
          <div className="inventory-art">{portrait(row, 116)}</div>
          <div className="text-center">
            <h2 id="inspector-name">{row.name}</h2>
            <p className="text-muted text-sm">
              {t('artifactForm.level')} {row.level} · {t('artifactForm.promotion')} {row.promotion}
            </p>
          </div>
          <div className="inventory-rolls">
            {artifactStatLines(row).map((line) => (
              <strong key={line.key} className={line.illegal ? 'text-danger' : ''}>
                {line.text}
              </strong>
            ))}
          </div>
          {row.class && (
            <p className="text-sm">
              {t('filters.class')} · {CLASS_DISPLAY_NAMES[row.class]}
            </p>
          )}
          {row.exclusive_hero_name && (
            <p className="text-sm">
              {t('wearer.exclusive')} · {row.exclusive_hero_name}
            </p>
          )}
        </>
      )}
    />
  );
}
