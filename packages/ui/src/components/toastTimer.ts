// Pause reasons can overlap (e.g. keyboard focus while the tab is hidden).
export function toastTimer(remaining: number, dismiss: () => void) {
  let started = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (paused: boolean) => {
    if (paused && timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
      remaining -= performance.now() - started;
    } else if (!paused && timer === undefined) {
      started = performance.now();
      timer = setTimeout(dismiss, remaining);
    }
  };
}
