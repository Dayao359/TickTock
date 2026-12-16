# 对外发布前检查

此文件记录候选流程。每次发布分别保存源码树、压缩包摘要、构建日志和授权依据。

## 准备候选

1. 在独立工作区检出要发布的社区代码。使用干净的环境和合成测试数据。按 [CI](.github/workflows/checks.yml) 完成 Web、管理端和后端的检查、测试、构建、UAC 回归及 Android/iOS 导出。JS 导出不能替代真机安装、签名和升级测试。
2. 用独立 Compose 项目与空卷验证自部署，复启前后核对管理员、任务、同步和备份。在另一套卷演练恢复。已有站点升级前先同步、导出及备份，详见[自部署指南](TickTock-Web/deployment/SELF_HOST.md)。升级后 Web 需要重新登录，无服务器标识的旧计时和缓存不会自动并入新会话。
3. 核对 [第三方声明和素材来源](THIRD_PARTY_NOTICES.md)、贡献权利、签名和品牌许可。查看 `npm audit` 报告并按影响处理，核对两个锁文件和实际分发依赖。任何未解决的权利问题、敏感内容或高风险漏洞都应在对外发布前处理。
4. 在仓库根目录审阅 `git status --short` 和 `git diff --cached`，只暂存确认过的源码与模板。用 Git 2.40+ 运行 `node scripts/package-source.mjs ../candidate.zip`。脚本检查索引并按树对象生成带固定时间的 ZIP，拒绝覆盖现有文件。核对 SHA-256，重新解压，用独立扫描器和人工复核内容。内置规则不能证明完全无泄漏。

## 依赖与素材复核

在 Web 和 App 目录分别执行 `npm ci --include=dev`、`npm audit --include=dev` 和 `npm audit --omit=dev`。CI 会阻断高危及以上告警。其余告警也应结合实际分发内容处理。变更依赖后，回到仓库根目录执行下列检查。

```sh
node scripts/license-report.mjs --update
git diff -- licenses/npm.tsv
node scripts/license-report.mjs --notices TickTock-App
node scripts/license-report.mjs --notices TickTock-Web
node scripts/render-assets.mjs
```

审阅清单差异及 `build-artifacts/<项目>/review.json`。核对目标平台的实际打包文件、依赖文本、署名及源码提供方式后，把适用声明随安装包或镜像交付。在 `TickTock-App` 运行 `node scripts/check-export-fonts.mjs` 核对 Expo 导出的图标字体，可附加导出目录作为参数。工具生成的 `NOTICES.txt` 包含候选声明，不能取代核对原生库和实际产物。源码 ZIP 不含依赖树或这一输出目录。

## 许可和发布范围

每次发布逐项核对贡献授权、原创部分的许可及各包副本、清单、第三方声明、源码链接和最终构建产物。保留单独标注的第三方许可。不得携带私有扩展、真实配置、签名材料、备份、用户数据或其他仓库的历史。源码快照不能撤销既有授权。

归档只从已经审核的版本生成。使用 VITE_SOURCE_URL 和 EXPO_PUBLIC_SOURCE_URL 时，应指向当前构建对应的源码版本。正式发布前核对各端的链接，确认不含访问凭据。
