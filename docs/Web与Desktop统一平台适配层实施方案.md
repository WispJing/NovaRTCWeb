# Web 与 Desktop 统一平台适配层实施方案

> **状态：待实施** · **范围：NovaRTCWeb（Vue 3 + JavaScript + Tauri 2）**
>
> 目标：让业务代码描述“要完成什么”，由平台适配器决定“如何完成”。保留现有双端交互、后端协议和原生权限边界，不拆分前端项目。

## 一、为什么要改

Web 与 Desktop 已共用 Vue 页面、Pinia、REST 和 IM 协议。重复维护的主要来源是平台判断、原生调用和异步资源清理散落在业务代码里。例如，给语音消息增加一种获取方式，当前需要在聊天编辑器里同时处理插件、文件路径、录音状态和发送流程。

| 现有位置 | 需要移入平台层的职责 | 仍留在业务层的职责 |
| --- | --- | --- |
| [运行环境判断](../src/utils/platform.js)、[应用入口](../src/main.js) | 识别宿主、选择适配器、识别窗口角色 | 根据角色挂载 Vue 根组件 |
| [应用根组件](../src/App.vue)、[设置抽屉](../src/components/chat/SettingDrawer.vue) | 托盘隐藏与恢复、任务栏角标、原生事件 | 关闭偏好、未读数计算、闪烁条件、错误提示 |
| [聊天主页](../src/views/Home.vue)、[窗口标题栏](../src/components/common/WindowTitleBar.vue) | 窗口最小化、最大化、关闭和状态订阅 | 标题栏渲染、Web 布局切换、设置同步 |
| [聊天编辑器](../src/components/chat/ChatEditor.vue)、[截图授权协调器](../src/utils/screenshot.js) | 录音插件、临时文件读取、截图命令与事件、原始字节转换 | 录音计时、试听、草稿、会话有效性、上传和发送 |
| [消息管理窗口桥接](../src/utils/messageManagerWindow.js) | 创建及关闭子窗、跨窗通信 | 固定会话、查询历史、校验定位请求、处理撤回 |
| [聊天 Store](../src/stores/chat.js)、[消息缓存](../src/im/messageCache.js) | 解析连接地址、访问 SQLite | WS 生命周期、历史分页、同步水位、已读与撤回合并 |

**本期不做**：新增 Web 录音或截图、引入 IndexedDB、开发移动端、重写 Rust 命令、调整消息协议。两端已经共用的代码只保留一份，例如 [Blob 下载](../src/utils/download.js)，不为目录对称复制实现。

## 二、目标架构

```text
Vue 页面 / 组件 ──→ composables（交互与资源生命周期）
                         │
Pinia / IM（业务规则）───┴──→ platform（统一能力接口）
                                 ├── shared：可复用的浏览器能力
                                 ├── web：浏览器差异实现
                                 └── desktop：Tauri API / 插件 / Rust IPC
```

- **业务层**只使用能力接口，不直接判断 Tauri 或 Windows。上传、发送、登录、已读判定等业务规则不进入适配器。
- **平台层**不依赖 Vue 组件、Pinia、路由或业务 API。不弹通知，不持有登录令牌，不向上层暴露通用 `invoke(command, args)`、窗口句柄或录音临时路径。
- **原生层**继续负责命令授权、文件访问范围与窗口隔离。前端能力标记只用于选择交互，不能替代 Tauri 权限校验。

建议目录（按迁移阶段创建，不预建空模块）：

