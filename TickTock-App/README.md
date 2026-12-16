# TickTock 手机端

Android 和 iOS 支持离线管理任务、记录习惯、使用专注计时器和导出备份。初次体验可直接创建本地用户，无需部署服务器、注册账号或关联 EAS 项目。

## 从源码启动

在 `TickTock-App` 目录执行以下操作。建议使用 Node.js 24 LTS 和 npm 11。

1. 执行 `npm ci --include=dev`。请保留安装脚本，它会应用 [依赖补丁](patches/)、[四处 JS 导入适配](scripts/patch-js-compat.mjs)和 Android 构建修复。升级锁定版本时，若版本或导入行不匹配，先复核适配再运行测试。
2. 选择下表中的平台，启动模拟器或连接测试设备，再运行对应命令。应用包含自定义原生模块，首次需构建开发包。仅启动 Metro 无法安装这些模块。
3. 在登录页阅读并勾选隐私政策，点 **进入本地模式**，选择现有用户或点 **添加用户**。可勾选 **启动时默认进入本地模式**。
4. 创建一个任务，退出后重新打开同一本地用户，确认任务仍在。进入 **设置 → 数据模式与备份 → 导出本地备份** 可保存一份 JSON 文件。备份包含业务记录和图片，请妥善保管。

| 平台 | 环境 | 首次构建并运行 | 后续开发 |
| --- | --- | --- | --- |
| Android | JDK 17、Android Studio 和 Android SDK | `npm run android` | `npm start`，在开发包中连接 Metro |
| iOS | 安装 Xcode 和 CocoaPods 的 Mac | `npm run ios` | `npm run start:iphone`，让设备与电脑处于同一局域网 |

仅验证 JS 时可设 `SKIP_SKIA_DOWNLOAD=1`。原生构建请取消该变量，按本机 npm 提示审查 `@shopify/react-native-skia` 安装脚本并确认已取得目标平台库。

本地模式入口仅适用于原生应用。浏览器端请参阅 [仓库首页](../README.md) 中的 Web 说明。

## 接入自己的同步服务

1. 按[仓库首页](../README.md)部署同版本服务，确认手机能用 HTTPS 直接访问 `https://你的域名/api/v1/health`。API 不应跳转到其他地址。
2. 回到登录页。已登录的同步账号请先退出。本地用户进入 **设置 → 数据模式与备份 → 切换到同步模式** 即可返回登录页。
3. 阅读并勾选隐私政策，点 **同步服务器**，填写可信站点的根地址，如 `https://ticktock.example.com`，也可带端口和 `/api/v1`。点 **验证并切换**。服务需在 8 秒内响应健康检查。检查不带 Cookie 和访问令牌，只验证可达性和响应格式，无法确认运营者可信。
4. 在登录页确认当前地址，再输入该站点的账号和密码。重启后会沿用所选地址。点 **恢复安装包默认地址** 可离线重置，无需重新构建。单独进入本地模式不依赖网络。

自定义地址支持 HTTPS，HTTP 仅允许 `localhost`、`127.0.0.1`、`[::1]` 和 Android 模拟器的 `10.0.2.2`，还需系统允许明文调试。真机的 `localhost` 指手机自身，不可用于访问电脑。请给局域网服务配置设备信任的证书。

### 多设备刷新和备份

同账号设备在线时，保存变更会触发其他设备刷新。回到前台或重新连接后会补拉数据。已有编辑草稿会保留，提交前请核对其他设备上的修改。纯本地数据仍需按原流程上传或导出。若所连接的服务器支持历史版本，可在 **设置 → 数据模式与备份 → 备份历史** 查看服务器保存的版本。恢复会替换该账号已同步的工作区，先保存其他设备上未提交的编辑。

### 切换与升级

- 切换会清除本机登录会话、记住的账号密码、自动登录、待完成的登录回调和界面缓存。离线档案与备份保留在设备上，切换不会自动上传。专注记录待上传队列、同步回执、提醒和桌面组件按服务器与用户隔离。导入前请再次核对目标站点和账号。
- 新版原生客户端与同版本服务通过 `X-TickTock-Session: native` 协商无 Cookie 登录和令牌轮换，令牌对绑定服务配置并存入系统安全存储。旧版服务只返回访问令牌时，令牌到期后需重新登录。旧版未标记服务器的凭据不会被复用，未绑定站点的旧专注队列与同步回执也不会自动复用。升级前请在原版本完成待同步记录并导出备份。
- 自定义服务器的 API 和 Socket.IO 使用同一站点，支持内置账号。统一登录仅使用安装包预先配置的默认服务和固定发行者。自定义站点无法指定账号中心或更新源。地址保存异常时可重新选择，或先使用本地模式。

### 查看账号权益

