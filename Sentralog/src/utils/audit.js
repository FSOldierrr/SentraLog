const { setTimeout: delay } = require('node:timers/promises');
const { auditDelay, auditWindow } = require('../config');

// https://docs.discord.com/developers/resources/audit-log
function canAudit(guild) {
  return Boolean(guild.members.me?.permissions.has('ViewAuditLog'));
}

function recent(entry, at) {
  return entry.createdTimestamp >= at - auditWindow
    && entry.createdTimestamp <= at + auditDelay;
}

async function findAudit(guild, { actions, targetId, match }, at) {
  if (!canAudit(guild)) return null;
  await delay(Math.max(0, at + auditDelay - Date.now()));
  try {
    const results = await Promise.all(actions.map(type => guild.fetchAuditLogs({ type, limit: 25 })));
    return results.flatMap(result => [...result.entries.values()])
      .filter(entry => recent(entry, at)
        && (!targetId || entry.targetId === targetId)
        && (!match || match(entry)))
      .sort((a, b) => b.createdTimestamp - a.createdTimestamp)[0] ?? null;
  } catch (error) {
    console.error(guild.id, error);
    return null;
  }
}

module.exports = { canAudit, findAudit, recent };
