import { comparePassword, generateRandomPassword, hashPassword } from '../../src/utils/password';

describe('password utilities', () => {
  it('hashes and verifies a password', async () => {
    const password = generateRandomPassword();
    const hash = await hashPassword(password);

    expect(hash).not.toBe(password);
    await expect(comparePassword(password, hash)).resolves.toBe(true);
    await expect(comparePassword(password + 'x', hash)).resolves.toBe(false);
  });

  it('generates a 16-character password containing every required character group', () => {
    const password = generateRandomPassword();

    expect(password).toHaveLength(16);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toMatch(/[!@#$%^&*_+=-]/);
  });
});
