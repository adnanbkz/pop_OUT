// Wait until a burst of calls is over, then run once.

export interface Debounced<R> {
  (): void;
  /** Run now if a call is waiting (e.g. the app is quitting); returns what it returned. */
  flush(): R | undefined;
}

/** Calls `fn` once, `ms` after the last call of a burst. */
export function debounce<R>(fn: () => R, ms: number): Debounced<R> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = (): R => {
    timer = undefined;
    return fn();
  };
  const debounced = (() => {
    clearTimeout(timer);
    timer = setTimeout(run, ms);
  }) as Debounced<R>;
  debounced.flush = () => {
    if (timer === undefined) return undefined;
    clearTimeout(timer);
    return run();
  };
  return debounced;
}
