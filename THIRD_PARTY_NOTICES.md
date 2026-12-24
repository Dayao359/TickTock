# 第三方代码与素材

TickTock 的原创代码按[自用与内部使用许可](LICENSE)提供。以下第三方代码、素材和另有标注的文件保留各自的版权及许可声明。再分发时请遵守相应条款。

| 位置或用途 | 来源与许可 |
| --- | --- |
| Android 长按菜单渲染与动效 | [expo-glass-custom-menu 的版本与改动](TickTock-App/platforms/android/modules/glass-menu-android/UPSTREAM.md) · [MIT](TickTock-App/platforms/android/modules/glass-menu-android/LICENSE) |
| 长按菜单中的 Inter 字体 | [Inter Project Authors · SIL OFL 1.1](TickTock-App/platforms/android/modules/glass-menu-android/android/src/main/assets/fonts/Inter-OFL.txt) |
| [Web 头像图形](TickTock-Web/frontend/customer/src/mobile/components/drawer-avatars.svg) | Google Noto Emoji v2.047，六幅原图整理为 SVG 符号。[Apache-2.0 和来源](TickTock-Web/frontend/customer/public/Noto-Emoji-LICENSE.txt) |
| Web 表盘和抽屉图标 | Ionicons，来自 @expo/vector-icons。[Ionicons MIT](licenses/upstream/ionicons.txt) 和 [vector-icons MIT](licenses/upstream/vector-icons.txt)。图标声明随 [dial-icons.svg](TickTock-Web/frontend/customer/src/mobile/components/dial-icons.svg) 和 [drawer-icons.svg](TickTock-Web/frontend/customer/src/mobile/components/drawer-icons.svg) 保留。 |
| [管理端 App.tsx](TickTock-Web/frontend/admin/src/App.tsx) | 文件头保留 [Apache-2.0](licenses/Apache-2.0.txt) 标记。 |
| 公历和农历换算 | [lunar-typescript 1.8.8](https://github.com/6tail/lunar-typescript) · [MIT, Copyright (c) 2020 6tail](licenses/upstream/lunar-typescript.txt) |
| [任务卡片转场](TickTock-App/src/features/tasks/components/ListSlide.tsx) | 参考 React Navigation 的 forHorizontalIOS。[MIT](licenses/react-navigation.txt) |

## 移动端补丁

[patch-package 补丁](TickTock-App/patches) 在安装时应用。下列依赖的上游代码保留原许可。

| 上游项目 | 版本 | 许可 |
| --- | --- | --- |
| [expo-updates](https://github.com/expo/expo/tree/main/packages/expo-updates) | 55.0.33 | [Expo MIT](licenses/upstream/expo.txt) |
| [react-native-liquid-tabs](https://github.com/pranav2012/react-native-liquid-tabs) | 0.1.1 | [MIT](licenses/react-native-liquid-tabs.txt) |
| [react-native-screen-transitions](https://github.com/eds2002/react-native-screen-transitions) | 3.13.0 | [MIT](licenses/react-native-screen-transitions.txt) |

[安装适配脚本](TickTock-App/scripts/patch-js-compat.mjs)调整 [query-string 7.1.3](licenses/upstream/query-string.txt) 的解码导入、[jest-runtime 和 @jest/reporters 29.7.0](licenses/upstream/react-native.txt) 的文件匹配导入以及 [chromium-edge-launcher 0.2.0](licenses/upstream/edge-launcher.txt) 的删除回调。另有 [Gradle 适配](TickTock-App/platforms/android/patch-react-native-gradle-plugin.mjs)更新 React Native 插件所用的 Foojay 解析器版本。[React Native、Jest、React 和 Metro](licenses/upstream/react-native.txt) 的同文 MIT 条款共用一份副本。

- [Web 任务菜单](TickTock-Web/frontend/customer/src/mobile/components/TaskActions.tsx) 沿用 Android 菜单图形，见上表的上游说明。Lucide 图标保留 [ISC 与 MIT](licenses/upstream/lucide.txt)。
- App 按需导入 [Ionicons](licenses/upstream/ionicons.txt)，使用 [Expo Vector Icons](licenses/upstream/vector-icons.txt) 15.1.1。Android 另有 Google Material Symbols 七种字重，由 @expo-google-fonts/material-symbols 0.4.25 提供，字体采用 [Apache-2.0](licenses/Apache-2.0.txt)，封装代码采用 [MIT](licenses/upstream/material-symbols-wrapper.txt)。[双端字体检查](TickTock-App/scripts/check-export-fonts.mjs)逐个核对导出文件的 SHA-256。
- Android 标签栏使用的 BlurView 材料见[上游声明](licenses/upstream/liquid-tabs.NOTICE.txt)和 [Apache-2.0](licenses/Apache-2.0.txt)。[React Native Skia](licenses/upstream/react-native-skia.txt) 与 [Skia](licenses/upstream/skia.txt) 分列。原生库还可能包含其他组件。
- [Swagger UI](licenses/upstream/swagger-ui.NOTICE.txt) 与 [xcode](licenses/upstream/xcode.NOTICE.txt) 分别保留上游 NOTICE。

## 项目生成的素材

[生成脚本](scripts/render-assets.mjs) 用几何图形绘制 6 个 App 图标与启动素材、3 个 Web 图标，以及 Keycloak 登录页的 3 个独立 SVG 和 3 个内嵌 SVG。Web 和 Android 共用脚本合成的双音提示音。生成过程未读取外部图片、字体或采样。上述脚本与生成的文件随项目采用同一许可。运行 `node scripts/render-assets.mjs` 核对，添加 `--write` 可重新生成。项目名称和商标的使用需另外核实。

## 依赖清单与构建产物

[依赖清单](licenses/npm.tsv) 由 [Web 锁文件](TickTock-Web/package-lock.json) 和 [App 锁文件](TickTock-App/package-lock.json) 生成，包括开发依赖与可选平台包。同一项目、用途、名称和版本只列一次。`prod` 反映 npm 的分类，也可能包含打包工具。锁文件遗漏许可字段的 [exit 0.1.2](licenses/upstream/exit.txt) 和 [xmlhttprequest-ssl 2.1.2](licenses/upstream/xmlhttprequest-ssl.txt) 已按版本、完整性摘要和包内 MIT 原文核对。

源码包不含 node_modules。按[发布检查](RELEASE.md)在目标平台生成初始声明。核对实际文件，包括字体、原生库、镜像层、可选依赖、间接依赖和打包器保留的版权注释。特别留意 Lightning CSS 的 MPL-2.0 和 caniuse-lite 的 CC-BY-4.0。对 `missingText` 逐项查明去向，不能用 npm 元数据代替随包许可原文。当前 App 工具链中，Expo 隧道、图片处理和 Tailwind 编译分别引用 `@expo/ws-tunnel`、`jimp-compact` 和 `dlv`。如需分发这些工具，先补齐对应版本和内含组件的许可原文。
