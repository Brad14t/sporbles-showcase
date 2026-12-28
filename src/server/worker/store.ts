// RoomStore over a Durable Object's SQLite storage (phase-4-online §2.4, §7.4): one table, `kv(key, value)`, values
// are JSON text. `transaction` is `transactionSync`, so the pure core's all-or-nothing writes are real.
// The one alarm: setAlarm is async in the DO API and not allowed inside a transaction, so the store only remembers
// the wanted time; the DO class applies it after the handler returns (`takeAlarm`).
import type { RoomStore } from '../room/deps';

export interface DoStorage {
  sql: { exec(query: string, ...bindings: unknown[]): { toArray(): Record<string, unknown>[] } };
  transactionSync<T>(fn: () => T): T;
}

export interface SqliteStore extends RoomStore {
  /** The alarm change made since the last call: undefined = none, null = clear, number = set. */
  takeAlarm(): number | null | undefined;
}

export function sqliteStore(storage: DoStorage): SqliteStore {
  storage.sql.exec('CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  let alarm: number | null | undefined;
  return {
    get<T>(key: string): T | null {
      const rows = storage.sql.exec('SELECT value FROM kv WHERE key = ?', key).toArray();
      return rows.length === 0 ? null : (JSON.parse(rows[0]!.value as string) as T);
    },
    put(key, value) {
      storage.sql.exec('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
    },
    delete(key) {
      storage.sql.exec('DELETE FROM kv WHERE key = ?', key);
    },
    list(prefix) {
      // A range, not LIKE: prefixes hold `#` and `:` and never need escaping.
      return storage.sql
        .exec('SELECT key FROM kv WHERE key >= ? AND key < ? ORDER BY key', prefix, prefix + '￿')
        .toArray()
        .map((r) => r.key as string);
    },
    transaction(fn) {
      storage.transactionSync(fn);
    },
    setAlarm(at) {
      alarm = at;
    },
    takeAlarm() {
      const a = alarm;
      alarm = undefined;
      return a;
    },
  };
}
