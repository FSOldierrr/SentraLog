const { AuditLogEvent: A, Events, PermissionFlagsBits } = require('discord.js');
const { mention, roleMention, timestamp, line } = require('../utils/embeds');
const hour = 3600000;
const day = 24 * hour;
const admin = PermissionFlagsBits.Administrator;
const memberTarget = member => ({ targetId: member.id, target: mention(member.id) });
const audit = (member, actions, match) => ({ targetId: member.id, actions, match });
const changed = (before, after) => t => [
  line(t.before, before ?? t.none), line(t.after, after ?? t.none),
].join('\n');

module.exports = (log, client, db) => ({
  [Events.GuildMemberAdd]: member => {
    const age = Date.now() - member.user.createdTimestamp;
    const join = log(member.guild, {
      ...memberTarget(member), event: 'memberJoin', category: 'member', track: 'joins',
      level: age < day ? 'high' : age < 7 * day ? 'medium' : 'low',
      actorId: member.id,
      description: t => line(t.age, age < day
        ? Math.max(0, Math.floor(age / hour)) + ' ' + t.hours
        : Math.floor(age / day) + ' ' + t.days),
    });
    if (!member.user.bot) return join;
    return Promise.all([join, log(member.guild, {
      ...memberTarget(member), event: 'botAdd', category: 'server',
      level: member.permissions.has(admin) ? 'critical' : 'high',
      audit: audit(member, [A.BotAdd]),
      resolve: entry => {
        const current = member.guild.members.cache.get(member.id);
        return { level: (current ?? member).permissions.has(admin) ? 'critical' : 'high' };
      },
    })]);
  },
  [Events.GuildMemberRemove]: member => log(member.guild, {
    ...memberTarget(member), event: 'memberLeave', category: 'member', level: 'low',
    audit: audit(member, [A.MemberKick, A.MemberBanAdd]),
    resolve: entry => {
      if (entry?.action === A.MemberBanAdd) return false;
      if (entry?.action === A.MemberKick) {
        return { event: 'kick', category: 'moderation', level: 'medium', track: 'enforcement' };
      }
      return {};
    },
  }),
  [Events.GuildBanAdd]: ban => log(ban.guild, {
    ...memberTarget(ban.user), event: 'ban', category: 'moderation', level: 'medium',
    track: 'enforcement', audit: audit(ban.user, [A.MemberBanAdd]),
  }),
  [Events.GuildBanRemove]: ban => log(ban.guild, {
    ...memberTarget(ban.user), event: 'unban', category: 'moderation', level: 'medium',
    audit: audit(ban.user, [A.MemberBanRemove]),
  }),
  [Events.GuildMemberUpdate]: async (before, after) => {
    if (before.partial) return;
    const logs = [];
    const target = memberTarget(after);
    const emit = spec => logs.push(log(after.guild, { ...target, ...spec }));

    const end = after.communicationDisabledUntilTimestamp;
    if (before.communicationDisabledUntilTimestamp !== end && (end || before.communicationDisabledUntilTimestamp > Date.now())) {
      emit({
        category: 'moderation', event: end && end > Date.now() ? 'timeout' : 'timeoutEnd', level: 'medium',
        audit: audit(after, [A.MemberUpdate], entry => entry.changes?.some(change => change.key === 'communication_disabled_until')),
        description: t => line(t.until, timestamp(end) ?? t.none),
      });
    }
    if (before.nickname !== after.nickname) {
      emit({
        category: 'member', event: 'nickname', level: 'low',
        audit: audit(after, [A.MemberUpdate], entry => entry.changes?.some(change => change.key === 'nick')),
        description: changed(before.nickname, after.nickname),
      });
    }
    if (before.avatar !== after.avatar) {
      emit({
        category: 'member', event: 'avatar', level: 'low', actorId: after.id,
        description: changed(before.displayAvatarURL(), after.displayAvatarURL()),
      });
    }

    const added = after.roles.cache.filter(role => !before.roles.cache.has(role.id));
    const removed = before.roles.cache.filter(role => !after.roles.cache.has(role.id) && after.guild.roles.cache.has(role.id));
    const tracked = db.get(after.guild.id)?.log_options.roles;
    for (const [roles, key, event] of [[added, '$add', 'roleAdd'], [removed, '$remove', 'roleRemove']]) {
      if (!roles.size) continue;
      const roleAudit = ids => audit(after, [A.MemberRoleUpdate], entry => entry.changes?.some(change =>
        change.key === key && Array.isArray(change.new) && change.new.some(role => ids.has(role.id))));
      emit({
        category: 'role', event,
        level: key === '$add' && roles.some(role => role.permissions.has(admin)) ? 'critical' : 'medium',
        audit: roleAudit(roles),
        description: () => [...roles.keys()].map(roleMention).join(' '),
      });
      const jailEvent = key === '$add' ? 'jail' : 'unjail';
      for (const [moderationEvent, roleId] of [[jailEvent, tracked?.jail], ['warn', key === '$add' ? tracked?.warn : null]]) {
        if (!roleId || !roles.has(roleId)) continue;
        emit({
          category: 'moderation', event: moderationEvent, level: 'medium',
          audit: roleAudit(new Set([roleId])), description: t => line(t.roles, roleMention(roleId)),
        });
      }
    }
    await Promise.all(logs);
  },
  [Events.UserUpdate]: async (before, after) => {
    if (before.partial) return;
    const changes = [];
    if (before.username !== after.username) changes.push(['username', before.username, after.username]);
    if (before.avatar !== after.avatar) changes.push(['avatar', before.displayAvatarURL(), after.displayAvatarURL()]);
    await Promise.all(clientGuilds(after).flatMap(guild => changes.map(([event, oldValue, newValue]) => log(guild, {
      ...memberTarget(after), category: 'member', event, level: 'low', actorId: after.id,
      description: changed(oldValue, newValue),
    }))));
  },
  [Events.AutoModerationActionExecution]: execution => log(execution.guild, {
    event: 'autoMod', category: 'moderation', level: 'medium',
    target: mention(execution.userId), targetId: execution.userId, channelId: execution.channelId,
    description: t => [
      line(t.moderationRule, execution.autoModerationRule?.name ?? execution.ruleId),
      line(t.moderationAction, t.autoModActions[execution.action.type] ?? t.unknown),
    ].join('\n'),
  }),
});

function clientGuilds(user) {
  return [...user.client.guilds.cache.values()].filter(guild => guild.members.cache.has(user.id));
}
