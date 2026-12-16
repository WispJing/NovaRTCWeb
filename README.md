# NovaRTC IM Web（novartc-im-web）

NovaRTC 的 IM Web 前端，动物森友会风格界面：

- 组件库采用 [animal-island-vue](https://github.com/guokaigdg/animal-island-vue)（动物森友会风格，Vue 3）；
- 组件库缺失的组件（头像、角标、空态、右键菜单、会话列表、消息气泡、输入编辑器等）按其设计规范（skill）自研；
- 对接 **NovaRTC** 后端（REST `:7000 /api/*` + Netty WebSocket `:9688 /ws`，Protobuf 二进制协议）；
- 后端已支持的能力真实对接，**后端暂未支持的能力保留入口，点击提示「功能待补」**。

> ⚠️ 许可证提示：animal-island-vue 的 README 声明仅限个人学习/研究/非商业用途，商业使用前请与作者确认授权。

## 技术栈

- Vue 3 + Vite 5 + Vue Router 4（hash 模式）+ Pinia
- animal-island-vue（UI 组件）+ Less
- axios（REST）+ protobufjs（WebSocket 二进制帧）

## 目录结构

```
src/
├── api/          # REST 接口：auth / contact / chat（JSON，Authorization 裸 JWT）
├── im/           # IM 协议层
│   ├── proto/    # ChatMessage.proto（复制自后端）与 pbjs 生成的静态模块
│   ├── messageCodec.js   # MsgBody 组帧 / 解码 / 规范化
│   └── wsClient.js       # 连接、首帧 AUTH、心跳、断线重连、事件分发
├── stores/       # Pinia：user / chat（含 WS 接入）/ contact / setting
├── components/
│   ├── animal/   # 自研动森风格基础组件：AiAvatar / AiBadge / AiEmpty / AiContextMenu
│   └── chat/     # 聊天域组件：侧栏菜单、会话列表、消息列表/气泡、编辑器、表情、
│                 # 群面板、好友申请、联系人面板、设置抽屉、会话头部
├── views/        # Login / Register / Home（主聊天）/ Manage（占位）/ NotFound
├── styles/       # 设计 token（animal-tokens.less）、全局样式、mixin
└── utils/        # storage / time / notify / pending（功能待补提示）/ emoji / id
```

## 快速开始

```bash
yarn install

# 开发（默认代理 /api → http://localhost:7000，WS 连 ws://localhost:9688/ws）
yarn dev
# 打开 http://localhost:3000，种子账号：U1001~U1006 / 123456

# 生产构建
yarn build
```

环境变量（`.env.development` / `.env.production` / `.env.tauri`）：

| 变量 | 说明 |
| --- | --- |
| `VITE_API_PROXY` | 开发代理目标（NovaRTC REST，默认 `http://localhost:7000`） |
| `VITE_WS_URL` | IM WebSocket 地址。生产网页未设置或保留旧默认 `ws://localhost:9688/ws` 时使用同源 `/ws`，HTTP 使用 `ws://`、HTTPS 使用 `wss://`。独立 IM 网关请在打包前设置完整地址；开发和 Tauri 的默认直连地址不变。 |
| `VITE_WS_PROXY` | Vite 开发和预览时，同源 `/ws` 的上游（默认 `ws://localhost:9688`，不带路径）。 |
| `VITE_API_BASE` | REST 绝对地址，仅桌面端 `.env.tauri` 使用（Web 部署走同域 `/api`） |
| `VITE_FILE_BASE` | 图片、头像和附件的访问源，例如 `http://localhost:7000`（不带 `/api`）。Web 留空走同源，Tauri 必填。 |

后端返回 `/api/file/object/{bucket}/{key}`，客户端显示或下载时才拼接访问源。历史消息中的旧代理地址与 MinIO 直链也按当前客户端配置加载。更换 Tauri 文件服务器后，完全退出托盘客户端并重新运行 `yarn tauri dev`，启动脚本会同步配置 CSP。

## Web 生产部署

部署静态产物时，需要在站点入口把 `/api/` 转发到 REST 服务，并把 `/ws` 转发到 Netty IM。Vite 的代理仅用于开发和本地预览，不会随静态产物部署。以下为 Nginx `server` 块内的 WebSocket 路由示例（请按实际部署替换上游地址）：

```nginx
location = /ws {
    proxy_pass http://127.0.0.1:9688;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
}
```

部署后，在浏览器开发者工具的「网络 → WS」确认 `/ws` 握手返回 `101`，再用两个不同账号在私聊和群聊互发消息，确认输入框恢复且不用刷新即可收到消息。

## Tauri 桌面打包

`src-tauri/` 已接入 Tauri 2：无边框窗口 + 自定义标题栏（拖拽、最小化/最大化/关闭），桌面端构建模式 `tauri` 通过 `.env.tauri` 直连后端绝对地址。

**Windows 界面独立更新**：首次制作安装包前，按[前端资源发布操作](docs/前端资源发布操作.md)设置私网 IPv4 HTTP 或 HTTPS 分发地址、Ed25519 公钥及内置发布序号。未配置时只使用内置界面。Windows 局域网用本机原生 Nginx 只读分发（双击 `start-web-updates.cmd`，配置在 `scripts/nginx-web-updates.conf`；没有 Nginx 时自动下载便携版到 `.runtime/nginx-bin`）；`yarn web:package` 签名、`yarn web:deploy` 发布到静态目录，HTTPS 对象存储另用 `yarn web:publish`。主窗口首屏后自动检查，也可在「设置 → 版本信息」手动检查；从托盘完全退出并重启后才试用新版。

一键脚本（推荐）：`powershell -ExecutionPolicy Bypass -File scripts\setup-windows-tauri-env.ps1`，加 `-Build` 参数装完直接打包。大件默认装 `D:\RustTools`（`-ToolDir` 可改），C 盘仅留 Windows SDK 约 2-3GB。手动步骤如下：

Windows 任务栏保留原主图标。未读私聊、普通群消息或免打扰群提及会点亮红点；免打扰群的普通消息只在应用内提示。验收时最小化客户端，从另一账号发消息并确认红点出现，再确认读完或退出登录后红点消失。打开消息管理器后，主窗口红点不应被覆盖。

Windows 客户端运行时在系统托盘显示 NovaRTC 图标；如果没有显示在任务栏角落，请查看 `^` 折叠区。左键或右键菜单的「打开 NovaRTC」恢复同一个主窗口；「退出 NovaRTC」结束应用。

- **未读提示**：托盘复用任务栏的未读统计，有未读时显示红点。主窗口未聚焦时，符合通知规则的实时新消息触发一轮约 2.4 秒的闪烁；闪完保留红点，未读清零或登出后清除。历史同步不触发闪烁。
- **关闭到托盘**：Windows 默认开启，可在「设置 → 通用设置」关闭；已保存的设置优先。仅影响主窗口标题栏的关闭按钮（×）。开启后隐藏窗口但保持登录和聊天连接。若托盘不可用，按普通关闭处理。Alt+F4 和子窗口不受影响。
- **验收**：确认「关闭到托盘」已开启，点 × 隐藏窗口，用另一账号发送私聊、普通群消息和免打扰群提及，观察短暂闪烁和红点；免打扰群普通消息不闪。左键恢复并读完消息确认红点消失，再用托盘菜单退出，确认进程结束。另验证关闭开关后的 × 恢复普通关闭。

Windows 打包步骤（国内镜像）：

```bash
# 1. 安装 Rust：https://rsproxy.cn 下载 rustup-init.exe，安装前设置环境变量
#    RUSTUP_DIST_SERVER=https://rsproxy.cn
#    RUSTUP_UPDATE_ROOT=https://rsproxy.cn/rustup
# 2. crates 镜像：~/.cargo/config.toml 写入
#    [source.crates-io]
#    replace-with = 'rsproxy-sparse'
#    [source.rsproxy-sparse]
#    registry = "sparse+https://rsproxy.cn/index/"
# 3. 前端依赖（npmmirror）
yarn install --registry=https://registry.npmmirror.com
# 4. 打包 NSIS 安装包（产物在 src-tauri/target/release/bundle/nsis/）
yarn tauri build
# 开发联调用：yarn tauri dev
```

前置条件：Visual Studio「使用 C++ 的桌面开发」工作负载（MSVC 构建工具）；WebView2 运行时（Win10/11 一般自带，安装包也会引导安装）。

后端协议变更后重新生成 protobuf 静态模块：

```bash
# 先同步 NovaRTC/novartc-server/src/main/proto/ChatMessage.proto 到 src/im/proto/
yarn proto
```

## 与 NovaRTC 后端的对接

| 能力 | 接口 | 状态 |
| --- | --- | --- |
| 登录 / 注册 / 登出 | `POST /api/login`、`/api/register`、`/api/logout` | ✅ |
| 会话列表 | `POST /api/chat/list` | ✅ |
| 历史消息（游标分页，查询时标记已读） | `POST /api/chat/history` | ✅ |
| 断线补偿（只读历史快照） | `POST /api/chat/history/snapshot` | ✅，需新版后端 |
| 标记已读 / 撤回 | `POST /api/chat/read`、`/api/chat/recall` | ✅ |
| 文件上传 / 修改头像 | `POST /api/file/upload`、`/api/user/update-avatar` | ✅ |
| 联系人列表 / 发起单聊 | `POST /api/contact/list`、`/api/contact/start` | ✅ |
| 好友申请（发送/列表/同意/拒绝/撤销，含实时推送） | `POST /api/contact/request/*` | ✅ |
| 实时消息（文本/图片/图文/视频/语音/文件）、在线状态、好友通知 | `ws://:9688/ws` Protobuf：首帧 AUTH → 收发 | ✅ |

Web 端语音消息通过选择 MP3 文件发送，Tauri 桌面端支持录音。发送确认超时或断线时结果可能未知，不会自动重发；目前普通消息尚无端到端幂等重试保障。

会话置顶按账号保存在当前客户端，不跨设备同步。会话免打扰由服务端按账号保存；免打扰群的普通未读显示圆点，仅提及自己的未读消息显示数字。

### 功能待补清单（前端入口保留，点击提示）

- 消息：单条删除、消息管理器批量删除
- 文件：文件中心
- 群组：建群、成员管理、群公告、群禁言、转让/解散
- 账号：修改资料/密码、忘记密码、扫码/验证码登录
- 音视频通话（后端无信令）
- 后台管理（NovaRTC 为独立 /admin 体系，暂未对接）

## 验证情况

- 构建和联调结果应以当前版本实际执行结果为准；桌面 exe 打包需 Windows 原生环境。
- 建议联调：登录 → 会话列表 → WS 认证 → 单聊实时收发 → 历史消息 → 已读回执 → 断线重连与消息补偿。
