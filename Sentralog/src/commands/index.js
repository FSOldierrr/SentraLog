const { MessageFlags, ChannelType } = require('discord.js');
const languages = require('../i18n');
const { handleInfo } = require('./info');
const { supported, permissionList } = require('./setup');
const { baseEmbed } = require('../utils/embeds');
const { noMentions } = require('../utils/logger');

async function setLogChannel(interaction, t, db, setup) {
  const reply = content => interaction.reply({ content, flags: MessageFlags.Ephemeral });
  if (!interaction.memberPermissions?.has('Administrator')) return reply(t.adminOnly);
  const option = interaction.options.getChannel(t.options.channel, true);
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  await setup.serialize(interaction.guildId, async () => {
    const settings = db.get(interaction.guildId);
    if (languages[settings?.language] !== t) {
      await interaction.editReply(t.stale);
      return;
    }
    const channel = await interaction.guild.channels.fetch(option.id);
    if (!channel || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
      await interaction.editReply(t.error);
      return;
    }
    const permissions = channel.permissionsFor(interaction.guild.members.me);
    const missing = ['ViewChannel', 'SendMessages', 'EmbedLinks'].filter(name => !permissions?.has(name));
    if (missing.length) {
      await interaction.editReply(t.missing + ' · ' + permissionList(t, missing));
      return;
    }
    await channel.send({ embeds: [baseEmbed(t.test, t).setTimestamp()], allowedMentions: noMentions });
    db.setChannel(interaction.guildId, channel.id);
    await interaction.editReply(t.channelSaved);
  });
}

function interactionHandler(db, setup) {
  return async interaction => {
    if (!interaction.inGuild()) return;
    const isCommand = interaction.isChatInputCommand();
    const isSetup = isCommand
      ? interaction.commandName === languages.en.commandNames.setup
      : (interaction.isButton() || interaction.isStringSelectMenu() || interaction.isRoleSelectMenu())
        && supported(interaction.customId);
    if (!isSetup && !isCommand) return;
    const settings = db.get(interaction.guildId);
    const t = languages[settings?.language ?? (interaction.locale === 'tr' ? 'tr' : 'en')];
    try {
      if (isSetup) return await setup.handle(interaction, t);
      if (!settings) {
        await interaction.reply({ content: t.setupFirst, flags: MessageFlags.Ephemeral });
        return;
      }
      const key = Object.keys(t.commandNames).find(name => t.commandNames[name] === interaction.commandName);
      if (!key) {
        await interaction.reply({ content: t.stale, flags: MessageFlags.Ephemeral });
      } else if (key === 'logChannel') {
        await setLogChannel(interaction, t, db, setup);
      } else {
        await handleInfo(key, interaction, t);
      }
    } catch (error) {
      console.error(interaction.guildId, error);
      if (interaction.deferred && isCommand) await interaction.editReply(t.error);
      else if (interaction.deferred || interaction.replied) {
        await interaction.followUp({ content: t.error, flags: MessageFlags.Ephemeral });
      } else {
        await interaction.reply({ content: t.error, flags: MessageFlags.Ephemeral });
      }
    }
  };
}

module.exports = { interactionHandler };
