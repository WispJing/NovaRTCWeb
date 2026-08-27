# 移动端 app 页面开发计划

> **状态：待开发**
> 本文档为 NovaRTCWeb 移动端（手机屏幕）IM 界面的完整开发计划，已与需求方确认关键决策，后续按本计划实施。
> **打包目标**：页面开发完成后，使用 Tauri 2 打包 **Android APP**（适配项见四-5，验证见六）。iOS 需 macOS + Xcode 构建环境，本期不覆盖。
> **推送路线**：离线消息通知采用极光推送（JPush）聚合方案（二期，见第五章）；不做前台服务保活。

## 一、需求概述

在 `NovaRTCWeb` 前端新增 `src/views/app/` 文件夹，实现一套适配手机屏幕的完整 IM 界面（登录 / 注册 / 会话列表 / 聊天 / 联系人 / 好友申请 / 我的），视觉遵循 animal-island-vue Skill 规范（`~/.kimi-code/skills/animal-island-vue/SKILL.md`），复用现有 Pinia store、API 与 `src/components/animal` 自定义组件。路由按手机 UA 自动跳转，桌面端行为不受影响。

页面完成后经 Tauri 2 的 `tauri android` 能力打包为 Android APP；因 Android WebView 的 UA 含 `Android`，UA 分流会天然进入 `/app` 界面，无需额外适配。

## 二、已确认决策

| 决策项 | 结论 |
|---|---|
| 文件夹位置 | `src/views/app/`（与现有 views 平级） |
| 访问入口 | 路由守卫检测手机 UA 自动跳转，支持「切换到桌面版」覆盖标记 |
| 页面范围 | 完整 IM 套件：登录、注册、会话列表、聊天、联系人、好友申请、我的 + 底部 TabBar |
| 组件策略 | `animal-island-vue` npm 库已有组件（Button/Input/Form/Modal/Notification/Checkbox 等）直接 import；库没有的移动端组件（TabBar、NavBar、列表 Cell）按 Skill 规范在 `src/components/animal/` 以 `Ai*` 前缀自研，与现有 `AiAvatar`/`AiBadge`/`AiEmpty` 保持一致 |
| 打包目标 | Tauri 2 Android APP（APK）；iOS 需 macOS 构建机，不在本期范围 |
| 应用标识 | 已确定（已改）：`tauri.conf.json` 的 identifier 为 `io.github.xiaotang.novartc.web`（Windows 桌面），Android APP 包名 `io.github.xiaotang.novartc.app` 由 `src-tauri/tauri.android.conf.json` 覆盖；Android 包名由合并后的 identifier 派生 |
| 移动端后端地址 | 新增 `.env.mobile`（真实可达的后端地址），以 `--mode mobile` 构建，不复用 `.env.tauri` 的 localhost |
| 后台保活策略 | 断线重连增强：回前台自愈重连 + 消息补偿（四-6）；不做 Android 前台服务/后台任务（IM 无后台长驻需求，审核与功耗风险高） |
| 推送方案 | 极光推送（JPush），聚合国内厂商通道，不走 FCM/Firebase；作为二期实施（见第五章） |

## 三、现状要点（已核实）

- 技术栈：Vue 3 + Vite + Pinia + vue-router（hash 模式）+ less，`@` 别名指向 `src`
- 桌面页面：`views/Home.vue` 三栏聊天、`Login.vue`、`Register.vue`、`Manage.vue`
- 可复用逻辑：
  - `stores/user.js`：`login / register / logout / forceLogout`
  - `stores/chat.js`：`connectWs()`（内部已调 `contactStore.setMyUserId`）、`fetchChats / openChat / openChatWithContact / sendText / loadOlder / markRead / reset`，getter `conversations / currentChat / currentMessages / unreadTotal`，以及 `wsStatus / historyLoading / cursors`
  - `stores/contact.js`：`fetchContacts / fetchFriendRequests / sendRequest / handleRequest`，getter `pendingCount`
- 可复用组件：`MessageBubble.vue`（props：`message / myId / showName`）、`EmojiPicker.vue`、`AiAvatar / AiBadge / AiEmpty`、`SettingDrawer.vue`（v-model:open）、`utils/time.js formatChatTime`、`utils/pending.js`
- npm 库 `animal-island-vue` 不含：底部 TabBar、移动端顶部 NavBar、通用列表 Cell —— 需自研
- 设计 token 已就位：`styles/animal-tokens.less`（全局注入），less mixin `.ellipsis()` 全局注入
- **Tauri 移动端就绪情况（2026-08-27 核实）**：
  - `tauri 2.11.5` + `@tauri-apps/cli 2.11.4`，官方支持 Android（`tauri android init / dev / build`）
  - `src-tauri/src/lib.rs` 已带 `#[cfg_attr(mobile, tauri::mobile_entry_point)]`；`Cargo.toml` crate-type 含 `staticlib`/`cdylib`，满足移动端要求
  - Rust 侧无自定义 command、无桌面专属插件，移动端移植改动近零
  - `bundle.targets: ["nsis"]` 仅影响桌面打包，移动端走 gradle，无需修改
  - hash 路由、localStorage、Protobuf 二进制 WS 帧、页内 `Notification` 在 Android WebView 均正常工作

