# AGENTS.md — NovaRTCWeb（novartc-im-web）

本文件面向 AI 编码代理，描述本项目的真实架构、命令与约定。阅读者无需任何项目背景。

## 项目概述

本项目是 **NovaRTC IM 的 Web/桌面前端**：动物森友会（动森）风格的即时聊天应用。

- UI 基于组件库 [animal-island-vue](https://github.com/guokaikdg/animal-island-vue)（Vue 3，动森风格）。**组件使用约束：animal-island-vue 已有的组件直接使用，不要重复造轮子；组件库缺失的组件（头像、角标、空态、右键菜单等）遵循本地 [animal-island-vue Skill](.agents/skills/animal-island-vue/SKILL.md) 开发**，按其设计规范在本仓库自研（`Ai*` 前缀，放 `components/animal/`）。
- 对接外部仓库 **NovaRTC 后端**（不在本仓库内）：REST `:7000 /api/*`（JSON）+ Netty WebSocket `:9688 /ws`（Protobuf 二进制帧）。
- 后端已支持的能力真实对接；**后端暂未支持的能力保留 UI 入口，点击统一提示「功能待补」**（见 `src/utils/pending.js`），不要删除这些入口。
- 同时支持 Web 部署与 Tauri 2 桌面打包（无边框窗口 + 自定义标题栏）。

技术栈：Vue 3 + Vite 5 + Vue Router 4（hash 模式）+ Pinia 2 + Less + axios + protobufjs；桌面端 `@tauri-apps/api` + Rust（`src-tauri/`）。纯 JavaScript，**无 TypeScript**。

## 构建与运行命令

包管理器为 **yarn**（仓库有 `yarn.lock`，勿用 npm/pnpm 混装）；Node 22 验证可用。

```bash
yarn install          # 安装依赖
yarn dev              # 开发：http://localhost:3000，/api 代理 → VITE_API_PROXY（默认 http://localhost:7000）
yarn build            # Web 生产构建 → dist/
yarn build:tauri      # 桌面端构建（--mode tauri，读 .env.tauri）
yarn preview          # 预览构建产物
yarn tauri dev        # Tauri 开发联调（需 Rust 工具链）
yarn tauri build      # 打包 NSIS 安装包（Windows 产物在 src-tauri/target/release/bundle/nsis/）
yarn proto            # pbjs 重新生成 src/im/proto/ChatMessage.js（后端协议变更后执行）
```

**无自动化测试、无 ESLint/Prettier 配置**。默认验证为 `yarn build`；涉及 Tauri 配置或桌面端差异时再运行 `yarn build:tauri`。涉及 REST、WebSocket 或用户交互行为时，在后端可用时按受影响路径手工联调（种子账号 `U1001~U1006 / 123456`）。

环境变量（已入库，均只含 localhost 默认值，无敏感信息）：

| 变量 | 文件 | 说明 |
| --- | --- | --- |
| `VITE_API_PROXY` | `.env.development` / `.env.production` | 开发 dev-server 代理目标；生产留空表示同域 `/api` |
| `VITE_WS_URL` | 三个 env 均有 | IM WebSocket 地址。开发和 Tauri 默认直连 `ws://localhost:9688/ws`；生产网页使用同源 `/ws`，除非打包时另设网关地址 |
| `VITE_WS_PROXY` | Vite 开发和预览 | 同源 `/ws` 的代理目标（默认 `ws://localhost:9688`，不带路径） |
| `VITE_API_BASE` | 仅 `.env.tauri` | 桌面端无代理，REST 绝对地址（`http://localhost:7000/api`） |

## 目录结构

```
src/
├── api/            # REST 层：每个后端 Controller 一个文件（auth/chat/contact/file/user），request.js 为 axios 统一封装
├── im/             # IM 协议层
│   ├── proto/      # ChatMessage.proto（从后端仓库复制）+ pbjs 生成的 ChatMessage.js（勿手改）
│   ├── messageCodec.js   # MsgBody 组帧 / 解码 / 规范化（收发共用前端消息模型）
│   └── wsClient.js       # ImWebSocket：首帧 AUTH、心跳、断线重连、事件分发
├── stores/         # Pinia：user / chat（核心，含 WS 生命周期）/ contact / setting
├── platform/       # 每个 WebView 一个适配器：runtime / shared / web / desktop
├── composables/    # 窗口最大化共享状态、语音计时与试听、截图草稿和授权生命周期
├── components/
│   ├── animal/     # 自研动森风格基础组件：AiAvatar / AiBadge / AiEmpty / AiContextMenu / AiAttachmentPreview
│   ├── chat/       # 聊天域组件：ConversationList / MessageList / MessageBubble / ChatEditor /
│   │               #   EmojiPicker / ChatHeader / SideMenu / ContactPanel / FriendRequestPanel /
│   │               #   GroupPanel / SettingDrawer
│   └── common/     # WindowTitleBar（Tauri 自定义标题栏：拖拽 + 最小化/最大化/关闭）
├── views/          # Login / Register / Home（三栏主聊天）/ Manage（占位）/ NotFound
├── router/         # hash 模式 + beforeEach 登录守卫
├── styles/         # animal-tokens.less（设计 token）/ main.less / mixins.less
└── utils/          # storage(session/localStorage) / time / notify / pending / emoji / id(uuid) / upload(校验/白名单) / download
src-tauri/          # Tauri 2 桌面壳：截图生命周期与 xcap 内存截图命令在 Rust 侧实现，配置见 tauri.conf.json
scripts/            # setup-windows-tauri-env.ps1（Windows Rust 环境一键安装）
docs/               # 移动端 app 页面开发计划（状态：待开发，目标目录 src/views/app/ 尚未创建）
```

## 运行时架构要点

### 平台能力边界（`src/platform/`）

- `src/main.js` 先 `await initPlatform()`，再按 `role` 挂载根组件。只有主窗口初始化 Pinia、路由与 IM；截图覆盖层和消息管理窗口不读取登录凭据，不建立第二条聊天连接。
- 组件、composable 和 Store 从 `@/platform/index.js` 同步调用 `getPlatform()`，按 `capabilities` 选择交互。宿主探测仅在 `runtime.js`；Tauri API、插件、原生命令和事件只在 `desktop/`。不在业务层导入某一平台的实现，也不开放通用 IPC 或窗口句柄。
- 平台层不依赖 Vue、Pinia、路由或业务 API。文件选择和剪贴板共用 `shared/`，上传策略和发送留在业务层。`messageCache.open(userId)` 只负责分区存储，历史校验、增量同步和离线降级由 `src/im/messageCache.js` 管理。
- 取消选取返回 `null`；操作失败保留平台错误类别和原始原因，由调用方提示。订阅返回 `Promise<unsubscribe>`，卸载和部分注册失败都要释放，异步结果落地前复核场景是否仍有效。新增原生能力必须核对支持窗口与权限，不能靠前端标记替代原生校验。

### REST（`src/api/`）

- 全部接口为 `POST` JSON（后端 `@RequestBody`），统一响应 `{code, msg, data}`：`code === 0` 时 `request.js` 直接返回 `data`；其余弹 `Notification.error` 并 reject（error 上带 `code`）。
- **`Authorization` 头携带裸 JWT（无 `Bearer` 前缀）**——这是后端约定，不要"修正"。
- 401 / `code===401`：清凭据 + `window.location.hash = '#/login'`（刻意不 import router，避免与 api 层循环依赖）。
- token / 用户信息存 sessionStorage（key：`authToken` / `UserInfo`），登录身份按浏览器标签页隔离；个人设置 / 记住账号存 localStorage（key：`ImSetting` / `LoginAccount`，见 `utils/storage.js`）。

### 文件上传与附件消息（`src/api/file.js` / `src/utils/upload.js`）

- `POST /api/file/upload` 为 multipart（`file` + `bizType ∈ avatar/image/video/audio/file`）；request.js 默认 Content-Type 为 application/json，**上传必须逐请求覆盖为 `multipart/form-data`**（axios 自动补 boundary），超时放宽到 120s。
- 文件存 MinIO，返回的 `url` 已由后端改写成 **7000 端口的 `/api/file/object/{bucket}/{key}` 代理地址**（`minio.url-prefix` 配置，支持 Range，免登录但仅限本桶），浏览器直接加载，不走 vite 代理。**不要再改回 MinIO 直链**：Docker Desktop + WSL2 下 MinIO 发布端口只在宿主机回环可达，内网其他机器取不到图。扩展名白名单与 20MB 上限必须与后端 `minio` 配置保持一致（`wav` 为桌面录音产物，头像前端收紧到 5MB）。
- 附件消息（FILE/VIDEO/AUDIO）走 proto `FileContent/VideoContent/AudioContent`（字段号 16-18）：先上传拿到 url，再组帧发送；撤回走 `POST /api/chat/recall`（仅自己 2 分钟内消息，服务端校验并删除关联 MinIO 文件与 `im_file` 记录），收到 `RECALL(=12)` 帧时把对应气泡替换为撤回占位。

### WebSocket（`src/im/`）

- 二进制 Protobuf 帧（`MsgBody`），协议来源 `proto/ChatMessage.proto`（与后端 `novartc-server/src/main/proto/` 同步）。
- 连接流程：连接 → **首帧必须 `AUTH{user_id, token}`**（否则后端直接断开）→ 收到 `AUTH{success=true}` 后 `ready`；认证超时 10s。
- 心跳：响应服务端 `PING` 回 `PONG`（携带原 pingId）；客户端另每 25s 主动 `PING`。
- 重连：非主动断开最多 10 次，退避 `2s*n` 上限 20s；**认证失败不重连**（token 失效/被挤下线，由上层强制登出）。
- `MessageType` 枚举：TEXT=0 IMAGE=1 VIDEO=2 AUDIO=3 FILE=4 TEXT_AND_IMAGE=5 SYSTEM=6 PING=7 PONG=8 AUTH=9 PRESENCE=10 FRIEND_REQUEST=11 RECALL=12（撤回通知，仅服务端经 REST 触发后下发，客户端不发送）。
- 单聊组帧：`single_chat_info{chat_id, user1_id=自己, user2_id=对方}`（后端按 user2 做好友校验）；`chat_id` 必填，来自 `/api/chat/list` 或 `/api/contact/start`。
- `normalizeIncoming` / `normalizeHistory` 把 WS 消息与 `/api/chat/history` 记录规范化为同一前端消息模型（`{messageId, type, chatId, text, imageUrl, sender, timestamp, read, status...}`）。

### 状态（`src/stores/`，Pinia options 风格）

- `chat.js` 是核心：会话列表、`messagesByChat`、游标分页（`chatSeq`，每页 20）、发送/接收、在线状态（PRESENCE）、好友申请推送、已读逻辑。
- **`wsClient` 实例放在模块级变量，不进响应式 state**（避免 Proxy 包装 WebSocket）。
- 已读策略（对齐 QQ/微信，勿随意改动）：打开/切换会话 = 全部已读；其余场景需「窗口可见 + 消息列表滚动到底」才算已读（由 `MessageList` 判定）；已读回执是**拉取式**——发送方通过重拉 history 的 `read` 字段刷新（切回会话、回到前台且无未读、5 秒轮询补偿三种触发点；有未读时跳过，因为后端 history 会顺带标已读）。
- `user.js`：登录时 `clientType: 'WEB'`；`forceLogout()` 由 WS 认证失败触发。

### 路由

- `createWebHashHistory`（hash 模式，Tauri file:// 与静态部署均兼容）。
- `beforeEach`：无 token 且非 `meta.public` 页 → `/login`；有 token 访问登录/注册页 → `/`；并按 `meta.title` 设置 `document.title`（格式 `标题 - NovaRTC IM`）。

## Tauri 桌面端

- 无边框窗口（`decorations: false`）+ 前端自绘标题栏 `components/common/WindowTitleBar.vue`；主窗、截图覆盖层与消息管理窗口分别由 `src-tauri/capabilities/` 下的 `default.json`、`screenshot.json`、`message-manager.json` 等按窗口授权。
- 桌面端走 `.env.tauri` 的绝对后端地址（无 dev 代理）；`tauri.conf.json` 的 **CSP 白名单放行 7000（后端与文件代理，含 `localhost`/`127.0.0.1`/`192.168.24.177`）/9688（WS）/3000（dev），并保留 9000/9002（MinIO 直链）作为遗留兼容**——改后端或存储地址必须同步改 CSP。
- Rust 侧（`src-tauri/src/lib.rs`）注册 xcap 内存截图管线与 `Ctrl+Alt+A` 全局快捷键，以及 `tauri-plugin-audio-recorder`、`tauri-plugin-fs`；截图采用按需创建的独立 Tauri WebView 和 raw IPC，不落盘/不自动上传。截图命令权限由 `src-tauri/permissions/screenshot.toml` 定义，并通过 main/overlay capability 分离；录音仍由社区插件实现，桌面输出 WAV，临时文件读取仅限 `$TEMP/**` 与 `$APPLOCALDATA/**`。
- 打包目标仅 NSIS（Windows）；release profile 按体积优化（`opt-level="s"` + lto + strip）。
- 包标识按平台区分：Windows exe 的 ID 为 `io.github.xiaotang.novartc.web`（`tauri.conf.json`）；Android APP 包名 `io.github.xiaotang.novartc.app` 由 `tauri.android.conf.json` 覆盖（Tauri 2 平台级配置，仅 Android 目标构建/`tauri android init` 时合并，不影响桌面）。
- exe 打包必须在 Windows 原生环境（MSVC C++ 构建工具 + WebView2）；当前开发机为 Linux（WSL 挂载 `/mnt/d`），**未安装 Rust 工具链**。Windows 环境一键脚本：`powershell -ExecutionPolicy Bypass -File scripts\setup-windows-tauri-env.ps1`（可加 `-Build`）。

## 代码风格约定（沿用现状）

- **业务常量**：不要定义模块级业务静态常量。类型优先使用协议枚举，业务参数放在配置或实例中；保留局部 `const`、共享技术资源和生成代码。
- **语言与格式**：纯 JavaScript ESM；4 空格缩进、单引号、带分号、多行尾逗号；无格式化工具配置，保持一致即可。
- **导入**：路径别名 `@` → `src`（vite.config.js 配置）；import 路径带 `.js` 后缀（如 `@/utils/storage.js`）。
- **组件**：SFC 用 `<script setup>`（Composition API）；自研基础组件放 `components/animal/` 并以 `Ai` 前缀命名；`<style lang="less" scoped>`，类名 BEM 风格（`.ai-avatar__img`、`--online` 修饰）。
- **Store**：Pinia 用 options 写法（`state/getters/actions`），与现有四个 store 保持一致。
- **样式**：颜色/圆角/阴影只用 `styles/animal-tokens.less` 中的 CSS 变量（`var(--primary)`、`var(--text)`、`var(--bg-content)` 等），不硬编码主题色；`mixins.less` 已由 vite 全局注入，可直接用 `.ellipsis()`。
- **注释**：中文。每个文件顶部一段注释说明职责与关键协议约定（后端字段、枚举值），行内注释解释「为什么」。这是本项目既有惯例，新文件请照做。
- **提示框**：用户可见提示统一用 animal-island-vue 的 `Notification`（`position: 'topRight'`）。
- **API 层**：一个文件对应一个后端 Controller 域，每个导出函数上方注释请求/响应结构；新增接口先确认后端是否已支持，未支持则走 `pendingFeature()`。
- **Protobuf**：协议变更时先从后端仓库同步 `ChatMessage.proto` 到 `src/im/proto/`，再 `yarn proto`；`proto/ChatMessage.js` 是生成产物，**禁止手改**。
- **提交信息**：单行中文，习惯以 `NovaRTCWeb-` 开头（见 git log），如 `NovaRTCWeb-已读判定收紧为可见且滚动到底`。

## 测试与验证

- 无单测框架。代码改动默认运行 `yarn build`；仅在涉及 Tauri 配置或桌面端差异时增加 `yarn build:tauri`。
- 涉及 REST、WebSocket 或用户交互行为时，后端可用则按受影响路径联调。完整聊天回归路径为：登录 → 会话列表 → WS 认证 → 单聊实时收发 → 历史消息 → 已读回执；按改动范围选择其中相关步骤。
- 后端不在时勿伪造数据「假装通过」；完成可独立完成的构建与检查，并如实说明未能联调的范围。

## 安全注意事项

- JWT 存 sessionStorage（`authToken`），按浏览器标签页隔离；仍需注意 XSS，日志与提示中不得输出 token。
- Tauri CSP 与 capabilities 是最小权限白名单，放宽需有明确理由。
- `.env*` 已入库且只含 localhost 默认值；改生产地址时不要把真实凭据写入仓库。
- **许可证**：animal-island-vue 声明仅限个人学习/研究/非商业用途，商业使用前需与作者确认（README 已有提示）。

## 遗留与规划（避免误判为 bug）

- `views/Manage.vue` 为占位页（后台管理是后端独立 /admin 体系，未对接）。
- 已对接：文件上传（图片/视频/语音/文件消息）、拖拽/粘贴图片、发送失败重试、消息撤回（自己 2 分钟内，含删文件）、修改头像、消息管理器（Web 页内面板 / Desktop 独立子窗）、桌面端 xcap 截图与录音（截图管线见 Tauri 桌面端说明）。
- 功能待补（入口保留、点击提示）：消息转发/引用/删除/@、消息管理器批量删除、群组管理（建群/成员/公告/禁言/群头像）、会话置顶与免打扰服务端同步、修改昵称等资料与密码、音视频通话、后台管理。
- 移动端 IM 界面：`docs/移动端app页面开发计划.md`（状态：待开发），规划目录 `src/views/app/` 尚未创建；实施时复用现有 store / api / `Ai*` 组件，遵循该文档决策。
