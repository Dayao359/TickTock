# TickTock 的 Keycloak 配置

统一登录（UAC）是可选服务。未设置 `UAC_ISSUER` 时，后端使用内置账号系统。浏览器本地档案无需 Keycloak。启用统一登录后，Keycloak 负责注册、密码、找回密码和邮箱验证，TickTock 负责用户状态、管理员授权和业务数据。

本文以 `https://auth.example.com` 表示自己的 Keycloak 服务，以 `https://ticktock.example.com` 表示自己的 TickTock 站点。部署前请将下列文件中的示例域名替换为自己的地址。

- `ticktock-realm.json` 中的回调地址和网页来源
- `themes/ticktock-setup/login/theme.properties` 中的 `ticktockHome`
- `themes/ticktock/login/resources/js/mobile-login.js` 中的 `home`

模板使用自定义用户名校验器。首次导入 Realm 前，按下文“启用中文用户名和 App 内改名”构建并加载校验器。

## 在管理台建立用户库

1. 使用有建域权限的账号打开自己 Keycloak 的 `/admin/`。在左上角 Realm 选择器点击 **Create realm**，在 **Resource file** 上传已替换域名的 `ticktock-realm.json`，确认名称是 `ticktock` 后点击 **Create**。已有同名域时，直接在该域内核对以下配置。
2. 在 **Realm settings → Login** 核对 **User registration、Login with email、Verify email、Forgot password、Remember me**。允许使用用户名或邮箱登录。在 **Realm settings → User profile** 可查看字段权限，模板把姓和名设为管理员可见，注册首屏只填用户名和邮箱。
3. 在 **Realm settings → Email** 填写这个项目的发件地址、SMTP 主机、端口、加密方式和发信凭据。通过 **Test connection** 向自己的管理邮箱试发，再用自己的测试邮箱验证注册流程。此域的发信配置独立于 TickTock 后端和其他 Realm。
4. 将同目录的 `themes/ticktock` 和 `themes/ticktock-setup` 分别挂载到 Keycloak 的同名主题目录。在 **Realm settings → Themes** 把 **Login theme** 设为 **ticktock-setup**、**Email theme** 设为 **ticktock**。登录和注册沿用 TickTock 的表单，激活引导和完成页采用纯文字布局。完成页优先使用 Keycloak 确认过的应用回调，独立邮件流程返回主题属性 `ticktockHome` 指向的 TickTock 首页。

## 核对两个客户端

导入文件会建立以下 OpenID Connect 客户端。两端均使用 **Standard flow**，在客户端高级配置中使用 **PKCE S256**，关闭 **Direct access grants** 和 **Implicit flow**。

| 客户端 | Client authentication | Valid redirect URIs | Web origins |
| --- | --- | --- | --- |
| `ticktock-web` | 开启 | `https://ticktock.example.com/api/v1/auth/uac/callback` | `https://ticktock.example.com` |
| `ticktock-mobile` | 关闭 | `ticktock://auth/callback` | 留空 |

网页客户端的 **Credentials → Client secret** 只交给 TickTock 后端保存。1.0.1 及更早版本的 App 通过系统浏览器完成授权。网页和后台共用服务端回调。Android 的系统浏览器通过专用链接返回 App，由后端完成授权码交换。

在自己的 Keycloak 服务上访问 `/realms/ticktock/.well-known/openid-configuration`。返回的 `issuer` 应与后端配置的 `UAC_ISSUER` 完全相同。

## TickTock 如何识别用户

- 客户端请求 `openid email`。后端校验签名、签发者、对应客户端的受众、有效期及本次授权的 nonce。授权流程校验 state 和 PKCE。要求 `email_verified=true` 后，使用 `issuer + sub` 关联唯一的本地用户。
- 已在 UAC 验证邮箱的普通用户首次进入时自动建立工作区。每次建立业务会话都检查本地用户状态。已有账号单独绑定原用户 ID，保留任务、打卡和管理员权限；禁止仅凭相同邮箱自动授予已有账号或后台权限。
- 管理后台位于 TickTock 站点的 `/console/`。前台、管理台和 App 从同一后端读取登录方式。

## 启用统一登录

后端设置 `UAC_ISSUER=https://auth.example.com/realms/ticktock`、`UAC_WEB_ORIGIN=https://ticktock.example.com` 和 `UAC_WEB_SECRET_FILE`。最后一项是容器内只读挂载的客户端密钥文件。已有工作区通过后端环境变量 `UAC_ACCOUNT_BINDINGS` 配置为一个 JSON 对象，键是对 UTF-8 的 `JSON.stringify([issuer, sub])` 求 SHA-256 的小写十六进制，值为核实的本地用户 ID。管理员的个人工作区 ID 以 `admin:` 开头。

先分发支持 UAC 的客户端，再启用后端配置。通过 `/api/v1/auth/uac/provider` 检查当前模式。启用后，密码、注册和密码恢复由 UAC 处理。工作区启停、审批和管理后台授权继续由 TickTock 处理。回滚时恢复上一版 Compose 配置及镜像。

## 启用中文用户名和 App 内改名