## 四、实施计划

### 1. 通用移动端组件（`src/components/animal/`，按 Skill 规范开发）

- **`AiNavBar.vue`** — 顶部导航栏
  - props：`title`；slots：`left`（默认渲染返回箭头 ←）、`right`
  - emit：`back`；高度 48px，底部 2px `var(--border)`，背景 `var(--bg-content)`，标题 16px 800 `var(--text)`
- **`AiTabBar.vue`** — 底部标签栏
  - props：`items`（`[{ key, label, icon, badge }]`）、`active`
  - emit：`select(key)`；顶部 3px `var(--border-strong)` 边框，激活项 `var(--primary)`，未读角标复用 `AiBadge`
  - 底部 `padding-bottom: env(safe-area-inset-bottom)` 适配 iPhone 安全区
- **`AiCell.vue`** — 通用列表行
  - slots：`icon`（头像/图标）、默认（标题区）、`right`（箭头/角标/按钮）
  - props：`title`、`desc`；emit：`click`；行高 ≥ 52px 保证触摸目标，标题 14px 700 `var(--text)`、desc 12px `var(--text-secondary)` 单行省略

### 2. 移动端页面（`src/views/app/`）

- **`Login.vue`** — 移动端登录页
  - 逻辑与桌面 `views/Login.vue` 一致：`useForm` + RULES + `userStore.login`，记住账号（`getLoginAccount`）
  - 布局：波点背景（`#a8ded2` radial-gradient 同桌面）、卡片宽 `min(360px, 92vw)`、底部草地装饰；注册链接指向 `/app/register`；成功后 `router.push('/app')`
- **`Register.vue`** — 移动端注册页
  - 表单字段/校验规则照抄桌面 `views/Register.vue`（userNum / username / email / password / confirm），单列排布；成功后跳 `/app/login`
- **`Layout.vue`** — TabBar 外壳（父路由组件）
  - `onMounted`：`chatStore.connectWs()` + `fetchChats / fetchContacts / fetchFriendRequests`（对齐桌面 Home.vue）
  - 结构：`<router-view>` + 底部 `AiTabBar`（消息/联系人/我的，消息带 `unreadTotal`、联系人带 `pendingCount`）
- **`Messages.vue`** — 消息（会话列表）页
  - 顶部标题 + 搜索 `Input`；全宽会话项复用 `AiAvatar`（online 状态）/`AiBadge`/`formatChatTime`，展示最近消息与群标签
  - 点击 → `router.push('/app/chat/' + chatId)`；WS 断连黄色横幅；空态 `AiEmpty`
- **`Chat.vue`** — 聊天页（无 TabBar，全屏）
  - 路由 `/app/chat/:chatId`；`watch` 路由参数执行 `chatStore.openChat(chatId)`
  - 顶部 `AiNavBar`：返回 `/app`、标题 `currentChat.title`、副标题在线状态/群成员数
  - 消息区复用 `MessageBubble`（`myId = userStore.userId`，群聊 `showName`），滚动到底、顶部「加载更早消息」按钮 → `chatStore.loadOlder`（读 `cursors` hasMore）
  - 底部输入栏：自动增高 `<textarea>` + 表情开关（复用 `EmojiPicker`）+ 发送 `Button`；回车直接发送；`disabled` 绑定 `!chatStore.wsStatus`
- **`Contacts.vue`** — 联系人页
  - 顶部功能行：「新的朋友」`AiCell`（`pendingCount` 角标 → `/app/friend-requests`）、「添加好友」按钮（`Modal` 输入 userNum + 留言 → `contactStore.sendRequest`）
  - 联系人列表 `AiCell` + `AiAvatar`（online 状态点），点击 → `chatStore.openChatWithContact(userId)` 后跳 `/app/chat/:chatId`
- **`FriendRequests.vue`** — 好友申请页
  - `AiNavBar` 返回；申请列表（方向/状态文案 + 时间），PENDING 且收到的申请显示「接受 / 拒绝」按钮 → `contactStore.handleRequest(id, 'ACCEPTED' | 'REJECTED')`
