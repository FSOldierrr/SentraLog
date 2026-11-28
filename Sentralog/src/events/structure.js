const { AuditLogEvent: A, Events, PermissionFlagsBits, PermissionsBitField } = require('discord.js');
const { channelMention, roleMention, mention, line } = require('../utils/embeds');
const languages = require('../i18n');
const { isDeepStrictEqual } = require('node:util');

const admin = PermissionFlagsBits.Administrator;
const audit = (targetId, action, match) => ({ targetId, actions: [action], match });
const roleTarget = role => ({ targetId: role.id, target: roleMention(role.id), category: 'role', level: 'medium' });
const channelTarget = channel => ({ targetId: channel.id, target: channel.name, channelId: channel.id, category: 'channel', level: 'medium' });
const names = (bits, t) => new PermissionsBitField(bits).toArray().map(name => t.permissionNames[name] ?? name).join(', ') || t.none;
const roleFields = ['name', 'hexColor', 'hoist', 'mentionable', 'rawPosition', 'icon', 'unicodeEmoji'];
const roleLabels = { hexColor: 'color', rawPosition: 'position' };
const channelFields = ['name', 'type', 'topic', 'nsfw', 'parentId', 'rawPosition', 'rateLimitPerUser',
  'defaultThreadRateLimitPerUser', 'bitrate', 'userLimit', 'rtcRegion', 'videoQualityMode',
  'defaultAutoArchiveDuration', 'availableTags', 'defaultSortOrder', 'defaultForumLayout'];

function differences(before, after, keys) {
  return keys.filter(key => !isDeepStrictEqual(before[key], after[key]));
}

function display(key, value, t) {
  if (value == null || value === '') return t.none;
  if (typeof value === 'boolean') return value ? t.yes : t.no;
  if (key === 'parentId') return channelMention(value);
  if (Array.isArray(value)) return value.map(item => item.name).join(', ') || t.none;
  return String(value);
}

function describe(fields, before, after, t) {
  return fields.map(key => {
    const label = roleLabels[key] ?? key;
    return line(t.updateFields[label] ?? t[label],
      display(key, before[key], t) + ' → ' + display(key, after[key], t));
  });
}

module.exports = (log, client, db) => ({
  [Events.GuildRoleCreate]: role => log(role.guild, {
    ...roleTarget(role), event: 'roleCreate', audit: audit(role.id, A.RoleCreate),
  }),
  [Events.GuildRoleDelete]: role => log(role.guild, {
    ...roleTarget(role), target: role.name, event: 'roleDelete', track: 'destruction', audit: audit(role.id, A.RoleDelete),
  }),
  [Events.GuildRoleUpdate]: (before, after) => {
    const oldBits = before.permissions.bitfield;
    const newBits = after.permissions.bitfield;
    const fields = differences(before, after, roleFields);
    if (oldBits === newBits && !fields.length) return;
    const permissionsChanged = oldBits !== newBits;
    return log(after.guild, {
      ...roleTarget(after), event: permissionsChanged ? 'rolePermissions' : 'roleUpdate',
      level: !(oldBits & admin) && (newBits & admin) ? 'critical' : 'medium',
      audit: audit(after.id, A.RoleUpdate, permissionsChanged
        ? entry => entry.changes?.some(change => change.key === 'permissions') : undefined),
      description: t => [
        ...(permissionsChanged ? [
          line(t.added, names(newBits & ~oldBits, t)), line(t.removed, names(oldBits & ~newBits, t)),
        ] : []),
        ...describe(fields, before, after, t),
      ].join('\n'),
    });
  },
  [Events.ChannelCreate]: channel => log(channel.guild, {
    ...channelTarget(channel), event: 'channelCreate', audit: audit(channel.id, A.ChannelCreate),
  }),
  [Events.ChannelDelete]: channel => {
    if (!channel.guild) return;
    const settings = db.get(channel.guild.id);
    if (settings?.log_channel_id === channel.id) {
      db.clearChannel(channel.guild.id, channel.id);
      const t = languages[settings.language];
      console.warn(t.channelGone, channel.guild.id, channel.id);
    }
    return log(channel.guild, {
      ...channelTarget(channel), event: 'channelDelete', track: 'destruction', audit: audit(channel.id, A.ChannelDelete),
    });
  },
  [Events.ChannelUpdate]: async (before, after) => {
    if (!after.guild) return;
    const fields = differences(before, after, channelFields);
    const metadata = fields.length ? log(after.guild, {
      ...channelTarget(after), event: 'channelUpdate', audit: audit(after.id, A.ChannelUpdate),
      description: t => describe(fields, before, after, t).join('\n'),
    }) : null;
    const old = before.permissionOverwrites?.cache;
    const current = after.permissionOverwrites?.cache;
    if (!old || !current) return metadata;
    const overwrites = [...new Set([...old.keys(), ...current.keys()])].map(id => {
      const from = old.get(id);
      const to = current.get(id);
      if (from?.allow.bitfield === to?.allow.bitfield && from?.deny.bitfield === to?.deny.bitfield) return;
      const action = from ? (to ? A.ChannelOverwriteUpdate : A.ChannelOverwriteDelete) : A.ChannelOverwriteCreate;
      const everyone = id === after.guild.id;
      const label = (from ?? to).type === 0 ? roleMention(id) : mention(id);
      return log(after.guild, {
        ...channelTarget(after), target: label, targetId: id,
        event: 'channelPermissions', level: everyone ? 'high' : 'medium',
        audit: audit(after.id, action, entry => entry.extra?.id === id),
        description: t => [
          everyone ? t.everyone : label,
          line(t.before, t.allow + ' · ' + names(from?.allow.bitfield ?? 0n, t)),
          line(t.before, t.deny + ' · ' + names(from?.deny.bitfield ?? 0n, t)),
          line(t.after, t.allow + ' · ' + names(to?.allow.bitfield ?? 0n, t)),
          line(t.after, t.deny + ' · ' + names(to?.deny.bitfield ?? 0n, t)),
        ].join('\n'),
      });
    });
    await Promise.all([metadata, ...overwrites]);
  },
  [Events.VoiceStateUpdate]: async (before, after) => {
    const mute = before.channelId && after.channelId && before.serverMute !== after.serverMute
      ? log(after.guild, {
        event: after.serverMute ? 'voiceMute' : 'voiceUnmute', category: 'moderation', level: 'medium',
        target: mention(after.id), targetId: after.id, channelId: after.channelId,
        audit: audit(after.id, A.MemberUpdate, entry => entry.changes?.some(change => change.key === 'mute')),
      }) : null;
    if (before.channelId === after.channelId) return mute;
    const event = before.channelId ? (after.channelId ? 'voiceMove' : 'voiceLeave') : 'voiceJoin';
    await Promise.all([mute, log(after.guild, {
      event, category: 'voice', level: 'low', target: mention(after.id), targetId: after.id,
      channelId: after.channelId ?? before.channelId,
      actorId: event === 'voiceJoin' ? after.id : undefined,
      audit: event === 'voiceJoin' ? undefined : {
        targetId: after.id,
        actions: [event === 'voiceMove' ? A.MemberMove : A.MemberDisconnect],
        match: entry => event !== 'voiceMove' || entry.extra?.channel?.id === after.channelId,
      },
      description: t => [
        line(t.before, channelMention(before.channelId) ?? t.none),
        line(t.after, channelMention(after.channelId) ?? t.none),
      ].join('\n'),
    })]);
  },
});
