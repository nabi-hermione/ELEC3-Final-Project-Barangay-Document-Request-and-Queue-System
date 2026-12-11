import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';

export const releaseEvents = new EventEmitter();

// Node callback API: fs.appendFile(path, data, cb)
export function writeReleaseLog(logFile, entry, cb) {
  if (!entry.requestId || !entry.releasedBy || !entry.receiver) {
    return cb(new Error('requestId, releasedBy and receiver are required'));
  }
  const row = {
    id: crypto.randomUUID(),
    at: new Date().toISOString(),
    ...entry,
  };
  fs.appendFile(logFile, JSON.stringify(row) + '\n', (err) => {
    if (err) return cb(err);
    releaseEvents.emit('request:released', row);
    cb(null, row);
  });
}