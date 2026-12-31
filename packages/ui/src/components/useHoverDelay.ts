import { useEffect, useRef, type PointerEvent } from 'react';

// Only a preview that actually opened warms up its group.
const lastPreview = new WeakMap<Element, number>();

export function useHoverDelay(show: (open: boolean) => void, disabled = false) {
  const timer = useRef<number | undefined>(undefined);
  const active = useRef<Element | null>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function leave() {
    window.clearTimeout(timer.current);
    if (active.current) {
      lastPreview.set(active.current, performance.now());
      active.current = null;
      show(false);
    }
  }
  return {
    onPointerEnter(event: PointerEvent<HTMLElement>) {
      if (disabled || event.pointerType !== 'mouse' || event.buttons) return;
      const el = event.currentTarget;
      const group =
        el.closest('[data-hover-group]') ??
        el.parentElement?.closest('[role="group"], tbody, .grid, .flex') ??
        el.parentElement ??
        el;
      const open = () => {
        active.current = group;
        show(true);
      };
      if (performance.now() - (lastPreview.get(group) ?? -Infinity) < 300) open();
      else timer.current = window.setTimeout(open, 350);
    },
    onPointerLeave: leave,
    onPointerCancel: leave,
    onPointerDown: leave,
  };
}
