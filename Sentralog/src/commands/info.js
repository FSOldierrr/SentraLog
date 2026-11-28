const { ChannelType, PermissionFlagsBits } = require('discord.js');
const { dangerousPermissions } = require('../config');
const { keys } = require('./definitions');
const { baseEmbed, clip, line, mention, roleMention, timestamp } = require('../utils/embeds');
const { noMentions } = require('../utils/logger');

function fields(embed, t, pairs) {
  return embed.addFields(pairs.map(([name, value]) => ({
    name, value: clip(value ?? t.unknown, 1024, t), inline: true,
  })));
}
const bool = (t, value) => value ? t.yes : t.no;

async function server(interaction, t) {
  const guild = interaction.guild;
  const [members, channels] = await Promise.all([guild.members.fetch(), guild.channels.fetch()]);
  const bots = members.filter(member => member.user.bot).size;
  const count = (...types) => channels.filter(channel => channel && types.includes(channel.type)).size;
  const embed = fields(baseEmbed(guild.name, t), t, [
    [t.id, guild.id], [t.owner, mention(guild.ownerId)], [t.created, timestamp(guild.createdTimestamp)],
    [t.members, guild.memberCount + '\n' + line(t.humans, members.size - bots) + '\n' + line(t.bots, bots)],
    [t.channels, [
      line(t.text, count(ChannelType.GuildText, ChannelType.GuildAnnouncement)),
      line(t.voice, count(ChannelType.GuildVoice, ChannelType.GuildStageVoice)),
      line(t.category, count(ChannelType.GuildCategory)),
    ].join('\n')],
    [t.roles, guild.roles.cache.size],
    [t.boost, line(t.tier, guild.premiumTier) + '\n' + line(t.count, guild.premiumSubscriptionCount ?? t.unknown)],
    [t.verification, t.verificationLevels[guild.verificationLevel]], [t.emojis, guild.emojis.cache.size],
  ]);
  const icon = guild.iconURL();
  if (icon) embed.setThumbnail(icon);
  return embed;
}

async function role(interaction, t) {
  const selected = interaction.options.getRole(t.options.role, true);
  await interaction.guild.members.fetch();
  const permissions = selected.permissions.toArray().map(name => {
    const label = t.permissionNames[name] ?? name;
    return dangerousPermissions.includes(name) ? '**' + label + '**' : label;
  });
  return fields(baseEmbed(selected.name, t).setColor(selected.color), t, [
    [t.id, selected.id], [t.color, selected.hexColor], [t.created, timestamp(selected.createdTimestamp)],
    [t.members, selected.members.size], [t.position, selected.position],
    [t.hoist, bool(t, selected.hoist)], [t.mentionable, bool(t, selected.mentionable)],
    [t.managed, bool(t, selected.managed)],
  ]).setDescription(clip(line(t.permissions, permissions.join(', ') || t.none), 4096, t));
}

async function user(interaction, t) {
  const selected = interaction.options.getUser(t.options.user) ?? interaction.user;
  let member = interaction.guild.members.cache.get(selected.id);
  if (!member || member.partial) {
    try {
      member = await interaction.guild.members.fetch(selected.id);
    } catch (error) {
      if (error.code !== 10007) throw error;
    }
  }
  const roles = member?.roles.cache.filter(item => item.id !== interaction.guild.id);
  return fields(baseEmbed(selected.username, t).setThumbnail(selected.displayAvatarURL()), t, [
    [t.id, selected.id], [t.created, timestamp(selected.createdTimestamp)],
    [t.joined, timestamp(member?.joinedTimestamp)], [t.roles, roles?.map(item => roleMention(item.id)).join(' ') || t.none],
    [t.permissionNames.Administrator, member ? bool(t, member.permissions.has(PermissionFlagsBits.Administrator)) : t.unknown],
  ]);
}

function help(t) {
  const commands = ['setup', ...keys].map(key => '\x60/' + t.commandNames[key] + '\x60 · ' + t.commandDescriptions[key]);
  const levels = Object.entries(t.levels).map(([level, label]) => line(label, t[level + 'Help']));
  return baseEmbed(t.helpTitle, t).setDescription(commands.join('\n') + '\n\n' + levels.join('\n'));
}

async function handleInfo(key, interaction, t) {
  const started = performance.now();
  await interaction.deferReply();
  const latency = Math.round(performance.now() - started);
  const duration = value => value >= 0 ? value + ' ' + t.milliseconds : t.unknown;
  const actions = {
    server: () => server(interaction, t),
    role: () => role(interaction, t),
    user: () => user(interaction, t),
    help: () => help(t),
    ping: () => fields(baseEmbed(t.latency, t), t, [
      [t.websocket, duration(interaction.client.ws.ping)], [t.api, duration(latency)],
    ]),
  };
  await interaction.editReply({ embeds: [await actions[key]()], allowedMentions: noMentions });
}

module.exports = { handleInfo };
