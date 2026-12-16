import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import bcrypt from 'bcrypt';
import { createFirstAdmin } from './create-admin.mjs';
import { ensureSecret } from './secrets.mjs';

function fixture(t) {
  const file = join(tmpdir(), 'ticktock-secret-' + randomUUID());
  t.after(() => { if (existsSync(file)) unlinkSync(file); });
  const options = { FIRST_ADMIN_EMAIL: 'first@example.invalid', FIRST_ADMIN_PASSWORD_FILE: file };
  const admins = [];
  const user = { findUnique: async () => null };
  const db = {
    $transaction: async (fn, settings) => {
      assert.equal(settings.isolationLevel, 'Serializable');
      return fn({ admin: { count: () => admins.length, create: ({ data }) => admins.push(data) }, user });
    },
  };
  return { file, options, admins, user, db };
}

test('a generated secret survives restart and malformed files fail closed', (t) => {
  const { file } = fixture(t);
  ensureSecret(file);
  const original = readFileSync(file, 'utf8');
  assert.match(original, /^[a-f0-9]{64}$/);
  ensureSecret(file);
  assert.equal(readFileSync(file, 'utf8'), original);
  unlinkSync(file);
  writeFileSync(file, 'truncated');
  assert.throws(() => ensureSecret(file), /Invalid secret/);
  assert.equal(readFileSync(file, 'utf8'), 'truncated');
});

test('bootstrap creates one active super administrator and preserves a later password change', async (t) => {
  const { file, options, db, admins } = fixture(t);
  assert.equal(await createFirstAdmin(db, options, true), true);
  const [admin] = admins;
  assert.equal(admin.role, 'SUPER');
  assert.equal(admin.status, 'ACTIVE');
  assert.ok(await bcrypt.compare(readFileSync(file, 'utf8'), admin.password));
  admin.password = 'new hash';
  admin.status = 'DISABLED';
  unlinkSync(file);
  assert.equal(await createFirstAdmin(db, { ...options, FIRST_ADMIN_EMAIL: 'another@example.invalid' }, true), false);
  assert.equal(admins.length, 1);
  assert.equal(admin.password, 'new hash');
  assert.equal(admin.status, 'DISABLED');
  assert.equal(existsSync(file), false);
});

test('bootstrap rejects collisions and weak or truncated passwords before writing an account', async (t) => {
  const { file, options, user, db, admins } = fixture(t);
  await assert.rejects(createFirstAdmin(db, {}), /FIRST_ADMIN_EMAIL/);
  for (const password of ['short', '字'.repeat(25), 'a'.repeat(17) + '\nb']) {
    writeFileSync(file, password);
    await assert.rejects(createFirstAdmin(db, options), /single-line/);
  }
  user.findUnique = async () => ({ id: 'existing' });
  await assert.rejects(createFirstAdmin(db, options), /personal account/);
  assert.equal(admins.length, 0);
});
