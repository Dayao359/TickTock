<p align="center">
  <a href="https://ticktock.ucuuoyz.com/"><img src="TickTock-Web/frontend/customer/public/ticktock-192.png" width="76" height="76" alt="TickTock"></a>
</p>

<h1 align="center">TickTock · 可自部署的个人任务管理工具</h1>

<p align="center"><strong>简体中文</strong> · <a href="README.en.md">English</a></p>

<p align="center">
  <strong>好好过完今天。</strong><br>
  用任务清单和日历安排一天，选一项待办开启番茄钟，用习惯打卡记录进度。<br>
  免登录体验时，数据只保存在当前浏览器。要在 Web 和 Android 之间同步，可使用免费官方云，或用 Docker Compose 自部署。
</p>

<p align="center">
  <a href="https://github.com/Dayao359/TickTock/actions/workflows/checks.yml"><img src="https://github.com/Dayao359/TickTock/actions/workflows/checks.yml/badge.svg?branch=main" alt="源码与构建检查"></a>
  <a href="TickTock-Web/"><img src="https://img.shields.io/github/languages/top/Dayao359/TickTock?logo=typescript&amp;logoColor=white" alt="主要开发语言 TypeScript"></a>
  <a href="TickTock-App/README.md"><img src="https://img.shields.io/badge/React_Native-202938?logo=react&amp;logoColor=61DAFB" alt="React Native"></a>
  <a href="TickTock-Web/deployment/SELF_HOST.md"><img src="https://img.shields.io/badge/Docker_Compose-086DD7?logo=docker&amp;logoColor=white" alt="Docker Compose"></a>
</p>

<p align="center">
  <strong><a href="https://ticktock.ucuuoyz.com/local">免登录体验</a></strong> ·
  <a href="https://ticktock.ucuuoyz.com/app">打开网页版</a> ·
  <a href="https://ticktock.ucuuoyz.com/api/v1/mobile-updates/builds/latest.apk">下载安卓版（APK）</a> ·
  <a href="TickTock-Web/deployment/SELF_HOST.md">自部署指南</a> ·
  <a href="https://ticktock.ucuuoyz.com/">官网</a>
</p>

<p align="center">
  <a href="LICENSE">源码公开（Source Available）</a>，个人自用和组织内部使用免费。
</p>

<p align="center">
  <strong>交流与反馈</strong>　<a href="https://github.com/Dayao359/TickTock/issues/new?template=feature.yml">功能建议</a> ·
  <a href="https://github.com/Dayao359/TickTock/issues/new?template=bug.yml">Bug 反馈</a> ·
  <a href="https://github.com/Dayao359/TickTock/issues">查看已有议题</a> ·
  <a href="SECURITY.md">私下报告漏洞</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/readme/desktop-dark.png">
    <img src=".github/readme/desktop.png" width="100%" alt="桌面网页版显示分类清单、读书会提纲、标签和子任务">
  </picture>
</p>

## 从一条待办到一次专注

在手机上记下「整理读书会提纲」，选好日期和优先级。同步后，就能在网页版的「时光日历」里看到它。准备动笔时，选中这条任务，开始 25 分钟的番茄专注。晚上读完书，再给「睡前阅读」打个卡。

<p align="center">
  <img src=".github/readme/tasks.png" width="31%" alt="今日任务和优先级">
  <img src=".github/readme/focus.png" width="31%" alt="关联读书会任务的专注倒计时">
  <img src=".github/readme/habits.png" width="31%" alt="睡前阅读、每周运动和喝水的打卡进度">
</p>
<p align="center"><sub>手机网页版 · 今日任务 / 专注计时 / 习惯打卡</sub></p>

## 1.2.0 安卓版

- 从任务页打开 AI 助手，一次可输入最多 5 个需求。逐项查看、修改或跳过，确认后才会保存。启用前请在设置中配置自己的 API，提交的指令将发送给所选服务商。
- 专注支持番茄钟、正计时和倒计时。统计按实际专注时长计算，休息不计入。
- 统计页可自选日期范围，在 53 周热力图上查看打卡记录，并分析连续天数、习惯强度、星期分布和月度趋势。