```text
src/
├── platform/
│   ├── index.js                  # 初始化与获取当前 WebView 的适配器
│   ├── runtime.js                # 宿主、系统、窗口角色、连接地址
│   ├── errors.js                 # 统一错误类别与原始原因
│   ├── shared/                   # 共用的剪贴板、文件能力
│   ├── web/
│   │   ├── index.js              # 组合 Web 能力
│   │   └── audio.js              # 选择 MP3、读取时长
│   └── desktop/
│       ├── index.js              # 按系统及窗口角色组合能力
│       ├── window.js             # 窗口控制、状态订阅
│       ├── tray.js / taskbar.js  # 托盘、任务栏
│       ├── audio.js              # 录音、读取 WAV
│       ├── screenshot.js         # 截图授权、事件和原始字节 IPC
│       ├── messageWindow.js      # 消息管理窗口通信
│       └── messageCache.js       # SQLite 读写
└── composables/
    ├── useWindowState.js         # 最大化状态和布局设置同步
    ├── useVoiceMessage.js        # 计时、试听、取消和释放
    └── useScreenshot.js          # 草稿上下文、快捷键可用条件
```

## 三、初始化与能力选择

### 1. 每个 WebView 初始化一次

在 `bootstrap()` 中先完成平台初始化，再加载对应页面。采用显式初始化和同步取用的方式，组件与 Pinia action 共用同一实例，不要求在 Vue 组件外调用 `inject()`。

```javascript
// src/platform/index.js（接口示意，尚未实现）
import { detectRuntime } from './runtime.js';

let instance;
let initializing;

async function loadPlatform() {
    const runtime = detectRuntime();
    const adapter = runtime.host === 'tauri-desktop'
        ? await import('./desktop/index.js')
        : await import('./web/index.js');
    instance = await adapter.createAdapter(runtime);
    return instance;
}

export function initPlatform() {
    initializing ??= loadPlatform();
    return initializing;
}

export function getPlatform() {
    if (!instance) throw new Error('平台尚未初始化');
    return instance;
}
```

- `runtime.js` 是唯一读取 `__TAURI_INTERNALS__` 的位置。宿主、操作系统与页面布局分开判断；Tauri Android 也有原生桥，不能将“存在原生桥”永久等同于“支持桌面窗口”。本期只启用 Web 与已支持的桌面目标。
- 主窗口挂载 Pinia、路由和聊天连接。截图覆盖层与消息管理子窗继续使用独立 Vue 根节点，只获取各自所需接口，不初始化主窗口 Store、登录态、托盘或第二条 WS 连接。
- 桌面端结合原生窗口身份校验角色及参数，保留消息管理 `sessionId` 格式检查。浏览器 URL 参数不得单独触发桌面子窗逻辑。桌面适配器加载失败需明确报错，不静默切回 Web 导致无边框窗口失去控制。
- 将 `resolveWsUrl()` 的环境差异移至平台配置，保留显式 `VITE_WS_URL` 覆盖、开发及桌面直连、生产 Web 同源 `/ws` 与 HTTPS 对应 `wss` 的现有行为。协议、认证和重连仍由 IM 层管理。

### 2. 按能力而非平台名称选择交互

下表描述**主窗口**的目标接口。能力由实际可用的适配器模块生成，不在多个页面分别维护布尔值。能力存在不等于用户已授权，执行时仍需处理权限拒绝或设备故障。

| 能力标记 | Web | Desktop | 统一接口示例 |
| --- | --- | --- | --- |
| `nativeWindow` | 页面布局切换 | 自绘标题栏 | `window.minimize()`、`toggleMaximize()`、`close()`、`onMaximizedChange(fn)` |
| `tray` | 不显示相关设置 | Windows 托盘 | `tray.hideMain()`、`onRestore(fn)`、`setUnread({ hasUnread, flash })` |
| `taskbar` | 不调用 | Windows 任务栏 | `taskbar.setUnread(hasUnread)` |
| `screenshot` | 保留入口，提示仅桌面支持 | xcap 截图及全局快捷键 | `screenshot.setContext(owner, context)`、`start()`、`onResult(fn)` |
| `recording` | 选择 MP3 | 原生录制 WAV | `audio.pick()` 或 `audio.start()`、`stop()`、`cancel()` |
| `standaloneMessageWindow` | 页内弹窗 | 独立窗口 | `messageWindow.open(sessionId)`、`publish()`、`close()` |
| `localMessageCache` | 在线历史 | 主窗口 SQLite | `messageCache.open(owner)` 返回按账号隔离的存储实例 |
| `clipboardWrite` | 浏览器允许时可用 | 优先复用浏览器接口 | `clipboard.writeText(text)` |

