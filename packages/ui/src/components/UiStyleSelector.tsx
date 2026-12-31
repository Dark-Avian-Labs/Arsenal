import { useUiTranslation } from '../i18n/instance';
import { UI_STYLES, UI_STYLE_LABELS, useTheme } from '../theme/ThemeContext';
import { MenuToggle } from './MenuToggle';
import { SelectDropdown } from './SelectDropdown';

export function UiStyleSelector() {
  const { t } = useUiTranslation();
  const { uiStyle, setUiStyle, acrylic, toggleAcrylic } = useTheme();

  const options = UI_STYLES.map((style) => ({
    value: style,
    label: t('theme.styles.' + style, { defaultValue: UI_STYLE_LABELS[style] }),
  }));

  return (
    <>
      <div
        className="user-menu-appearance"
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        <span className="user-menu-appearance-label" id="ui-style-select-label">
          {t('theme.uiStyle')}
        </span>
        <SelectDropdown
          id="ui-style-select"
          value={uiStyle}
          options={options}
          onChange={(value) => {
            const style = UI_STYLES.find((candidate) => candidate === value);
            if (style) setUiStyle(style);
          }}
          buttonAriaLabel={t('theme.uiStyle')}
        />
      </div>
      <MenuToggle label={t('theme.acrylic')} checked={acrylic} onToggle={toggleAcrylic} />
    </>
  );
}
