#!/bin/sh
set -eu

db_password=$(cat /run/mysql-user/password)
export DATABASE_URL="mysql://ticktock:${db_password}@db:3306/ticktock"

case "$1" in
  setup)
    node node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma
    exec node self-host/create-admin.mjs --generate
    ;;
  app)
    signing_key=$(cat /run/signing/key)
    export JWT_SECRET="$signing_key"
    exec /usr/bin/supervisord -c /etc/supervisord.conf
    ;;
  *) exit 2 ;;
esac
