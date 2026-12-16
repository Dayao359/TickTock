// Prebuild and update packaging use this file. Configuring sync never opts a build into OTA.
module.exports = ({ config }) => {
  const base = process.env.EXPO_PUBLIC_MOBILE_UPDATES_URL?.trim().replace(/\/+$/, '') || '';
  if (base) {
    const url = new URL(base);
    const loopback = url.protocol === 'http:' && url.hostname === '127.0.0.1';
    if ((!loopback && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) {
      throw new Error('Set EXPO_PUBLIC_MOBILE_UPDATES_URL to an HTTPS base URL without credentials, query or fragment.');
    }
  }

  const android = require('./platforms/android/app.config.json');
  return {
    ...config,
    ios: require('./platforms/ios/app.config.json'),
    android: {
      ...android,
      blockedPermissions: [
        ...android.blockedPermissions,
        ...(base ? [] : ['android.permission.REQUEST_INSTALL_PACKAGES']),
      ],
    },
    runtimeVersion: { policy: 'nativeVersion' },
    updates: {
      enabled: Boolean(base),
      ...(base ? { url: base + '/manifest' } : {}),
      checkAutomatically: 'NEVER',
      fallbackToCacheTimeout: 0,
    },
    extra: { ...config.extra, mobileUpdatesUrl: base, androidRelease: require('./platforms/android/release.json') },
  };
};
