export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const url = new URL(path);
    if (url.protocol === 'ticktock:' && url.host === 'auth' && url.pathname === '/callback') {
      return '/auth/callback' + url.search;
    }
  } catch { /* Expo Router also supplies app-relative paths. */ }
  return path;
}