登录后进入 **设置 → 账号权益**，核对当前服务、套餐状态和有效期。如服务器提供扩展，可在此查看用量并点 **刷新** 更新。此处只显示服务器返回的信息。社区版的个人功能、同步和导入导出不依赖商业授权。本地档案不会查询权益，设备断网或服务器不支持该接口时仍可使用设置中的其他功能。

### 可选的安装包默认值

将 [.env.example](.env.example) 复制为 `.env`，填写默认值并重启 Metro。正式包在构建环境配置相同参数。所有 `EXPO_PUBLIC_*` 值都可从客户端读取，请勿写入密钥。

| 配置项 | 未配置时的行为 |
| --- | --- |
| `EXPO_PUBLIC_API_BASE_URL` | Android 使用 `http://10.0.2.2:11100/api/v1`，适用于 Android Studio 模拟器。iOS 和 Web 使用 `http://localhost:11100/api/v1` |
| `EXPO_PUBLIC_SOCKET_URL` | 使用 API 地址去掉末尾 `/api/v1` 的结果 |
| `EXPO_PUBLIC_UAC_ISSUER` | 不向账号中心提交原生登录信息。接入 [Keycloak](../TickTock-Web/deployment/keycloak/README.md) 时，需填写与后端一致的 Realm 发行者地址 |
| `EXPO_PUBLIC_SUPPORT_EMAIL` 和 `EXPO_PUBLIC_SHARE_URL` | 隐藏反馈邮件入口，分享只包含文字 |
| `EXPO_PUBLIC_MOBILE_UPDATES_URL` | 禁用应用内安装包更新和热更新。配置同步 API 不会启用更新 |

## 构建与分发

所有命令都从 `TickTock-App` 执行。Expo 生成的原生工程位于 `android/` 和 `ios/`。平台功能及构建入口在 [platforms/android](platforms/android/) 和 [platforms/ios](platforms/ios/)。

- **Android** 执行 `npm --prefix platforms/android run build`，arm64 APK 输出到 `android/app/build/outputs/apk/release/`。发布前使用自己的签名并核对证书。不要提交密钥库或签名口令。
- **iOS** 在 Mac 执行 `npm --prefix platforms/ios run build`，输出未签名的 `build-artifacts/iphone/Release/TickTock.ipa`。真机安装前需完成签名。
- **应用标识** 示例包名为 `org.ticktock.app`。分发前请在各自平台的 `app.config.json` 中设置自己的 Android 包名和 iOS Bundle ID。若更改 `ticktock` URL scheme，同步更改认证服务的回调地址。使用 EAS 时请关联自己的项目并在对应环境配置地址。
- **运行时版本** Android 使用 [平台配置](platforms/android/app.config.json) 的 `version` 和 `versionCode`，并在 [release.json](platforms/android/release.json) 中记录对应发布版本。iOS 使用 [app.json](app.json) 的 `version` 和 [平台配置](platforms/ios/app.config.json) 的 `buildNumber`。修改原生模块后请提升构建号并重新构建。

### 可选的应用更新

1. 在后端配置自己的 Gitea Release 仓库和 [更新服务](../TickTock-Web/backend/src/routes/mobileUpdates.ts)。仓库凭据只保存在后端。
2. 将 `EXPO_PUBLIC_MOBILE_UPDATES_URL` 设为自己的 HTTPS 更新服务根地址，例如 `https://ticktock.example.com/api/v1/mobile-updates`。请勿附加 `/manifest`。重新构建并安装原生包后才会生效。包名以 `.preview` 结尾的 Android 构建默认不安装稳定版 APK，仅在更新源提供匹配的预览包时设置 `EXPO_PUBLIC_PREVIEW_APKS=true`。
3. 在相同配置下执行 `npm run release:android:update` 或 `npm run release:ios:update`。需要 Python 3。将 `build-artifacts/` 下对应的 `ticktock-android-ota.zip` 或 `ticktock-ios-ota.zip` 作为稳定 Release 附件。若同时发布 Android 安装包，先执行 `python scripts/pack-android-update.py build-artifacts/android-export --paired-apk <已签名APK路径>` 重新生成与 APK 匹配的 ZIP，再一同上传，APK 命名为 `ticktock-android-<versionCode>.apk`。
4. 使用正式构建在设置中检查更新。启用更新的 iOS 正式包在已登录同步账号时还会检查并下载兼容版本，下一次冷启动时应用。

## 代码检查

```sh
npm run lint
npm run typecheck
npm test -- --runInBand
```

这些检查覆盖 JavaScript 和 TypeScript 代码。签名、设备权限、系统提醒、桌面组件及应用内更新需要在目标平台另行验证。

## 许可与源码分发

手机端原创部分采用[自用与内部使用许可](../LICENSE)。内部安装应保留许可及相关声明。面向公众上架、换皮销售或提供竞品须另行核对授权。字体、图标和原生模块见[第三方声明](../THIRD_PARTY_NOTICES.md)。
