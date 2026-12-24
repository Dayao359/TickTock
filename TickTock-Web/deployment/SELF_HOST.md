# 自部署 TickTock

以下命令在 `TickTock-Web` 执行。需要支持 Linux 容器和 `--wait` 的 Docker Compose v2，建议 2.39 或更新版本。首次构建需要拉取基础镜像和 npm、Prisma 依赖。主机无需安装 Node 或 MySQL。

## 首次启动

1. 在新的项目目录使用 [compose.yaml](../compose.yaml)。默认只监听本机 `127.0.0.1:8080`。如需修改端口、首管邮箱等，可先复制 [.env.example](../.env.example) 为 `.env`。部署多套实例时，每套指定不同的 `COMPOSE_PROJECT_NAME` 和端口，升级时保留原项目名。
2. 执行一条命令启动。首次构建可能较慢。

   ```sh
   docker compose up -d --build --wait --wait-timeout 240
   ```

3. 在可信的本机终端读取初始密码。避免录屏或复制到日志。默认邮箱为 `admin@example.invalid`。

   ```sh
   docker compose run --rm --no-deps setup cat /run/bootstrap/password
   ```

4. 登录 [管理后台](http://localhost:8080/console/)，进入「系统配置 → 管理员账号管理 → 修改我的管理员密码」。保存并用新密码重新登录。确认成功后删除卷中的旧初始密码文件。

   ```sh
   docker compose run --rm --no-deps setup rm /run/bootstrap/password
   ```

5. 同一邮箱和新密码可登录 [个人工作区](http://localhost:8080/)，首次登录会建立关联的个人档案。使用自己的 HTTPS 域名后也可从 App 登录并同步。无 SMTP 时，首管仍可使用个人工作区。本地离线模式无需账号。为其他用户启用自助注册、找回密码或邮件提醒时，在 `.env` 中设置 SMTP 后重新启动。

## 配置、生效和检查

- `keys` 一次性生成相互独立的 MySQL root 密码、数据库用户密码和 JWT 签名密钥。生成器使用系统随机数和排他写入，复启复用原值，遇到损坏的文件会报错。数据库、两份数据库密码、签名密钥和初始管理员密码分别使用命名卷。仅 `db` 运行时挂载 root 密码，`app` 不挂载 root 或首管密码。限制主机 Docker 管理权限。
- `db` 使用 MySQL 8.4，未映射主机端口。只有应用账号可以连通目标库时才进入 `setup`。它按顺序执行 [Prisma 迁移](../backend/prisma/migrations/) 和[管理员引导](self-host/create-admin.mjs)。已有任意管理员（含禁用账号）时跳过创建，修改 `FIRST_ADMIN_EMAIL` 无法重置密码、提权或覆盖用户。引导拒绝占用已有个人用户的邮箱。
- `app` 提供 Web、后台、API 和 Socket.IO。默认使用同源路径。访问 [存活检查](http://localhost:8080/api/v1/health) 可检查 HTTP 服务，[就绪检查](http://localhost:8080/api/v1/ready) 会查询数据库中的应用表，失败时返回 503。查看 `docker compose ps -a` 和 `docker compose logs --tail=80 keys db setup app`，正常情况下 `keys`、`setup` 退出码为 0，`db`、`app` 为 healthy。对外分享日志前先脱敏。
- 远程访问请在宿主机配置 HTTPS 反向代理，转发到 `http://127.0.0.1:8080`，支持 `/socket.io/` 升级，备份接口 `/api/v1/local-sync/backup` 允许 129 MB 和至少 155 秒读超时。将 `CORS_ORIGINS` 设置为实际来源，如 `https://tasks.example.com`，多个值以逗号分隔，包含非默认端口，不带路径和尾斜杠。每套部署使用独立主机名，同一主机的多个端口共享浏览器 Cookie。生产 Cookie 使用 Secure 属性，切勿直接公开明文 HTTP 或 MySQL。首次本机访问请使用 localhost。
- 如需展示源码入口，可将 `VITE_SOURCE_URL` 设为该版本对应源码的公开 HTTPS 链接并重新构建。检查用户端和后台的源码入口。构建参数会进入浏览器，不得放入凭据。保留 [许可全文](../../LICENSE) 和[第三方声明](../../THIRD_PARTY_NOTICES.md)。

## 复启、备份、升级

1. 日常停机执行 `docker compose stop`，恢复执行 `docker compose up -d --wait --wait-timeout 240`。重建时保持相同 Compose 项目名。不要使用 `down -v` 或删除命名卷。若怀疑卷缺失，请先核实项目名和备份，避免误用新建的空库。
2. 升级前备份 MySQL，另行加密保管部署配置、各密钥和旧版源码或镜像。以下为 POSIX shell 示例，设置 `BACKUP_DIR` 为源码树外、权限受限的现有备份目录。Windows 请使用可保持字节流的 shell。备份包含账号、会话和图片，勿提交到 Git。仅存在于设备上的离线档案需从该设备另行导出。

   ```sh
   set -eu
   umask 077
   backup="${BACKUP_DIR:?Set BACKUP_DIR}/ticktock-$(date +%Y%m%d-%H%M%S).sql"
   docker compose exec -T db sh -ec 'MYSQL_PWD="$(cat /run/mysql-user/password)" mysqldump -uticktock --single-transaction --no-tablespaces --hex-blob --set-gtid-purged=OFF --skip-add-drop-table ticktock' > "$backup"
   test -s "$backup"
   ```

3. 用下方独立项目演练恢复。升级期间暂停写入，执行 `docker compose stop app`，切换到已检查迁移 SQL 的新版本，保留原配置和项目名，再执行首次启动命令。确认就绪、登录、历史任务和导出正常。Prisma 记录已执行的迁移，不会重复跑首次建表。升级到包含 `20261215020000_widen_titles` 的版本时，三张表的标题字段会扩至 200 字符，已有内容不会被截短。升级到 1.1.1 时，Prisma 会执行 `20261222000000_annual_and_scheduling`，在任务表中新增完成时间与重复规则字段，在倒计时表中新增年度规则。旧任务沿用原有日期，普通倒计时保持不变。大表请预留 DDL 时间。MySQL 部分 DDL 无法事务回滚，若迁移失败，保留失败现场与日志，先在副本恢复旧版，勿强行重置或标记成功。

## 在独立空库恢复

只在受控环境操作。使用备份对应的源码版本、未用过的项目名和端口。示例在子 shell 内运行，`backup` 指向刚才的 SQL 文件。先只启动数据库，导入成功后才启动应用。使用备份里已有的管理员密码，项目生成的新 JWT 密钥会让原有访问令牌失效。演练期间关闭对外邮件等集成。

```sh
(
  set -eu
  export COMPOSE_PROJECT_NAME="ticktock-restore-$(date +%Y%m%d%H%M%S)"
  export TICKTOCK_PORT=18080 CORS_ORIGINS=http://localhost:18080
  export SMTP_HOST='' SMTP_USER='' SMTP_PASS='' SMTP_FROM=''
  docker compose up -d --wait --wait-timeout 240 db
  docker compose exec -T db sh -ec 'MYSQL_PWD="$(cat /run/mysql-user/password)" mysql -uticktock ticktock' < "$backup"
  docker compose up -d --build --wait --wait-timeout 240
  docker compose ps -a
)
```

使用独立浏览器配置文件检查恢复环境。确认关键表行数、历史任务、图片和导出，验证后再决定是否切换流量。保留源实例和备份直到验收结束。

## 原有外接方式

[单容器示例](docker/docker-compose.yml) 仍使用外部 MySQL、`nginx_net` 和 [HTTPS 反向代理示例](nginx/external.conf)。按 [backend.env.example](env/backend.env.example) 填写 `deployment/env/.env.backend`，设置独立数据库用户、至少 64 字符随机 JWT 密钥和实际来源。不要同时启用指向同一数据库的两种初始化方式。

1. 外接空库先执行 `docker compose -f deployment/docker/docker-compose.yml build` 和以下引导命令。将 `FIRST_PASSWORD_PATH` 设为源码树外已有的受限密码文件的绝对路径，内容为随机单行口令，至少 16 个字符、最多 72 个 UTF-8 字节。按需替换示例邮箱。通过只读挂载传入，不要在命令行写明文密码。

   ```sh
   docker compose -f deployment/docker/docker-compose.yml run --rm --no-deps ticktock node node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.prisma
   docker compose -f deployment/docker/docker-compose.yml run --rm --no-deps \
     -e FIRST_ADMIN_EMAIL=admin@example.invalid -e FIRST_ADMIN_PASSWORD_FILE=/run/first-password \
     -v "${FIRST_PASSWORD_PATH:?Set FIRST_PASSWORD_PATH}:/run/first-password:ro" \
     ticktock node self-host/create-admin.mjs
   sh deployment/scripts/deploy.sh
   ```

2. 已有数据且尚未引入 Prisma Migrate 的旧库需要先建立基线。备份并恢复到测试副本，逐项核对 `20261215000000_initial/migration.sql` 中的表、索引和约束。缺失时请先评审并应用必要的历史增量 SQL，避免重复执行。**只在副本确认与基线一致后**，用上面的迁移命令将 `migrate deploy` 换为 `migrate resolve --applied 20261215000000_initial` 一次，再执行 `migrate deploy` 应用后续增量。已纳入 Migrate 的库直接执行 `migrate deploy`。禁止在有数据的库运行开发 seed、`migrate reset` 或强制推送 schema。
3. 直接用 Node 运行时，配置 `backend/.env`，先执行 `npm ci`、`npm run prisma:generate`、`npm run prisma:deploy`。仅首次引导时提供 `FIRST_ADMIN_EMAIL`、`FIRST_ADMIN_PASSWORD_FILE` 并执行 `npm run admin:init`。如已配置统一登录，登录需遵循 [Keycloak 配置](keycloak/README.md)，本地密码登录会被禁用。

## 部署回归

`npm run test:self-host` 仅检查脚本。完整冒烟测试只在全新临时 Docker 项目内执行，它会创建测试分组、重建容器并重新验证前后台登录与分组持久化。请勿复用正式部署的卷和项目名。

```sh
export COMPOSE_PROJECT_NAME=ticktock-smoke
docker compose config -q
docker compose up -d --build --wait --wait-timeout 240
node deployment/self-host/smoke.mjs
```
