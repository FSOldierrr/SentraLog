const { suspicionWindow, cooldown, thresholds } = require('../config');

function createSuspicion() {
  const windows = new Map();
  const incidents = new Map();
  let nextCleanup = 0;
  return (guildId, type, actorId, now = Date.now(), at = now) => {
    if (type !== 'joins' && !actorId) return null;
    if (now >= nextCleanup) {
      for (const [key, state] of windows) {
        if (now - state.last >= suspicionWindow) windows.delete(key);
      }
      for (const [key, incident] of incidents) {
        if (now - incident.started >= cooldown) incidents.delete(key);
      }
      nextCleanup = now + cooldown;
    }

    const incidentKey = guildId + ':' + type;
    const key = incidentKey + ':' + (actorId ?? '');
    const state = windows.get(key) ?? { times: [], last: at };
    state.last = Math.max(state.last, at);
    const rules = Object.entries(thresholds[type]);
    state.times = [...state.times, at].filter(time => state.last - time < suspicionWindow)
      .sort((a, b) => a - b).slice(-rules[0][1]);
    windows.set(key, state);

    const level = rules.find(([, minimum]) => state.times.length >= minimum)?.[0];
    if (!level) return null;
    const current = incidents.get(incidentKey);
    if (current && now - current.started < cooldown) {
      if (current.level !== 'high' || level !== 'critical') return null;
      current.level = level;
      return { level, count: state.times.length, incident: current };
    }

    const incident = { started: now, level };
    incidents.set(incidentKey, incident);
    return { level, count: state.times.length, incident };
  };
}

module.exports = { createSuspicion };
