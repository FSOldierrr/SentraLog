const groups = {
  member: ['memberJoin', 'memberLeave', 'voiceActivity', 'username', 'memberRoles', 'nickname', 'avatar'],
  moderation: ['warn', 'voiceMute', 'voiceUnmute', 'jail', 'unjail', 'ban', 'unban', 'kick',
    'autoMod', 'timeout', 'timeoutEnd'],
  message: ['messageUpdate', 'messageDelete', 'messageDeleteBulk'],
  server: ['guildUpdate', 'emojiCreate', 'emojiUpdate', 'emojiDelete', 'inviteCreate', 'inviteDelete',
    'webhookCreate', 'botAdd', 'stickerCreate', 'stickerDelete'],
  channel: ['channelCreate', 'channelUpdate', 'channelDelete'],
  role: ['roleCreate', 'roleUpdate', 'roleDelete'],
};
const aliases = {
  voiceJoin: 'voiceActivity', voiceLeave: 'voiceActivity', voiceMove: 'voiceActivity',
  roleAdd: 'memberRoles', roleRemove: 'memberRoles',
  rolePermissions: 'roleUpdate', channelPermissions: 'channelUpdate',
};
const byEvent = Object.fromEntries(
  Object.entries(groups).flatMap(([group, events]) => events.map(event => [event, group])),
);
const legacy = { voiceActivity: 'voice', memberRoles: 'role' };

function isEventEnabled(settings, event) {
  const key = aliases[event] ?? event;
  const group = byEvent[key];
  if (!settings || !group) return false;
  return settings.log_options.groups?.[group]?.includes(key) ??
    settings.enabled_categories.includes(legacy[key] ?? group);
}

module.exports = { groups, isEventEnabled };
