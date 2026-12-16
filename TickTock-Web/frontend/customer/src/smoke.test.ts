import { resolveEndpoints } from '../../endpoints';

describe('Web service endpoints', () => {
  const origin = 'https://app.example.org';

  it('keeps production requests and realtime connections on the deployed site', () => {
    expect(resolveEndpoints({ dev: false, origin, apiBase: '', socketUrl: '' }))
      .toEqual({ api: '/api/v1', socket: origin });
  });

  it('uses the local backend during development', () => {
    expect(resolveEndpoints({ dev: true, origin })).toEqual({
      api: 'http://localhost:11100/api/v1',
      socket: 'http://localhost:11100',
    });
  });

  it('uses the configured API origin unless the socket server is set separately', () => {
    const config = { dev: false, origin, apiBase: 'https://api.example.org/api/v1/' };
    expect(resolveEndpoints(config)).toEqual({
      api: 'https://api.example.org/api/v1',
      socket: 'https://api.example.org',
    });
    const socketUrl = 'wss://events.example.org';
    expect(resolveEndpoints({ ...config, socketUrl }).socket).toBe(socketUrl);
  });

  it('rejects credentials, query strings and unsupported protocols', () => {
    const base = { dev: false, origin };
    expect(() => resolveEndpoints({ ...base, apiBase: 'https://user@example.org/api/v1' })).toThrow();
    expect(() => resolveEndpoints({ ...base, apiBase: '/api/v1?tenant=one' })).toThrow();
    expect(() => resolveEndpoints({ ...base, socketUrl: 'file:///tmp' })).toThrow();
  });
});
