process.env.NODE_ENV ||= 'development';
process.chdir(require('node:path').resolve(__dirname, '../..'));
require('@expo/env').load(process.cwd());
process.argv.splice(2, 0, 'start', '--dev-client', '--lan');
require('expo/bin/cli');