[查看发布说明和下载文件](https://github.com/Dayao359/TickTock/releases/tag/v1.2.0)。自部署用户可按[升级指南](TickTock-Web/deployment/SELF_HOST.md)备份并更新服务端，以统一专注记录和统计规则。

## 选择数据保存方式

| 使用方式 | 数据保存在何处 | 如何开始 |
| --- | --- | --- |
| 官方云同步 | 官方服务器，网页和安卓端登录同一账号即可免费同步 | [打开网页版](https://ticktock.ucuuoyz.com/app) |
| 免登录体验 | 仅保存在当前浏览器，清除站点数据前请先导出 | [进入本地模式](https://ticktock.ucuuoyz.com/local) |
| 自部署 | 自有服务器上的 MySQL 数据库，支持多设备同步和导入导出 | [用 Docker Compose 启动](#一键自部署) |

> 个人和组织可为自用部署和修改 TickTock。销售软件、对外提供托管服务或用本项目发布竞品（即使免费）须另获书面授权。详见[自用与内部使用许可](LICENSE)。

## 一键自部署

安装支持 Linux 容器和 `--wait` 的 Docker Compose v2，在干净的仓库根目录运行。首次启动会下载镜像和依赖，创建 MySQL、应用密钥和首个管理员。服务仅绑定本机。

```sh
cd TickTock-Web
docker compose up -d --build --wait
docker compose run --rm --no-deps setup cat /run/bootstrap/password
```

最后一条命令只在可信的本地终端执行，输出首次口令。使用默认邮箱 `admin@example.invalid` 或自定义的 `FIRST_ADMIN_EMAIL`，打开[管理后台](http://localhost:8080/console/)和[个人工作区](http://localhost:8080/)。首次登录后修改口令。检查[就绪状态](http://localhost:8080/api/v1/ready)。完整的配置、重启、升级、备份恢复及外接 MySQL 说明见[自部署指南](TickTock-Web/deployment/SELF_HOST.md)。

手机端在登录前设置可信服务器，已有账号先退出。真机上的 `localhost` 指向手机自身，连接电脑上的服务请先配置可访问的 HTTPS 域名和反向代理。详见[手机端指南](TickTock-App/README.md)。自托管同步、个人任务、导入导出及本地模式无需外部授权服务。

## 从源码运行 Web 本地模式

准备 Node.js 24 LTS 和 npm 11。从仓库根目录执行以下命令。

```sh
cd TickTock-Web
npm ci
npm run dev:customer
```

1. 打开 [本地工作区](http://localhost:11200/local)。如果端口已被占用，请在终端显示的地址后加 `/local`。
2. 在「添加任务，回车保存」输入一条任务，回车后刷新，确认任务仍在。
3. 从「管理档案」切换用户。不同浏览器、域名和端口各有自己的存储。清除站点数据前请先备份。

这条路径无需账号、数据库或后端。依赖安装需要网络。开发服务器只供本地调试。

## 开发入口

| 要做什么 | 从哪里开始 |
| --- | --- |
| 浏览器端管理清单、任务和计时 | [Web 用户端](TickTock-Web/frontend/customer/)，React 与 Vite |
| 在 Android 或 iOS 上运行 | [手机端开发指南](TickTock-App/README.md)，Expo 和 React Native，需构建原生开发包 |
| 启用账号和同步 | [后端环境模板](TickTock-Web/backend/.env.example)，Express、Prisma 与 MySQL |
| 查看管理后台 | [管理端源码](TickTock-Web/frontend/admin/)，需要已授权的管理员账号 |
| 配置统一登录 | [可选的 Keycloak 扩展](TickTock-Web/deployment/keycloak/README.md) |

Web 和 App 分别使用各自的 `package-lock.json`。所有 Web workspace 的依赖统一在 `TickTock-Web` 安装。

## 可选的本地同步服务

以下步骤适用于新建的开发环境。先准备独立的 MySQL 8 数据库和具有相应权限的开发账号。在 `TickTock-Web` 执行 `npm ci` 后继续。

1. 把 `backend/.env.example` 复制为 `backend/.env`，填写 `DATABASE_URL` 和 `JWT_SECRET`。可以运行 `node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"` 生成本机专用密钥。
2. 核对数据库名称。只在空的开发库运行下面的初始化命令。已有资料的环境请先备份并核对 [数据库结构与升级 SQL](TickTock-Web/backend/prisma/)。
3. 在其他终端分别运行 `npm run dev:customer` 和 `npm run dev:admin`。访问 [健康检查](http://localhost:11100/api/v1/health)、[用户端](http://localhost:11200/) 和 [管理端](http://localhost:11300/console/)。

```sh
npm run prisma:generate
npm run prisma:push
npm run dev:backend
```

- 内置账号注册和找回密码需要配置 SMTP。Redis 和统一登录为可选项。Web 开发版默认请求本机 11100 端口，生产版默认使用同源接口。
- **没有预置管理员口令。** 创建数据表不会生成账号。[开发种子脚本](TickTock-Web/backend/prisma/seed.ts) 会删除已有业务数据，仅供一次性的测试库使用。生产库请勿运行。生产环境请按[独立引导与迁移说明](TickTock-Web/deployment/SELF_HOST.md)创建首个管理员。
- 所有 `VITE_*` 和 `EXPO_PUBLIC_*` 变量会进入客户端。服务端凭据只放在后端环境中。移动更新默认关闭，配置同步地址不会启用更新。
- [部署示例](TickTock-Web/deployment/docker/docker-compose.yml) 只启动应用容器，依赖外部数据库、Docker 网络及 HTTPS 反向代理。请自行配置 [生产环境文件](TickTock-Web/deployment/env/backend.env.example) 并替换示例域名。

## 多设备实时刷新

Web 和手机登录同一服务器的同一账号后，已保存的任务、清单、打卡、倒计时、专注及通知变更会通过 Socket.IO 提醒其他在线设备重新读取数据。反向代理需将 `/socket.io/` 的 WebSocket 升级请求转发到同一个后端。断线重连和回到前台时客户端会补拉。此实现面向单个后端进程，多副本部署需要共享事件通道。请避免同时在不同设备编辑同一字段，提交冲突仍可能以后写入的内容为准。

本地档案保持独立。社区服务保留文件导入导出和自托管同步。客户端只在已登录的服务器提供历史版本接口时显示相应入口，纯本地模式不会请求历史记录。

## 账号权益与扩展

- 远端账号在设置中查看当前方案、有效期和额度。已登录用户用自己的访问令牌请求 `GET /api/v1/entitlements`。个人工作区及离线、导入、导出、自托管同步均不受扩展影响。客户端在离线时跳过查询。
- 社区版始终返回 `community`，基础功能的 `limit` 和 `remaining` 为 `null`。无授权主机、付费配置或私有依赖。环境变量、请求参数和前端开关都无法装载扩展。
- 服务端扩展使用[类型与路由](TickTock-Web/backend/src/entitlements.ts)和[独立入口](TickTock-Web/backend/src/server.ts)。只有编译到入口中的代码能注册动作。身份来自有效用户会话，功能与动作由服务端绑定，执行前必须原子验证有效期和额度。查询结果仅供展示。扩展不得拦截个人数据或备份路由。
- 验证边界可运行 `npm run test:backend`。测试覆盖未登录、伪造用户和方案、拒绝后不执行操作及默认社区行为。

## 贡献与验证

从各自子目录执行。Web 的 UAC 集成测试在构建后运行，使用本机临时身份服务和模拟数据。

| 目录 | 检查命令 |
| --- | --- |
| `TickTock-Web` | `npm run prisma:generate`、`npm run lint`、`npm test`、`npm run build`、`node --test backend/tests/uac-flow.cjs` |
| `TickTock-App` | `npm ci`、`npm run lint`、`npm run typecheck`、`npm test -- --runInBand` |
| Git 仓库根目录 | 暂存改动后执行 `node scripts/check-source.mjs`，核对拟提交文件名与常见凭据格式 |

请参阅[贡献流程](CONTRIBUTING.md)和[发布前检查](RELEASE.md)。提交变更时请附复现步骤和相关测试。避免上传个人档案、备份、抓包、密钥和构建产物。自动检查只能识别部分问题，提交前还请手动审阅差异。安全问题请参阅 [安全说明](SECURITY.md)。

## 许可

Copyright (c) 2026 Dayao359 and TickTock contributors

本项目的原创部分使用 [TickTock 自用与内部使用许可协议 1.0](LICENSE)。这是一份有使用限制的源码许可。

- 个人生活、工作、接单管理和企业内部业务可免费使用。支持自行部署、修改与内部运行。
- 可以查看代码、Fork、提交补丁，按许可无偿分享源码。保留权利声明，标明修改。
- 未经书面许可，不得销售源码、安装包或镜像，不得换皮销售、对外代管账号或托管实例，也不得利用本项目向他人提供竞争性产品或服务。免费竞品也适用。为客户在其控制的独立环境内单纯提供安装维护劳务，见许可第二条。
- 现有个人功能、自部署与当前提供的官方云功能保持免费。后续新增的可选增值功能可单独收费。云服务规则和源码授权分开说明。

如需另行授权，请通过[项目议题](https://github.com/Dayao359/TickTock/issues)请求私下联系，勿公开敏感信息。详见[许可全文](LICENSE)、[贡献约定](CONTRIBUTING.md)和[第三方声明](THIRD_PARTY_NOTICES.md)。独立许可的组件仍遵循原许可。

## GitHub Star 趋势

如果 TickTock 帮你安排好了一天，欢迎在 [GitHub](https://github.com/Dayao359/TickTock) 点个 Star。

<p align="center">
  <a href="https://www.star-history.com/#Dayao359/TickTock&amp;Date">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=Dayao359/TickTock&amp;type=Date&amp;theme=dark">
      <img src="https://api.star-history.com/svg?repos=Dayao359/TickTock&amp;type=Date" width="720" alt="TickTock 在 GitHub 上的累计 Star 数变化">
    </picture>
  </a>
</p>
