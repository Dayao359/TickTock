import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { ensureSecret } from './secrets.mjs';

class SetupError extends Error {}

export function createFirstAdmin(db, { FIRST_ADMIN_EMAIL: email, FIRST_ADMIN_PASSWORD_FILE: file }, generate = false) {
  return db.$transaction(async (tx) => {
    // Even a disabled admin counts. Never take ownership of an existing identity.
    if (await tx.admin.count()) return false;
    if (!z.string().email().max(191).safeParse(email).success || !file) {
      throw new SetupError('Set FIRST_ADMIN_EMAIL and FIRST_ADMIN_PASSWORD_FILE.');
    }
    if (await tx.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new SetupError('Choose an email not already used by a personal account.');
    }
    if (generate) ensureSecret(file);
    const password = readFileSync(file, 'utf8').replace(/\r?\n$/, '');
    if (password.trim().length < 16 || Buffer.byteLength(password) > 72 || /[\r\n\0]/.test(password)) {
      throw new SetupError('Use a single-line password of at least 16 characters and at most 72 UTF-8 bytes.');
    }
    await tx.admin.create({
      data: { email, name: 'Owner', password: await bcrypt.hash(password, 12), role: 'SUPER', status: 'ACTIVE' },
    });
    return true;
  }, { isolationLevel: 'Serializable', timeout: 30_000 });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = new PrismaClient();
  try {
    const created = await createFirstAdmin(db, process.env, process.argv[2] === '--generate');
    console.log(created ? 'First administrator created.' : 'Existing administrators preserved.');
  } catch (err) {
    // Never print database URLs, bind variables, passwords or password hashes.
    console.error(err instanceof SetupError ? err.message : 'First administrator setup failed. Check database and password file.', err.code ?? '');
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
