import { createApp } from './app';
import { config } from './config';
import { openDatabase } from './db';
import { initServerSecret } from './security';

const db = openDatabase();
initServerSecret(db);
const { app, service } = createApp(db);

function purge(): void {
  try {
    const deleted = service.purgeExpiredRounds();
    if (deleted > 0) console.log(`[wichtel] ${deleted} abgelaufene Runde(n) gelöscht.`);
  } catch (err) {
    console.error('[wichtel] Fehler beim Aufräumen:', err);
  }
}
purge();
setInterval(purge, config.cleanupIntervalMs).unref();

const server = app.listen(config.port, config.host, () => {
  console.log(`[wichtel] Backend läuft auf http://${config.host}:${config.port}`);
  console.log(`[wichtel] Datenbank: ${config.dbPath}`);
  console.log(`[wichtel] Statisches Frontend: ${config.staticDir}`);
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 3000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
