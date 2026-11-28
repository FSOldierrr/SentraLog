const { EmbedBuilder } = require('discord.js');
const { botName } = require('../config');

const colors = { low: 0x2ecc71, medium: 0xf1c40f, high: 0xe67e22, critical: 0xe74c3c };
const mention = id => id ? '<@' + id + '>' : undefined;
const channelMention = id => id ? '<#' + id + '>' : undefined;
const roleMention = id => id ? '<@&' + id + '>' : undefined;
const timestamp = milliseconds => milliseconds ? '<t:' + Math.floor(milliseconds / 1000) + ':F>' : undefined;
const line = (label, value) => '**' + label + '** · ' + value;

function clip(value, limit, t) {
  const text = String(value);
  if (text.length <= limit) return text;
  const prefix = text.slice(0, limit - t.truncated.length).replace(/[\uD800-\uDBFF]$/, '');
  return prefix + t.truncated;
}

function baseEmbed(title, t) {
  return new EmbedBuilder().setTitle(clip(title, 256, t));
}

function logEmbed(t, log, auditMissing) {
  const fields = [
    [t.actor, mention(log.actorId) ?? t.unknown],
    [t.target, log.target ?? t.none],
    [t.channel, channelMention(log.channelId) ?? t.none],
    [t.severity, t.levels[log.level]],
  ];
  const footer = clip([botName, log.guildId, log.actorId, log.targetId, log.channelId]
    .filter(Boolean).join(' · '), 1024, t);
  if (auditMissing) fields.push([t.permissions, t.auditWarning]);
  const embed = baseEmbed(t.events[log.event], t).setColor(colors[log.level])
    .setTimestamp(log.at).setFooter({ text: footer })
    .addFields(fields.map(([name, value]) => ({ name, value: clip(value, 160, t), inline: true })));
  return embed.setDescription(clip(log.description || t.events[log.event], 4096, t));
}

module.exports = { baseEmbed, logEmbed, clip, mention, channelMention, roleMention, timestamp, line };
