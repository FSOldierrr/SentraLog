const languages = require('../i18n');
const { canAudit, findAudit } = require('./audit');
const { createSuspicion } = require('./suspicion');
const { logEmbed, mention, line } = require('./embeds');
const { isEventEnabled } = require('../log-events');

const noMentions = { parse: [] };

function createLogger(db, client) {
  const record = createSuspicion();
  const summaries = new WeakMap();

  async function send(guild, settings, t, log, previous = null) {
    const id = settings.log_channel_id;
    if (!id) return;
    try {
      const channel = await guild.channels.fetch(id);
      if (!channel?.isSendable()) return;
      const permissions = channel.permissionsFor(guild.members.me);
      if (!permissions?.has(['ViewChannel', 'SendMessages', 'EmbedLinks'])) {
        console.warn(t.access, guild.id, id);
        return;
      }
      let files = log.files;
      if (files?.length && !permissions.has('AttachFiles')) {
        console.warn(t.access, guild.id, id);
        files = undefined;
        log.description += '\n' + t.partialBulk;
      }
      const embed = logEmbed(t, { ...log, guildId: guild.id }, !canAudit(guild));
      if (previous?.channelId === id) {
        return await previous.edit({ embeds: [embed], allowedMentions: noMentions });
      }
      return await channel.send({ embeds: [embed], files, allowedMentions: noMentions });
    } catch (error) {
      if (error.code === 10003) {
        db.clearChannel(guild.id, id);
        console.warn(t.channelGone, guild.id, id);
      } else if ([50001, 50013].includes(error.code)) {
        console.warn(t.access, guild.id, id);
      } else {
        console.error(guild.id, error);
      }
    }
  }

  return async function log(guild, spec) {
    if (!guild || !db.get(guild.id)) return;
    const at = spec.at ?? Date.now();
    const entry = spec.audit ? await findAudit(guild, spec.audit, at) : spec.entry;
    const result = spec.resolve?.(entry);
    if (result === false) return;
    const event = { ...spec, ...result, at };
    const actorId = entry?.executorId ?? event.actorId;
    if (actorId === client.user.id && event.category === 'message') return;
    const alert = event.track ? record(guild.id, event.track, actorId, Date.now(), at) : null;
    const settings = db.get(guild.id);
    if (!settings?.log_channel_id) return;
    const t = languages[settings.language];
    const packets = [];
    if (isEventEnabled(settings, event.event)) {
      packets.push(send(guild, settings, t, {
        ...event, actorId, description: event.description?.(t), files: event.files?.(t),
      }));
    }
    if (alert) {
      const summary = {
        at, actorId: event.track === 'joins' ? undefined : actorId,
        target: event.track === 'joins' ? guild.name : mention(actorId),
        targetId: event.track === 'joins' ? guild.id : actorId,
        level: alert.level, event: 'alert', description: t[event.track] + '\n' + line(t.count, alert.count),
      };
      const previous = summaries.get(alert.incident);
      const delivery = previous
        ? previous.then(message => send(guild, db.get(guild.id), t, summary, message))
        : send(guild, settings, t, summary);
      summaries.set(alert.incident, delivery);
      packets.push(delivery);
    }
    await Promise.all(packets);
  };
}

module.exports = { createLogger, noMentions };
