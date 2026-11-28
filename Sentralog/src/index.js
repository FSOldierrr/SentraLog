require('dotenv').config({ quiet: true });
const { Client, Events, GatewayIntentBits, Partials, REST, Routes } = require('discord.js');
const { token, clientId, botName } = require('./config');
const { openSettings } = require('./db');
const { en } = require('./i18n');
const { setup: setupCommand } = require('./commands/definitions');
const { createSetup } = require('./commands/setup');
const { interactionHandler } = require('./commands');
const { createLogger } = require('./utils/logger');

const eventGroups = [
  require('./events/messages'), require('./events/members'),
  require('./events/structure'), require('./events/server'),
];

async function main() {
  if (!token || !/^\d{17,20}$/.test(clientId ?? '')) throw new Error(en.env);
  const db = openSettings();
  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildModeration,
      GatewayIntentBits.GuildInvites, GatewayIntentBits.GuildWebhooks, GatewayIntentBits.GuildEmojisAndStickers,
      GatewayIntentBits.AutoModerationExecution,
    ],
    partials: [Partials.Message, Partials.Channel, Partials.GuildMember, Partials.User],
    allowedMentions: { parse: [] },
  });
  const rest = new REST({ version: '10' }).setToken(token);
  const setup = createSetup(db);
  const log = createLogger(db, client);

  function listen(event, handler, once = false) {
    client[once ? 'once' : 'on'](event, async (...args) => {
      try {
        await handler(...args);
      } catch (error) {
        console.error(event, error);
      }
    });
  }

  for (const group of eventGroups) {
    for (const [event, handler] of Object.entries(group(log, client, db))) listen(event, handler);
  }
  listen(Events.Error, error => console.error(error));
  listen(Events.InteractionCreate, interactionHandler(db, setup));
  listen(Events.GuildCreate, setup.sync);
  listen(Events.GuildAvailable, guild => client.isReady() ? setup.sync(guild) : undefined);
  listen(Events.ClientReady, async ready => {
    console.info(botName, en.ready, ready.user.tag);
    await Promise.allSettled(ready.guilds.cache.filter(guild => guild.available).map(async guild => {
      try {
        await setup.sync(guild);
      } catch (error) {
        console.error(guild.id, error);
      }
    }));
  }, true);

  // https://docs.discord.com/developers/interactions/application-commands#bulk-overwrite-global-application-commands
  await rest.put(Routes.applicationCommands(clientId), { body: [setupCommand.toJSON()] });
  await client.login(token);
}

process.on('unhandledRejection', error => console.error(error));
process.on('uncaughtException', error => console.error(error));
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
