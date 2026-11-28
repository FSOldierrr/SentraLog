const { AuditLogEvent: A, Events } = require('discord.js');
const { auditDelay } = require('../config');
const { setTimeout: delay } = require('node:timers/promises');
const { recent } = require('../utils/audit');
const { line, channelMention, mention } = require('../utils/embeds');

const guildFields = {
  name: 'name', ownerId: 'owner', verificationLevel: 'verification', icon: 'icon', banner: 'banner',
  description: 'description', systemChannelId: 'systemChannel', afkChannelId: 'afkChannel',
  afkTimeout: 'afkTimeout', explicitContentFilter: 'contentFilter', defaultMessageNotifications: 'notifications',
  rulesChannelId: 'rulesChannel', publicUpdatesChannelId: 'publicUpdatesChannel', features: 'features',
  preferredLocale: 'locale', mfaLevel: 'mfa', nsfwLevel: 'nsfw',
  premiumProgressBarEnabled: 'progressBar', systemChannelFlags: 'systemFlags',
  safetyAlertsChannelId: 'safetyAlertsChannel', splash: 'splash', discoverySplash: 'discoverySplash',
};

function display(guild, key, t) {
  const value = guild[key];
  if (key === 'verificationLevel') return t.verificationLevels[value] ?? t.unknown;
  if (key === 'afkTimeout') return value + ' ' + t.seconds;
  if (key === 'ownerId') return mention(value) ?? t.none;
  if (key.endsWith('ChannelId')) return channelMention(value) ?? t.none;
  if (['icon', 'banner', 'splash', 'discoverySplash'].includes(key)) return guild[key + 'URL']() ?? t.none;
  if (typeof value === 'boolean') return value ? t.yes : t.no;
  return String(value?.bitfield ?? value ?? '') || t.none;
}

function asset(log, object, event, action, guild = object.guild) {
  return log(guild, {
    event, category: 'server', level: 'low', target: object.name, targetId: object.id,
    audit: { actions: [action], targetId: object.id },
  });
}

function invite(log, item, event, action) {
  return log(item.guild, {
    event, category: 'server', level: 'low', target: item.code, targetId: item.code,
    channelId: item.channelId, actorId: item.inviter?.id,
    audit: {
      actions: [action],
      match: entry => entry.target?.code === item.code ||
        entry.changes?.some(change => change.key === 'code' && (change.new ?? change.old) === item.code),
    },
  });
}

module.exports = log => ({
  [Events.InviteCreate]: item => invite(log, item, 'inviteCreate', A.InviteCreate),
  [Events.InviteDelete]: item => invite(log, item, 'inviteDelete', A.InviteDelete),
  [Events.GuildEmojiCreate]: emoji => asset(log, emoji, 'emojiCreate', A.EmojiCreate),
  [Events.GuildEmojiUpdate]: (before, after) => log(after.guild, {
    event: 'emojiUpdate', category: 'server', level: 'low', target: after.name, targetId: after.id,
    audit: { actions: [A.EmojiUpdate], targetId: after.id },
    description: t => [
      line(t.before, before.name), line(t.after, after.name),
    ].join('\n'),
  }),
  [Events.GuildEmojiDelete]: emoji => asset(log, emoji, 'emojiDelete', A.EmojiDelete),
  [Events.GuildStickerCreate]: sticker => asset(log, sticker, 'stickerCreate', A.StickerCreate),
  [Events.GuildStickerDelete]: sticker => asset(log, sticker, 'stickerDelete', A.StickerDelete),
  [Events.GuildAuditLogEntryCreate]: async (entry, guild) => {
    if (![A.WebhookCreate, A.InviteCreate, A.InviteDelete].includes(entry.action)) return;
    const at = Date.now();
    if (!recent(entry, at)) return;
    const field = key => {
      const change = entry.changes?.find(item => item.key === key);
      return change?.new ?? change?.old;
    };
    const channelId = field('channel_id') ?? entry.target?.channelId ?? entry.target?.channel_id;
    if (entry.action !== A.WebhookCreate) {
      // Discord only sends invite gateway events to bots with Manage Channels in that channel.
      // https://docs.discord.com/developers/events/gateway-events#invites
      const channel = guild.channels.cache.get(channelId);
      if (channel?.permissionsFor(guild.members.me)?.has('ManageChannels')) return;
      const code = field('code') ?? entry.target?.code;
      await delay(auditDelay);
      return log(guild, {
        event: entry.action === A.InviteCreate ? 'inviteCreate' : 'inviteDelete',
        category: 'server', level: 'low', at, entry, target: code, targetId: code, channelId,
      });
    }
    await delay(auditDelay);
    return log(guild, {
      event: 'webhookCreate', category: 'server', level: 'medium', at, entry,
      target: field('name') ?? entry.target?.name ?? entry.targetId, targetId: entry.targetId,
      channelId,
    });
  },
  [Events.GuildUpdate]: (before, after) => {
    const fields = Object.keys(guildFields).filter(key => {
      const old = before[key]?.bitfield ?? before[key];
      const current = after[key]?.bitfield ?? after[key];
      return Array.isArray(old) ? [...old].sort().join(',') !== [...current].sort().join(',') : old !== current;
    });
    if (!fields.length) return;
    return log(after, {
      event: 'guildUpdate', category: 'server', level: 'medium', target: after.name, targetId: after.id,
      audit: { actions: [A.GuildUpdate], targetId: after.id },
      description: t => fields.map(key => line(t[guildFields[key]],
        display(before, key, t) + ' → ' + display(after, key, t))).join('\n'),
    });
  },
});