示例：编辑器只决定是否提示和何时截图，不知道 Rust 命令名。下例省略忙碌、授权同步和过期检查，完整约束见下一节。

```javascript
const platform = getPlatform();

async function screenshotTool() {
    if (!platform.capabilities.screenshot) {
        pendingFeature('截图（仅桌面端支持）');
        return;
    }
    await platform.screenshot.start();
}
```

### 3. 统一返回值、取消和错误

- 录音与选取音频成功均返回 `{ file: File, duration: number }`，时长单位为秒。用户取消选择返回 `null`，不弹错误、不上传。截图通过事件返回 `{ context, file }`，不把文件路径或 IPC 字节交给组件。
- 订阅接口统一返回 `Promise<unsubscribe>`。调用方在卸载时释放；若注册完成时组件已卸载，立即反注册。部分注册失败时也要释放已注册的监听。
- 操作失败按 `UNSUPPORTED`、`PERMISSION_DENIED`、`BUSY`、`UNAVAILABLE`、`IO_ERROR` 等类别返回错误，保留原始原因供排查。业务层决定提示或降级，禁止把操作失败伪装成成功；日志不输出凭据或消息正文。

## 四、迁移时必须保留的行为

### 窗口、托盘与任务栏

1. 标题栏与主页共享最大化状态来源，首次订阅即同步当前值，避免两个组件分别注册原生缩放监听。Web 的布局开关仍只更新页面设置。
2. 仅当设置开启、恢复监听就绪且托盘可用时才隐藏主窗。原生命令明确返回托盘未初始化时沿用普通关闭；调用抛错时恢复隐藏标记、保留窗口并提示，避免用户找不回窗口。
3. 未读数与是否闪烁由业务层计算。保留串行更新和过期状态丢弃逻辑，恢复托盘后同步可见性，登出后清除角标。隐藏期间不能误判消息已读。

### 语音与截图

1. Web 仍选择并校验 MP3 后发送；Desktop 仍录制最长 60 秒的 WAV、试听后确认发送。共享上传和发消息逻辑，不把两端强制改为同一种交互。
2. 录音插件、临时目录与文件读取只在桌面适配器内使用。取消、切换会话、登出或卸载时停止录音并清理计时器和预览 URL；异步操作完成后重新校验账号与草稿版本。
3. 按钮和全局快捷键共用截图结果订阅。保留 `owner + context` 的串行授权切换，旧编辑器释放时不得撤销新编辑器的授权。启动截图前等待授权同步，禁止重复启动。
4. 截图结果继续通过原始字节 IPC 一次取回。读取前后均校验上下文，过期结果丢弃。有效图片只加入当前草稿，不落盘、不自动上传，不改变图文合并发送行为。

### 消息管理与缓存

1. Web 保留页内消息管理器。Desktop 子窗通过受限接口请求分页和定位，由主窗固定会话、校验登录状态与已下发的消息范围。子窗不接收令牌，不允许自行指定任意会话。定位旧消息不等于整段会话已读。
2. 从 `MessageCache.run()` 开始抽离 `message_cache` IPC。存储实例提供 `page`、`save`、`heads`、`markRead`、`recall`、`remove`、`close` 等方法，保留按后端地址和用户 ID 隔离的缓存键，不改变已有数据格式。
3. 历史分页、顺序校验、增量补齐、撤回合并、同步水位和失效检查继续在 IM 层实现。只缓存服务端确认的数据，不持久化令牌、待发消息或附件字节。
4. Web 未启用本地缓存时沿用在线查询。Desktop 存储异常时本次登录降级在线查询；仅在符合现有离线条件的传输失败时显示本地历史。权限拒绝、业务失败和无效响应不能视为离线成功。

