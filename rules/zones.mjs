// Time zones for the tests, taken from the computer.

/** Runs `job` with the computer in another time zone. */
export function inZone(zone, job) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return job();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}

/** The clock changes of a zone between two moments: [[from, minutes ahead of UTC], ...]. */
export function clockChanges(zone, from, to) {
  return inZone(zone, () => {
    const minutesAt = (at) => -new Date(at).getTimezoneOffset();
    const changes = [[from, minutesAt(from)]];
    for (let day = from; day < to; day += 86_400_000) {
      let [low, high] = [day, day + 86_400_000];
      if (minutesAt(low) === minutesAt(high)) continue;
      while (high - low > 1) {
        const middle = Math.floor((low + high) / 2);
        if (minutesAt(middle) === minutesAt(low)) low = middle;
        else high = middle;
      }
      changes.push([high, minutesAt(high)]);
    }
    return changes;
  });
}
