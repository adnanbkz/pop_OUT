// Friendly names for app IDs. The IDs still decide what counts as work; names are only shown.

/** The app's name from its launcher entry, or the raw ID when it has none. */
export function appName(info, id) {
  return info.get(id.toLowerCase())?.name || id;
}

/** IDs sorted by the name people see, so "Firefox" sits next to "Files", not under "org.". */
export function sortByName(ids, info, locale) {
  return [...ids].sort((a, b) => appName(info, a).localeCompare(appName(info, b), locale, { sensitivity: 'base' }));
}

/** IDs whose name hasn't been asked for yet: each once, ignoring case, skipping empty ones. */
export function unknownIds(ids, info, pending) {
  const missing = new Map();
  for (const id of ids) {
    const key = typeof id === 'string' ? id.toLowerCase() : '';
    if (key && !info.has(key) && !pending.has(key) && !missing.has(key)) missing.set(key, id);
  }
  return [...missing.values()];
}