## 五、分阶段实施

每阶段单独提交，迁移一个能力后再移除其旧调用。旧入口若需暂时保留，只转发到新实现，禁止并行注册两套原生监听或双写缓存。

| 阶段 | 改动范围 | 完成标准 | 风险 |
| --- | --- | --- | --- |
| 1. 平台入口 | 运行环境、初始化、能力组合、窗口角色、WS 地址 | 三种窗口各自启动；Web 不加载桌面插件；连接目标不变 | 低 |
| 2. 窗口集成 | 标题栏、主页、系统托盘、任务栏、设置 | 组件不再直接访问窗口 API；关闭、恢复和未读提示正常 | 低 |
| 3. 编辑器能力 | 剪贴板、语音、截图、共用文件操作 | 编辑器不依赖原生插件；切换会话不串图、不串音频 | 中 |
| 4. 消息管理 | 主子窗口通信、会话关闭与监听清理 | Web 弹窗和桌面独立窗口均可分页、定位；登出后旧请求失效 | 中 |
| 5. 本地缓存 | SQLite 存储接口与 IM 同步逻辑分离 | 旧缓存可读；缓存故障可降级；不同账号数据隔离 | 高 |
| 6. 收尾 | 移除旧环境判断及无用转发，更新开发约定 | 平台依赖只出现在约定目录，无重复实现或空适配器 | 低 |

**首批建议只做阶段 1 和 2。** 先验证初始化、能力选择与事件释放是否适用于主窗和子窗，再迁移涉及草稿或持久化状态的能力。若某阶段出现回归，回退该阶段的调用入口与实现，不清空用户缓存、不扩大原生权限。

## 六、手工验收清单

以下为实施后的验收步骤，尚未执行。按阶段覆盖相关场景，最后在浏览器和 Windows Tauri 客户端各完成一次完整聊天回归。

- [ ] **双端基础链路**：登录 → 加载会话 → WS 认证 → 实时收发 → 翻页 → 已读回执 → 重连 → 退出登录。核对生产 Web 同源地址与桌面配置地址。
- [ ] **Web**：切换页面布局；复制消息；选择或取消 MP3；点击截图收到仅桌面支持的提示；打开页内消息管理器并定位历史。确认浏览器没有发起 Tauri IPC。
- [ ] **Desktop 窗口**：最小化、最大化、还原、关闭到托盘、从托盘恢复；接收新消息后检查闪烁及角标，读完或登出后清除；托盘不可用时不遗失主窗。
- [ ] **Desktop 媒体**：录音、拒绝麦克风权限、取消、试听、确认发送；分别通过按钮和 `Ctrl+Alt+A` 截图，取消后无草稿，确认后只加入草稿，发送前无上传。
- [ ] **异步与隔离**：截图或录音期间切换会话、退出登录并换账号；反复进入聊天页。旧结果不进入新草稿，快捷键只触发一次，子窗不建立额外聊天连接。
- [ ] **历史与缓存**：对已有缓存进行前后翻页、断网查看、重连补齐、消息撤回、切换账号；模拟缓存不可用时可在线查询，服务端拒绝访问时不展示旧缓存作为成功结果。

## 七、后续开发约定

- `src/` 下的 `@tauri-apps/*`、`tauri-plugin-*`、原生命令名与事件桥接只出现在 `platform/desktop/`；宿主探测只出现在 `platform/runtime.js`。
- 新需求先判断是否存在真实平台差异。没有差异就复用现有实现；存在差异再增加最小能力接口、支持范围、失败行为和手工验收场景。
- 不因适配层重构放宽 CSP、窗口 capability 或文件系统范围。增加桌面能力时，逐项核对调用窗口与原生权限。
- 后续接入 Android 时，参考[移动端 app 页面开发计划](./移动端app页面开发计划.md)，新增移动端适配器并显式声明支持的能力，不继承桌面托盘、窗口或 SQLite 权限。