- **`Mine.vue`** — 我的页
  - 用户信息卡：`AiAvatar` + username + userNum
  - 功能项：设置（复用 `SettingDrawer` v-model:open）、切换到桌面版（写 `forceDesktop` 标记 → `router.push('/')`）、退出登录（`Modal` 确认 → `userStore.logout()` + `chatStore.reset()` → `/app/login`）

### 3. 工具与路由改造

- **新增 `src/utils/device.js`**
  - `isMobileUA()`：`/Android|iPhone|iPad|iPod|Mobile|HarmonyOS/i.test(navigator.userAgent)`
  - `isForceDesktop()` / `setForceDesktop(flag)`：sessionStorage 标记（键 `novartc-force-desktop`），供「切换到桌面版」使用
- **修改 `src/router/index.js`**
  - 新增路由（懒加载 + `meta.title`）：`/app/login`、`/app/register`（public）；`/app` → `Layout.vue` 子路由：`''`（Messages）、`contacts`、`mine`；`/app/chat/:chatId`（Chat）；`/app/friend-requests`；均置于 `/:pathMatch(.*)*` 通配之前
  - `beforeEach` 在现有 token 守卫之后追加设备分流：
    - 手机 UA 且非强制桌面：`/` → `/app`、`/login` → `/app/login`、`/register` → `/app/register`
    - 桌面或强制桌面：`/app/login` → `/login`、`/app/register` → `/register`、其余 `/app*` → `/`
    - `/manage`、`/404` 不参与分流
- **修改 `src/App.vue`**（打包 Android APP 必需）
  - 现有 `isTauri`（`window.__TAURI_INTERNALS__`）判断在移动端 Tauri 运行时同样为真，会在手机界面上错误渲染 `WindowTitleBar`；改为 `isTauri && !isMobileUA()`（复用 `utils/device.js`），移动端不渲染桌面标题栏
- **修改 `index.html`**：viewport 增加 `viewport-fit=cover`（配合安全区适配）

### 4. 样式规范（遵循 Skill）

- 颜色/圆角/阴影只用 `animal-tokens.less` token；字体 Nunito / Noto Sans SC；2-3px 描边 + 硬阴影 + emoji 图标的动森风格，与现有页面一致
- 页面容器 `height: 100%` + `height: 100dvh` 双声明（iOS 地址栏收缩场景）
- TabBar、聊天输入栏预留 `env(safe-area-inset-bottom)`
- 不引入任何新依赖（限本期；二期的极光推送原生依赖为专项引入，见第五章）

### 5. Android 打包适配（Tauri 2）

前置环境：安装 Rust 工具链 + Android Studio/SDK/NDK，并添加 Rust Android 目标（`rustup target add aarch64-linux-android armv7-linux-android x86_64-linux-android i686-linux-android`）。当前开发机（Linux/WSL）未装 Rust，可参考 `scripts/setup-windows-tauri-env.ps1` 的思路扩展安装。

1. **标识**（已完成）：`tauri.conf.json` 的 `identifier` 为 `io.github.xiaotang.novartc.web`（Windows exe），Android 包名 `io.github.xiaotang.novartc.app` 由 `src-tauri/tauri.android.conf.json` 覆盖；`tauri android init` 时按合并后的 identifier 派生 Android 工程包名，无需再改
2. **环境变量**：新增 `.env.mobile`，`VITE_API_BASE` / `VITE_WS_URL` 指向真实可达的后端（局域网 IP 或公网域名）——真机上 `localhost` 指手机自身，不能复用 `.env.tauri`；`package.json` 新增脚本 `"build:mobile": "vite build --mode mobile"`
3. **构建命令**：`yarn tauri android build --config '{"build":{"beforeBuildCommand":"yarn build:mobile"}}'`（覆盖 `tauri.conf.json` 中面向桌面的 `yarn build:tauri`，不影响 NSIS 打包）；开发联调用 `yarn tauri android dev`（devUrl 端口由 adb reverse 自动转发，无需改动）
4. **CSP 放行**：`tauri.conf.json` 的 `connect-src`/`img-src` 目前只放行 localhost 的 7000/9688，移动端必须放行真实后端地址，否则请求被静默拦截。优先在 `src-tauri/tauri.android.conf.json`（已创建，现含 identifier 覆盖）中追加 `security.csp`（Tauri 2 平台专属配置，Android 构建时合并，不影响桌面）；若平台配置文件实测不可用，退化为构建时经 `--config` 一并内联覆盖
5. **明文流量**：`tauri android init` 后检查 `gen/android/app/src/main/AndroidManifest.xml` 是否含 `android:usesCleartextTraffic="true"`（开发期走 `http://`/`ws://` 必需），缺失则补；生产环境建议后端启用 HTTPS/WSS 后移除该项（后续接入 iOS 时 ATS 同样限制明文流量）
6. **图标**：`src-tauri/icons/` 目前仅有桌面图标，需准备 ≥1024px 源图执行 `yarn tauri icon <源图>` 生成含 Android 自适应图标的全套图标

