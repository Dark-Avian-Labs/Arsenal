import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';

import { useUiTranslation } from '../i18n/instance';
import { MaterialSymbol } from '../icons';

export interface SelectDropdownOption {
  value: string;
  label: string;
  iconSrc?: string;
  swatchClass?: string;
}

function SelectOptionLabel({
  option,
  fallback,
}: {
  option?: SelectDropdownOption;
  fallback: string;
}) {
  const label = option?.label ?? fallback;
  return (
    <>
      {option?.swatchClass ? (
        <span className={`account-swatch ${option.swatchClass}`} aria-hidden />
      ) : null}
      {option?.iconSrc ? (
        <img src={option.iconSrc} alt="" className="select-dropdown-icon" />
      ) : null}
      <span className="min-w-0 truncate">{label}</span>
    </>
  );
}

interface MenuRect {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  mode: 'attached' | 'floating';
}

interface SelectDropdownProps {
  value: string;
  options: SelectDropdownOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  id?: string;
  buttonAriaLabel?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  disabled?: boolean;
  triggerClassName?: string;
  placement?: 'attached' | 'floating';
  preserveOrder?: boolean;
}

const MENU_GAP_PX = 4;
const VIEWPORT_MARGIN_PX = 8;
const MENU_MAX_HEIGHT_PX = 224;
const FLOATING_MIN_SPACE_PX = 80;

const DEFAULT_TRIGGER_CLASS_NAME =
  'user-menu-select-trigger flex w-full cursor-pointer items-center justify-between gap-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-50';

