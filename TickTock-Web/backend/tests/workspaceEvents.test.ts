import { mutationScope } from '../src/realtime/workspace';

describe('workspace change notifications', () => {
  it('routes workspace writes to the affected scope only', () => {
    for (const scope of ['tasks','groups','focus-sessions','notifications','habits','countdown-events']) {
      expect(mutationScope('POST', '/' + scope)).toBe(scope);
      expect(mutationScope('DELETE', '/' + scope + '/id')).toBe(scope);
      expect(mutationScope('PUT', '/' + scope + '/id/')).toBe(scope);
    }
    expect(mutationScope('PUT', '/auth/profile')).toBe('profile');
    expect(mutationScope('POST', '/local-sync/backup')).toBe('all');
  });

  it('skips reads, session operations, uncommitted image uploads and admin writes', () => {
    expect(mutationScope('GET', '/tasks')).toBeUndefined();
    for (const path of ['/admin/tasks','/local-sync/record','/local-sync/images/id','/tasks-other','/auth/login','/auth/refresh']) {
      expect(mutationScope('POST', path)).toBeUndefined();
    }
  });
});
