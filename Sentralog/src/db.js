const Database = require('better-sqlite3');
const { mkdirSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { categories } = require('./config');
const { groups } = require('./log-events');

function openSettings(filename = resolve(__dirname, '../data/sentralog.sqlite')) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS guild_settings (
      guild_id TEXT PRIMARY KEY,
      language TEXT NOT NULL CHECK (language IN ('tr', 'en')),
      log_channel_id TEXT,
      enabled_categories TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  if (!db.pragma('table_info(guild_settings)').some(column => column.name === 'log_options')) {
    db.exec("ALTER TABLE guild_settings ADD COLUMN log_options TEXT NOT NULL DEFAULT '{}'");
  }
  const get = db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?');
  const language = db.prepare(`
    INSERT INTO guild_settings (guild_id, language, enabled_categories) VALUES (?, ?, ?)
    ON CONFLICT (guild_id) DO UPDATE SET language = excluded.language
  `);
  const channel = db.prepare('UPDATE guild_settings SET log_channel_id = ? WHERE guild_id = ?');
  const clear = db.prepare('UPDATE guild_settings SET log_channel_id = NULL WHERE guild_id = ? AND log_channel_id = ?');
  const enabled = db.prepare('UPDATE guild_settings SET enabled_categories = ? WHERE guild_id = ?');
  const options = db.prepare('UPDATE guild_settings SET log_options = ? WHERE guild_id = ?');
  function settings(id) {
    const row = get.get(id);
    return row && {
      ...row,
      enabled_categories: JSON.parse(row.enabled_categories),
      log_options: JSON.parse(row.log_options),
    };
  }
  return {
    get: settings,
    setLanguage: (id, value) => language.run(id, value, JSON.stringify(categories)),
    setChannel: (id, value) => channel.run(value, id),
    clearChannel: (id, previous) => clear.run(id, previous),
    setCategories: (id, values) => enabled.run(JSON.stringify(values), id),
    setEvents(id, group, values) {
      const current = settings(id).log_options;
      const selection = groups[group].filter(event => values.includes(event));
      options.run(JSON.stringify({ ...current, groups: { ...current.groups, [group]: selection } }), id);
    },
    setModerationRole(id, kind, roleId) {
      const current = settings(id).log_options;
      options.run(JSON.stringify({ ...current, roles: { ...current.roles, [kind]: roleId } }), id);
    },
    close: () => db.close(),
  };
}

module.exports = { openSettings };
