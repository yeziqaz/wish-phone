# 第三方声明

愿望机自身代码采用 MIT License，完整文本见 [LICENSE](./LICENSE)。下面列出运行时依赖、构建依赖以及项目参考的公开规范和资料。

## 运行时依赖

### idb

- 用途：IndexedDB 的 Promise 封装，保存本地应用数据。
- 版本：以 [package.json](./package.json) 和 [package-lock.json](./package-lock.json) 为准。
- 许可证：ISC License。
- 项目地址：https://github.com/jakearchibald/idb

ISC License:

> Copyright (c) 2016 Jake Archibald
>
> Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.
>
> THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

## 构建依赖

### Vite

- 用途：开发服务器和生产构建。
- 许可证：MIT License。
- 项目地址：https://github.com/vitejs/vite

### TypeScript

- 用途：类型检查。
- 许可证：Apache License 2.0。
- 项目地址：https://github.com/microsoft/TypeScript

构建依赖不会随愿望机的生产代码作为运行时库提供；其许可证文本可在对应依赖包和上游项目中查看。

## 参考规范与资料

### Character Card V3

- 用途：角色卡数据结构与导入导出兼容性参考。
- 许可证：MIT License。
- 项目地址：https://github.com/kwaroran/character-card-spec-v3

愿望机会保留导入角色卡中的原始字段，以支持未知字段透传；这属于本项目的数据处理实现。

### Lucide

- 用途：图标设计与开源图标项目参考。
- 许可证：ISC License。
- 项目地址：https://github.com/lucide-icons/lucide

### BetterChatGPT

- 用途：界面和功能方向参考。
- 许可证：CC0 1.0 Universal。
- 项目地址：https://github.com/ztjhz/BetterChatGPT

### ai-virtual-phone

感谢该项目公开分享的产品思路和数据结构讨论。本项目只借鉴公开可见的产品思路与数据结构，不复制其代码。

## 许可证边界

本清单记录的是愿望机实际使用的依赖和明确参考对象。其他项目的代码、专有素材或未确认许可证内容不会作为愿望机代码直接引入；如未来增加依赖或复制可分发素材，应在对应变更中补充本文件。
