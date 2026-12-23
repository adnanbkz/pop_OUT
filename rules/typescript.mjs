// The TypeScript rules of the Windows app, called by name. This is what the cases are made from.
import * as diary from '../windows/src/shared/diary.ts';
import * as engine from '../windows/src/shared/engine.ts';
import * as match from '../windows/src/shared/match.ts';
import * as motivation from '../windows/src/shared/motivation.ts';
import * as nudge from '../windows/src/shared/nudge.ts';
import * as quiet from '../windows/src/shared/quiet.ts';
import * as recent from '../windows/src/shared/recent.ts';
import * as shield from '../windows/src/shared/shield.ts';
import * as timeline from '../windows/src/shared/timeline.ts';
import * as today from '../windows/src/shared/today.ts';

const rules = { ...diary, ...engine, ...match, ...motivation, ...nudge, ...quiet, ...recent, ...shield, ...timeline, ...today };

/** Calls a rule and gives its answer as it would be saved. */
export function callTypeScript(name, args) {
  if (name === 'setZone') return null; // it reads the zone of the computer: see inZone
  args = structuredClone(args);
  if (name === 'todayList') args.push(engine.localDateKey);
  const answer = rules[name](...args);
  return answer === undefined ? null : JSON.parse(JSON.stringify(answer));
}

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
