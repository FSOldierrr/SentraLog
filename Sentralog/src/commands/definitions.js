const { SlashCommandBuilder, PermissionFlagsBits, ChannelType, InteractionContextType } = require('discord.js');
const languages = require('../i18n');

const keys = ['logChannel', 'server', 'role', 'ping', 'user', 'help'];
const slash = (t, key) => new SlashCommandBuilder()
  .setName(t.commandNames[key]).setDescription(t.commandDescriptions[key]);
const option = (builder, t, key) => builder.setName(t.options[key]).setDescription(t.options[key + 'Description']);

const setup = slash(languages.en, 'setup')
  .setDescriptionLocalizations({ tr: languages.tr.commandDescriptions.setup })
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .setContexts(InteractionContextType.Guild);

function guildCommands(language) {
  const t = languages[language];
  return keys.map(key => {
    const command = slash(t, key);
    if (key === 'logChannel') {
      command.setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .addChannelOption(input => option(input, t, 'channel').setRequired(true)
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement));
    }
    if (key === 'role') command.addRoleOption(input => option(input, t, 'role').setRequired(true));
    if (key === 'user') command.addUserOption(input => option(input, t, 'user'));
    return command.toJSON();
  });
}

module.exports = { setup, guildCommands, keys };