### 6. 后台连接保活（断线重连增强，纯前端）

背景：移动端 WebView 切后台即被系统挂起，WebSocket 必然断开。现有重连仅重试 10 次（`src/im/wsClient.js` 退避 `2s*n`、上限 20s），耗尽后 emit `reconnectFailed` 即永久放弃，且 `chat.js` 只提示「请刷新页面重试」——移动端没有刷新手段；回前台的 `onVisibilityChange` 目前只补已读回执，不恢复连接。本节为前台实时收信的兜底，与第五章极光推送不冲突（推送只管离线/杀进程场景）。

- **`src/im/wsClient.js`**：新增「重置重试计数并立即重连」的对外入口（供回前台时调用）；既有退避与次数上限继续用于常规断连
- **`src/stores/chat.js`**：扩展 `onVisibilityChange`——回到前台且 `wsStatus === false`（含 `reconnectFailed` 之后）时调用上述入口自愈重连；`reconnectFailed` 的「请刷新页面重试」提示改为可自愈的弱提示
- **消息补偿**：非首次 `ready`（重连成功）时重拉会话列表（`fetchChats`），当前会话按需拉取历史，补齐断连期间漏掉的消息
- **明确不做**：「进后台主动断开连接」（系统本就会冻结页面，主动关闭收益有限、徒增状态复杂度）；Android 前台服务/后台任务保活（见二节决策）

## 五、推送服务接入方案（极光推送，二期）

定位：APP 前台在线时实时消息仍走 WebSocket；极光推送只负责**离线/杀进程**场景的系统级通知。用户点击通知回到 APP 后，复用现有 `/api/chat/history` 拉取补齐消息，不依赖推送载荷传消息内容。

### 1. 前置条件（实施前需确认）

- 极光开发者账号 + 创建应用（取得 AppKey）；免费额度与付费档位以极光官网为准
- 离线「厂商通道」（杀进程后经华为/小米/OPPO/vivo 系统通道送达）需分别注册各厂商开发者账号，并在极光控制台登记；可逐个补齐，未补齐的机型退回极光自有通道（到达率受限）
- **NovaRTC 后端（独立仓库）配合**：新增设备 registrationId 上报接口；发消息时若收方离线（WS 未连接）则调极光推送 REST API 下发通知。后端就绪前，前端上报动作按项目约定走 `pendingFeature()` 占位，推送链路不做端到端验证

### 2. 本仓库实施步骤

1. **创建本地 Tauri 插件**：`yarn tauri plugin new tauri-plugin-jpush` 脚手架（CLI 不支持则手工创建），置于 `src-tauri/plugins/tauri-plugin-jpush/`，`src-tauri/Cargo.toml` 以 path 依赖引入
2. **插件 android（Kotlin）侧**：Gradle 引入极光 SDK（`cn.jiguang.sdk:jpush` + `jcore`，版本以极光官方文档为准）；初始化调用 `JPushInterface.init`、获取 registrationId；将「收到通知 / 通知点击」事件经 Tauri event 转发前端
3. **注册插件**：`src-tauri/src/lib.rs` 追加 `.plugin(tauri_plugin_jpush::init())`；`capabilities` 增加该插件权限
4. **前端封装**：新增 `src/utils/push.js`——登录后获取 registrationId 并调后端上报接口；监听通知点击事件，跳转对应会话（`/app/chat/:chatId`）并触发历史拉取
5. **厂商通道配置**：各厂商账号到位后，在 `src-tauri/gen/android/app/src/main/AndroidManifest.xml` 填入华为/小米/OPPO/vivo 的 AppId/AppKey meta-data

> 依赖说明：极光插件与 JPush SDK 属二期专项引入的 Android 原生依赖，不违背本期「不引入任何新依赖」约束；本期页面与断线重连增强仍保持零新依赖。

## 六、验证方案

