const categories = ['message', 'member', 'moderation', 'role', 'channel', 'voice', 'server'];
const requiredPermissions = ['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles', 'ReadMessageHistory', 'ViewAuditLog'];
const dangerousPermissions = ['Administrator', 'ManageGuild', 'ManageRoles', 'ManageChannels', 'ManageWebhooks', 'ManageMessages', 'BanMembers', 'KickMembers', 'ModerateMembers', 'MentionEveryone'];

module.exports = {
  categories,
  requiredPermissions,
  dangerousPermissions,
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  botName: process.env.BOT_NAME?.trim() || 'Log Bot',
  auditDelay: 1000,
  auditWindow: 5000,
  suspicionWindow: 30000,
  cooldown: 60000,
  thresholds: {
    destruction: { critical: 3 },
    enforcement: { critical: 5, high: 3 },
    joins: { critical: 20, high: 10 },
  },
};
