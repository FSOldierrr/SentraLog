const { AuditLogEvent, Events } = require('discord.js');
const { mention, line, clip } = require('../utils/embeds');

const links = message => [...message.attachments.values()].map(file => file.url).join('\n');
const content = (message, t) => message.content ?? t.uncached;

module.exports = (log, client) => {
  const sent = new Set();
  const isOwn = message => message.author?.id === client.user.id || sent.has(message.id);
  return {
    [Events.MessageCreate]: message => {
      if (message.author?.id !== client.user.id) return;
      sent.add(message.id);
      if (sent.size > 10000) sent.delete(sent.values().next().value);
    },
    [Events.MessageDelete]: message => {
      if (isOwn(message)) {
        sent.delete(message.id);
        return;
      }
      const authorId = message.author?.id;
      return log(message.guild, {
        event: 'messageDelete', category: 'message', level: 'low',
        target: mention(authorId), targetId: message.id, channelId: message.channelId,
        audit: authorId ? {
          actions: [AuditLogEvent.MessageDelete], targetId: authorId,
          match: entry => entry.extra?.channel?.id === message.channelId,
        } : undefined,
        description: t => [
          line(t.author, mention(authorId) ?? t.unknown), clip(content(message, t), 2600, t),
          line(t.attachments, clip(links(message) || t.none, 1300, t)),
        ].filter(Boolean).join('\n'),
      });
    },
    [Events.MessageUpdate]: (before, after) => {
      if (isOwn(after) || isOwn(before)) return;
      if (before.content === after.content && links(before) === links(after)) return;
      return log(after.guild, {
        event: 'messageUpdate', category: 'message', level: 'low',
        actorId: after.author?.id, target: mention(after.author?.id),
        targetId: after.id, channelId: after.channelId,
        description: t => [
          line(t.before, clip([content(before, t), links(before)].filter(Boolean).join('\n') || t.none, 1950, t)),
          line(t.after, clip([content(after, t), links(after)].filter(Boolean).join('\n') || t.none, 1950, t)),
        ].join('\n'),
      });
    },
    [Events.MessageBulkDelete]: (messages, channel) => {
      const visible = messages.filter(message => !isOwn(message));
      for (const id of messages.keys()) sent.delete(id);
      if (!visible.size) return;
      return log(channel.guild, {
        event: 'messageDeleteBulk', category: 'message', level: 'high',
        channelId: channel.id, targetId: channel.id,
        audit: { actions: [AuditLogEvent.MessageBulkDelete], targetId: channel.id },
        description: t => line(t.count, visible.size),
        files: t => [{
          name: t.bulkFile,
          attachment: Buffer.from([...visible.values()].map(message => [
            line(t.id, message.id), line(t.author, message.author?.id ?? t.unknown),
            content(message, t), links(message),
          ].join('\n')).join('\n\n'), 'utf8'),
        }],
      });
    },
  };
};
