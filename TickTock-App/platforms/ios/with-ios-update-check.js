const { withExpoPlist } = require('expo/config-plugins');

module.exports = function withIosUpdateCheck(config) {
  return withExpoPlist(config, (config) => {
    config.modResults.EXUpdatesCheckOnLaunch = 'NEVER';
    return config;
  });
};