- `cd NovaRTCWeb && yarn build` 构建通过（桌面页面不受影响）；`yarn build:mobile` 构建通过
- `yarn dev` + 浏览器 DevTools 手机模拟（iPhone）：登录 → 会话列表 → 进入聊天收发消息 → 联系人 → 新的朋友 → 我的 → 退出
- 桌面模式访问 `/` 不跳转；桌面访问 `/#/app` 被重定向回桌面版；手机模式访问 `/` 自动进入 `/app`
- Android 联调（`yarn tauri android dev`，模拟器或 USB 真机）：登录 → WS 连接 → 单聊实时收发 → 历史消息，回归路径对齐桌面端。注意：REST 走 vite 代理 `/api`（经 adb reverse，无需改动）；**模拟器** 的 WS 地址需覆盖为 `ws://10.0.2.2:9688/ws`，**真机** 用宿主机局域网 IP（可用 `.env.development.local` 覆盖，本地文件不入库）
- 后台保活：浏览器 visibility 模拟 + Android 真机锁屏/解锁、切后台 10 分钟以上再回前台，WS 自愈重连成功且断连期间消息补齐；重连次数耗尽场景不再要求用户刷新页面
- `yarn tauri android build` 产出可安装 APK（产物位于 `src-tauri/gen/android/app/build/outputs/apk/`）
- （二期）极光推送：极光控制台发测试推送，APP 杀进程状态下可收到；点击通知唤起 APP 并跳转对应会话

## 七、风险与约束

- **后台收信限制**：APP 切后台/锁屏后 WebSocket 被系统断开，期间无法实时收信——由四-6 断线重连增强兜底（回前台自愈并补消息）；离线/杀进程送达依赖第五章极光推送（二期）。二期落地前，后台期间漏实时消息仍属已知约束
- **极光推送合规与成本**：极光 SDK 会采集设备信息，上架应用市场需配套隐私政策并完成合规审查；免费额度有限，正式投放前评估付费档位
- **厂商通道审批**：华为/小米/OPPO/vivo 账号注册与审核周期不可控，厂商通道只能逐个补齐；未补齐前离线推送到达率受限
- **后端依赖**：registrationId 上报接口与离线推送触发在 NovaRTC 后端（独立仓库），后端未实现前推送链路无法端到端验证
- **CSP 同步**：每次修改移动端后端地址，必须同步修改 `tauri.android.conf.json`（或 `--config` 覆盖项），否则请求被 CSP 拦截且无明显报错
- **iOS 打包**：需 macOS + Xcode + Apple 开发者账号，当前环境（Linux/WSL）无法完成，本期仅覆盖 Android；iOS 的 ATS 明文流量限制在接入时另行处理
- **许可证**：animal-island-vue 仅限个人学习/研究/非商业用途，APP 对外分发前需与作者确认（README 已有提示）

## 八、文件清单

| 操作 | 文件 |
|---|---|
| 新增 | `src/components/animal/AiNavBar.vue`、`AiTabBar.vue`、`AiCell.vue` |
| 新增 | `src/views/app/Login.vue`、`Register.vue`、`Layout.vue`、`Messages.vue`、`Chat.vue`、`Contacts.vue`、`FriendRequests.vue`、`Mine.vue` |
| 新增 | `src/utils/device.js` |
| 新增 | `.env.mobile`（移动端后端地址，真实环境值不入库，入库版本用占位/内网地址） |
| 新增（已建） | `src-tauri/tauri.android.conf.json`（现覆盖 Android 包名 identifier；后续 Android 平台 CSP 覆盖追加于此文件） |
| 修改 | `src/router/index.js`、`index.html`、`src/App.vue`（移动端不渲染 `WindowTitleBar`）、`package.json`（`build:mobile` 脚本） |
| 修改 | `src/im/wsClient.js`、`src/stores/chat.js`（后台保活：重连入口、回前台自愈、消息补偿） |
| 修改（已完成） | `src-tauri/tauri.conf.json`（identifier 改为 `io.github.xiaotang.novartc.web`，Android 包名另由 `tauri.android.conf.json` 覆盖） |
| 生成 | `src-tauri/icons/` 全套图标（`yarn tauri icon`，需 ≥1024px 源图） |
| 新增（二期） | `src-tauri/plugins/tauri-plugin-jpush/`（本地 Tauri 插件：Rust + android Kotlin，含极光 SDK 接入） |
| 新增（二期） | `src/utils/push.js`（registrationId 上报、通知点击跳转） |
| 修改（二期） | `src-tauri/Cargo.toml`、`src-tauri/src/lib.rs`、`src-tauri/capabilities/default.json`（插件依赖、注册与权限） |
| 修改（二期） | `src-tauri/gen/android/` Gradle 文件（极光 SDK 依赖）与 `AndroidManifest.xml`（厂商通道 meta-data） |