1. 用目标 Keycloak 发行包的 `lib/lib/main/*` 编译 `native-registration/src/main` 中的 `UsernamePolicy.java`，将 class 和 `META-INF/services/org.keycloak.validate.ValidatorFactory` 作为独立 JAR 放入 providers。保留已部署的原生注册和找回密码扩展。
2. 在现有 `ticktock` Realm 打开 **Realm settings → Login**，启用 **Edit username**。在 **Realm settings → User profile → JSON Editor**，将 `username` 的 `validations` 替换为 `ticktock-realm.json` 中的 `ticktock-username-policy`。它检查新建和改名，按 Unicode 字符计数，允许 1–6 个汉字、英文字母、数字和下划线。已有不符合新规则的用户名仍可登录。
3. 在 `ticktock-web` 和 `ticktock-mobile` 各自的专用客户端 Scope 增加 **User Property** mapper。Property 设为 `username`，Token Claim Name 设为 `preferred_username`，类型为 `String`，仅启用 **Add to ID token**。首次建工作区时，TickTock 用已验证 ID token 中的用户名初始化个人资料。
4. 在此 Realm 创建机密 OIDC 客户端 `ticktock-profile-sync`，启用客户端身份验证和 Service accounts，关闭 Standard flow、Direct access grants 和 Implicit flow。为服务账号分配该 Realm 的 `realm-management` 客户端角色 `manage-users`、`query-users`，并在专用 Scope 的角色映射中仅开放这两个角色。保留 `roles` 客户端 Scope，以便令牌携带角色。
5. 在后端配置 `UAC_PROFILE_SECRET_FILE` 指向容器内只读密钥，或在服务端环境设置 `UAC_PROFILE_SECRET`，然后部署后端。用测试账号注册中文名并登录，改名后分别用新用户名和邮箱登录，确认原工作区与任务仍可访问。

在仓库根目录用 JDK 21 构建独立校验器。

```sh
ticktock_keycloak_distribution=/path/to/keycloak-26.7.3
username_source=TickTock-Web/deployment/keycloak/native-registration/src/main
username_build=build/keycloak-username-policy
mkdir -p "$username_build/classes/META-INF/services"
javac --release 21 -encoding UTF-8 -cp "$ticktock_keycloak_distribution/lib/lib/main/*" \
  -d "$username_build/classes" "$username_source/java/org/ticktock/app/UsernamePolicy.java"
cp "$username_source/resources/META-INF/services/org.keycloak.validate.ValidatorFactory" \
  "$username_build/classes/META-INF/services/"
jar --create --file "$username_build/ticktock-username-policy.jar" -C "$username_build/classes" .
```

使用容器时，将该 JAR 放进 Keycloak 镜像的 `/opt/keycloak/providers/`。如果已将校验器连同下文的原生认证扩展一起打包，则只加载合并后的 JAR，避免重复注册。保留原镜像作为回退点。

改名时，后端用资料邮箱查询当前 Realm 的用户，再核对不可变的 UAC 用户 ID 与工作区绑定。若 UAC 邮箱和 TickTock 资料邮箱不同，管理员需先核对账号资料。Keycloak 会把用户名中的英文字母统一成小写。

## 移动端与桌面端的原生认证

Android 在应用内向 TickTock 专属 Realm 提交原生认证挑战。服务端沿用移动端 S256 PKCE、nonce、签名校验与账号绑定。网页及旧版客户端继续使用各自的授权码流程。已配置身份验证器的用户仍需输入动态码。找回密码继续使用 UAC 的恢复页面。

- 服务端使用 [Phase Two native-apps 0.4.0](https://github.com/p2-inc/native-apps/releases/tag/0.4.0)。从发布包取出 `native-auth-core.jar`、`native-auth-endpoint.jar`、`native-auth-authenticators.jar`、`native-auth-required-actions.jar`、`native-auth-otp-sender.jar`，放入 Keycloak 的 providers 目录。
- 本项目的扩展位于 `native-registration/src/main`。用 JDK 21 编译 Java 源文件，classpath 包含目标 Keycloak 发行包的 `lib/lib/main/*` 和上述五个 JAR。将 class 文件和 `src/main/resources` 一起打成 JAR 放入 providers。登录扩展只为 ticktock 提供 metadata 和 challenge。注册接口需要在该 Realm 显式启用，验证邮箱、用户资料和密码后才会创建账号。
- 扩展可用后，在本文档所在目录执行 `python native-registration/configure.py --cli /path/to/kcadm.sh --server https://auth.example.com`。将路径和服务地址替换为自己的值。确认脚本显示的目标地址后登录管理员账号。程序在独立临时目录保存 CLI 会话，核对现有策略后配置 `ticktock` Realm、客户端与认证流程。
- 启用桌面站内账号流程时，加上 `--desktop --web-origin https://ticktock.example.com`，将示例站点替换为与 `UAC_WEB_ORIGIN` 相同的地址。该命令创建独立的公开 PKCE 客户端 `ticktock-desktop`。TickTock 后端向配置的 UAC 发起 challenge，校验授权码、签名、nonce 及邮箱状态后创建前台会话。
