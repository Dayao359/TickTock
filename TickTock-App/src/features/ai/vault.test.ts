import { clearLocalAi, readSaved, writeSaved } from './vault';
import { AiError } from './sandbox';

const mockVault = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  setItemAsync: async (id: string, value: string) => { mockVault.set(id, value); },
  getItemAsync: async (id: string) => mockVault.get(id),
  deleteItemAsync: async (id: string) => { mockVault.delete(id); },
}));

const empty = { enabled: false, disabled: {} };
const saved = { provider: { base: 'https://ai.example.org/v1', key: 'mock-only-token', model: 'test' },
  disabled: { task: true }, enabled: true };
beforeEach(() => mockVault.clear());

it('isolates accounts and local profiles with identical IDs and removes only the selected local profile', async () => {
  await writeSaved('local.123', saved);
  expect(await readSaved('account.123')).toEqual(empty);
  expect(await readSaved('local.12')).toEqual(empty);
  await writeSaved('account.123', saved);
  await clearLocalAi('123');
  expect(await readSaved('local.123')).toEqual(empty);
  expect(await readSaved('account.123')).toEqual(saved);
});

it('retains restrictions after removing service credentials', async () => {
  await writeSaved('local.123', saved);
  await writeSaved('local.123', { ...empty, disabled: saved.disabled });
  expect(await readSaved('local.123')).toEqual({ ...empty, disabled: saved.disabled });
  expect([...mockVault.values()].join('')).not.toContain(saved.provider.key);
});

it('fails closed on corrupt data and empty workspace IDs', async () => {
  await writeSaved('local.abc', saved);
  mockVault.forEach((_, id) => mockVault.set(id, 'invalid json'));
  await expect(readSaved('local.abc')).rejects.toThrow(AiError);
  await expect(readSaved('')).rejects.toThrow(AiError);
  await expect(writeSaved('', saved)).rejects.toThrow(AiError);
});
