# 愿望机

愿望机是一个纯前端、零后端的 AI 小手机，把聊天、角色卡、模型配置和手机桌面体验放在同一个网页应用里。

[在线体验](https://wish-phone.pages.dev/)

![愿望机应用图标](./public/icon-512.png)

## 当前版本

当前版本提供这些主要能力：

- 手机桌面、锁屏和应用入口
- AI 聊天与聊天室管理
- 角色卡导入、编辑、导出和内置角色
- API 站点、模型与角色分配
- 数据备份与恢复

世界书、朋友圈、美化商店和 MCP 暂不作为第一版交付承诺。已有入口与本地数据保留，冻结期间不扩展这些模块；聊天内美化编辑器继续保留。具体边界见[第一版范围冻结清单](./docs/第一版范围冻结清单.md)。

## 开始使用

1. 打开[在线体验](https://wish-phone.pages.dev/)。
2. 从桌面进入「工具箱」，打开 API 设置。
3. 新建或编辑一个 API 站点，填写接口地址、API Key 和模型信息。
4. 保存后选择当前使用的站点与模型。
5. 返回桌面进入「聊天」，创建或选择角色后开始对话。

API Key 只保存在当前浏览器的本地 IndexedDB 中，用于浏览器直接请求你配置的接口。

## 本地开发

环境要求：Node.js 20.6 或更新版本。

```bash
npm ci
npm run dev
```

生产构建与预览：

```bash
npm run build
npm run preview
```

运行测试：

```bash
npm test
```

项目使用 Vite 构建，测试通过 Node.js 的自定义 TypeScript loader 执行。

## 隐私与数据

愿望机没有自建后端。API Key、角色卡、聊天记录和应用设置默认保存在浏览器本地 IndexedDB 中；请求由浏览器直接发送到你配置的 API 服务，不经过愿望机的第三方代理。

清理浏览器站点数据会删除本地数据。使用 iOS Safari 时，建议将网页添加到主屏幕，并定期使用应用内备份功能导出数据保存到设备或个人云盘。

请确认你使用的 API 服务允许浏览器跨域访问，并自行遵守对应服务的使用条款和隐私政策。

## 许可证

本项目代码采用 [MIT License](./LICENSE) 发布。第三方依赖、参考规范和致谢信息见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。

## 致谢

感谢 `ai-virtual-phone` 项目公开分享的产品思路与数据结构讨论；本项目仅作思路和结构层面的参考，不复制其代码。

项目使用并参考了 Character Card V3 规范、Lucide 图标项目和 BetterChatGPT 等公开资料。具体许可证与使用范围见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。
