export const defaults = {
  autoRefresh: true,
  refreshInterval: 60,
  timezone: 'Asia/Manila'
};

const key = id => `wattwise-admin-preferences-${id}`;

export function readPreferences(id) {
  try {
    const value = JSON.parse(
      localStorage.getItem(key(id)) || '{}'
    );

    return {
      autoRefresh:
        typeof value.autoRefresh === 'boolean'
          ? value.autoRefresh
          : defaults.autoRefresh,

      refreshInterval:
        [30, 60, 120, 300].includes(value.refreshInterval)
          ? value.refreshInterval
          : defaults.refreshInterval,

      timezone:
        ['Asia/Manila', 'UTC'].includes(value.timezone)
          ? value.timezone
          : defaults.timezone
    };
  } catch {
    return { ...defaults };
  }
}

export function savePreferences(id, preferences) {
  localStorage.setItem(
    key(id),
    JSON.stringify(preferences)
  );
}
