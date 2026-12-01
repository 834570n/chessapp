// In-memory IndexedDB, wiped before every test.
import 'fake-indexeddb/auto';
import { beforeEach } from 'vitest';
import { wipeAll } from '../src/db.js';

beforeEach(async () => { await wipeAll(); });
