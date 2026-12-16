import bcrypt from 'bcrypt';
import crypto from 'crypto';

const SALT_ROUNDS = 10;
const DEFAULT_RANDOM_PASSWORD_LENGTH = 16;
const PASSWORD_CHARACTER_GROUPS = ['ABCDEFGHJKLMNPQRSTUVWXYZ', 'abcdefghijkmnopqrstuvwxyz', '23456789', '!@#$%^&*_-+='];

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, SALT_ROUNDS);
}

export async function comparePassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function generateRandomPassword(length: number = DEFAULT_RANDOM_PASSWORD_LENGTH): string {
  if (!Number.isInteger(length) || length < PASSWORD_CHARACTER_GROUPS.length) {
    throw new Error(`Password length must be an integer of at least ${PASSWORD_CHARACTER_GROUPS.length}`);
  }

  const allCharacters = PASSWORD_CHARACTER_GROUPS.join('');
  const characters = PASSWORD_CHARACTER_GROUPS.map((group) => group[crypto.randomInt(group.length)]);

  while (characters.length < length) {
    characters.push(allCharacters[crypto.randomInt(allCharacters.length)]);
  }

  for (let index = characters.length - 1; index > 0; index -= 1) {
    const swapIndex = crypto.randomInt(index + 1);
    [characters[index], characters[swapIndex]] = [characters[swapIndex], characters[index]];
  }

  return characters.join('');
}