export function SelectDropdown({
  value,
  options,
  onChange,
  placeholder: placeholderProp,
  className = '',
  id,
  buttonAriaLabel,
  open: controlledOpen,
  onOpenChange,
  disabled,
  triggerClassName = DEFAULT_TRIGGER_CLASS_NAME,
  placement = 'attached',
  preserveOrder = false,
}: SelectDropdownProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const { t } = useUiTranslation();
  const placeholder = placeholderProp ?? t('common.select');
  const [focusedIndex, setFocusedIndex] = useState(0);
  const [menuRect, setMenuRect] = useState<MenuRect | null>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;
  const setOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setUncontrolledOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );
  const closeToTrigger = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const displayOptions = useMemo(() => {
    if (preserveOrder) return options;
    const selectedIdx = options.findIndex((o) => o.value === value);
    if (selectedIdx < 0) return options;
    const selected = options[selectedIdx];
    const rest = options.filter((_, i) => i !== selectedIdx);
    return [selected, ...rest];
  }, [options, preserveOrder, value]);

  const updateMenuPosition = useCallback(() => {
    const btn = buttonRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom - MENU_GAP_PX - VIEWPORT_MARGIN_PX;
    const useFloating = placement === 'floating' || spaceBelow < FLOATING_MIN_SPACE_PX;
    let next: MenuRect;

    if (useFloating) {
      const spaceAbove = r.top - MENU_GAP_PX - VIEWPORT_MARGIN_PX;
      const openAbove = spaceBelow < FLOATING_MIN_SPACE_PX && spaceAbove > spaceBelow;
      const availableSpace = openAbove ? spaceAbove : spaceBelow;
      const maxHeight = Math.min(MENU_MAX_HEIGHT_PX, Math.max(0, availableSpace));
      next = {
        top: openAbove ? r.top - MENU_GAP_PX - maxHeight : r.bottom + MENU_GAP_PX,
        left: r.left,
        width: r.width,
        maxHeight,
        mode: 'floating',
      };
    } else {
      const spaceFromTop = window.innerHeight - r.top - VIEWPORT_MARGIN_PX;
      const maxHeight = Math.min(MENU_MAX_HEIGHT_PX, Math.max(FLOATING_MIN_SPACE_PX, spaceFromTop));
      next = { top: r.top, left: r.left, width: r.width, maxHeight, mode: 'attached' };
    }

    setMenuRect((prev) =>
      prev &&
      prev.top === next.top &&
      prev.left === next.left &&
      prev.width === next.width &&
      prev.maxHeight === next.maxHeight &&
      prev.mode === next.mode
        ? prev
        : next,
    );
  }, [placement]);

  useLayoutEffect(() => {
    if (!open) {
      setMenuRect(null);
      return;
    }
    const onScroll = (event: Event) => {
      if (!menuRef.current?.contains(event.target as Node)) updateMenuPosition();
    };
    updateMenuPosition();
    window.addEventListener('resize', updateMenuPosition);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      window.removeEventListener('resize', updateMenuPosition);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [open, updateMenuPosition]);

  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t)) return;
      if (menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open, setOpen]);

  useEffect(() => {
    if (!open) return;
    const selectedIdx = displayOptions.findIndex((option) => option.value === value);
    setFocusedIndex(selectedIdx < 0 ? 0 : selectedIdx);
  }, [displayOptions, open, value]);

  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => {
      const el = optionRefs.current[focusedIndex];
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: 'nearest' });
    });
    return () => cancelAnimationFrame(raf);
  }, [open, focusedIndex]);

  const selected = options.find((o) => o.value === value);
  const label = selected?.label ?? placeholder;

  const listboxId = id ? `${id}-listbox` : undefined;
  const buttonId = id ? `${id}-button` : undefined;

  const isAttachedOpen = open && menuRect?.mode === 'attached';

  const handleListboxKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (displayOptions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setFocusedIndex((i) => Math.min(displayOptions.length - 1, i + 1));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setFocusedIndex((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = displayOptions[focusedIndex];
      if (opt) {
        onChange(opt.value);
        closeToTrigger();
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeToTrigger();
      return;
    }
    if (e.key === 'Tab') {
      // Focus the trigger without preventDefault so Tab moves on from the trigger, not from the portal.
      closeToTrigger();
    }
  };

  const menuNode =
    open &&
    menuRect &&
    typeof document !== 'undefined' &&
    createPortal(
      <div
        ref={menuRef}
        id={listboxId}
        role="listbox"
        onKeyDown={handleListboxKeyDown}
        style={{
          position: 'fixed',
          top: menuRect.top,
          left: menuRect.left,
          right: 'auto',
          width: menuRect.width,
          zIndex: 10000,
        }}
        className={`select-dropdown-menu select-dropdown-menu--${menuRect.mode}`}
      >
        <div className="select-dropdown-scroll" style={{ maxHeight: menuRect.maxHeight }}>
          {displayOptions.map((opt, i) => {
            const isSelected = opt.value === value;
            const isFocused = focusedIndex === i;
            return (
              <button
                key={opt.value === '' ? '__empty__' : opt.value}
                ref={(el) => {
                  optionRefs.current[i] = el;
                }}
                type="button"
                role="option"
                tabIndex={isFocused ? 0 : -1}
                aria-selected={isSelected}
                className={`select-dropdown-item text-xs outline-none ${
                  isSelected ? 'is-selected' : ''
                }`}
                onFocus={() => setFocusedIndex(i)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                  }
                }}
                onClick={() => {
                  onChange(opt.value);
                  closeToTrigger();
                }}
              >
                <SelectOptionLabel option={opt} fallback={opt.label} />
              </button>
            );
          })}
        </div>
      </div>,
      document.body,
    );

  return (
    <div ref={rootRef} className={`relative min-w-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        id={buttonId}
        className={`${triggerClassName}${isAttachedOpen ? ' select-dropdown-trigger--open' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={buttonAriaLabel ?? placeholder}
        disabled={disabled}
        onClick={() => {
          if (!disabled) setOpen(!open);
        }}
        onKeyDown={(e) => {
          if (open && e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          }
        }}
      >
        <span
          className={`flex min-w-0 flex-1 flex-nowrap items-center gap-2 ${value ? 'text-foreground' : 'text-muted'}`}
          title={label}
        >
          <SelectOptionLabel option={selected} fallback={placeholder} />
        </span>
        <span aria-hidden className="text-muted inline-flex shrink-0 items-center justify-center">
          {open ? (
            <MaterialSymbol name="keyboard_arrow_up" style={{ fontSize: 16 }} />
          ) : (
            <MaterialSymbol name="keyboard_arrow_down" style={{ fontSize: 16 }} />
          )}
        </span>
      </button>
      {menuNode}
    </div>
  );
}
