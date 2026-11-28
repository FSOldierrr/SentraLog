const {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, RoleSelectMenuBuilder, StringSelectMenuBuilder, MessageFlags,
} = require('discord.js');
const { requiredPermissions } = require('../config');
const { groups, isEventEnabled } = require('../log-events');
const languages = require('../i18n');
const { guildCommands } = require('./definitions');
const { baseEmbed, channelMention } = require('../utils/embeds');
const { noMentions } = require('../utils/logger');

function missingPermissions(guild, channel = null) {
  const serverPermissions = guild.members.me?.permissions;
  const channelPermissions = channel ? channel.permissionsFor(guild.members.me) : serverPermissions;
  return requiredPermissions.filter(name => !(name === 'ViewAuditLog' ? serverPermissions : channelPermissions)?.has(name));
}

const permissionList = (t, missing) => missing.map(name => t.permissionNames[name]).join(', ') || t.none;
const fixedIds = ['setup:tr', 'setup:en', 'setup:categories', 'setup:group', 'setup:role:warn', 'setup:role:jail'];
const supported = id => fixedIds.includes(id)
  || (id.startsWith('setup:events:') && Object.hasOwn(groups, id.slice('setup:events:'.length)));
const row = component => new ActionRowBuilder().addComponents(component);

function createSetup(db) {
  const queues = new Map();
  // Serialize settings and command registration for a guild.
  function serialize(guildId, operation) {
    const work = (queues.get(guildId) ?? Promise.resolve()).catch(() => {}).then(operation);
    queues.set(guildId, work);
    return work.finally(() => {
      if (queues.get(guildId) === work) queues.delete(guildId);
    });
  }

  // https://docs.discord.com/developers/interactions/application-commands#bulk-overwrite-guild-application-commands
  const sync = guild => serialize(guild.id, () => {
    const settings = db.get(guild.id);
    if (settings) return guild.commands.set(guildCommands(settings.language));
  });

  async function panel(guild, group) {
    const settings = db.get(guild.id);
    const t = languages[settings.language];
    let channel;
    if (settings.log_channel_id) {
      try {
        channel = await guild.channels.fetch(settings.log_channel_id);
      } catch (error) {
        if (error.code === 10003) {
          db.clearChannel(guild.id, settings.log_channel_id);
          console.warn(t.channelGone, guild.id, settings.log_channel_id);
        } else if (![50001, 50013].includes(error.code)) {
          throw error;
        }
      }
    }
    const groupMenu = new StringSelectMenuBuilder().setCustomId('setup:group')
      .setPlaceholder(t.pickGroup)
      .addOptions(Object.keys(groups).map(value => ({
        label: t.categoryNames[value], value, default: value === group,
      })));
    const eventMenu = new StringSelectMenuBuilder().setCustomId('setup:events:' + group)
      .setPlaceholder(t.pickEvents).setMinValues(0).setMaxValues(groups[group].length)
      .addOptions(groups[group].map(value => ({
        label: t.events[value], value, default: isEventEnabled(settings, value),
      })));
    const components = [row(groupMenu), row(eventMenu)];
    const embed = baseEmbed(t.setupTitle, t).addFields(
      { name: t.channel, value: channelMention(db.get(guild.id).log_channel_id) ?? t.none },
      { name: t.missing, value: permissionList(t, missingPermissions(guild, channel)) },
    );
    if (group === 'moderation') {
      const notes = [t.moderationRoles];
      if (!guild.members.me?.permissions.has('ManageGuild')) notes.push(t.autoModPermission);
      embed.setDescription(notes.join('\n'));
      for (const kind of ['warn', 'jail']) {
        const input = new RoleSelectMenuBuilder().setCustomId('setup:role:' + kind)
          .setPlaceholder(t.roleSelectors[kind]).setMinValues(0).setMaxValues(1);
        const selected = settings.log_options.roles?.[kind];
        if (guild.roles.cache.has(selected)) input.setDefaultRoles(selected);
        components.push(row(input));
      }
    }
    return { content: null, embeds: [embed], components, allowedMentions: noMentions };
  }

  async function handle(interaction, t) {
    if (!interaction.memberPermissions?.has('Administrator')) {
      await interaction.reply({ content: t.adminOnly, flags: MessageFlags.Ephemeral });
      return;
    }
    if (interaction.isChatInputCommand()) {
      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId('setup:tr').setLabel(t.unicode).setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId('setup:en').setLabel(t.english).setStyle(ButtonStyle.Secondary),
      );
      await interaction.reply({ content: t.setupPrompt, flags: MessageFlags.Ephemeral, components: [row] });
      return;
    }
    await interaction.deferUpdate();
    await serialize(interaction.guildId, async () => {
      let group = 'member';
      if (interaction.isButton()) {
        const language = interaction.customId.slice('setup:'.length);
        await interaction.guild.commands.set(guildCommands(language));
        db.setLanguage(interaction.guildId, language);
      } else if (!db.get(interaction.guildId) || interaction.customId === 'setup:categories') {
        await interaction.editReply({ content: t.stale, components: [] });
        return;
      } else if (interaction.customId === 'setup:group') {
        if (!Object.hasOwn(groups, interaction.values[0])) return;
        group = interaction.values[0];
      } else if (interaction.isRoleSelectMenu()) {
        group = 'moderation';
        const kind = interaction.customId.slice('setup:role:'.length);
        const roleId = interaction.values[0];
        if (roleId === interaction.guildId) {
          await interaction.followUp({ content: t.everyoneRoleInvalid, flags: MessageFlags.Ephemeral });
          return;
        }
        db.setModerationRole(interaction.guildId, kind, roleId ?? null);
      } else {
        group = interaction.customId.slice('setup:events:'.length);
        db.setEvents(interaction.guildId, group, interaction.values);
      }
      await interaction.editReply(await panel(interaction.guild, group));
    });
  }

  return { handle, sync, serialize };
}

module.exports = { createSetup, supported, permissionList };
