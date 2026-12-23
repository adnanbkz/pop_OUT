import { defaultSettings } from '../src/shared/engine.ts';
import type { PersistedState, Settings } from '../src/shared/types.ts';

/** What a new user has, with some settings changed. */
export function defaultState(settings: Partial<Settings> = {}): PersistedState {
  const base = defaultSettings('en');
  return {
    version: 1,
    settings: { ...base, ...settings },
    customPets: [],
    history: [],
    lastPresetId: base.presets[0].id,
    lastGoalMin: 25,
    recentTasks: [],
    tasks: [],
  };
}
