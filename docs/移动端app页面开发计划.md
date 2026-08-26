# 移动端 app 页面开发计划

> **状态：待开发**
> 本文档为 NovaRTCWeb 移动端（手机屏幕）IM 界面的完整开发计划，已与需求方确认关键决策，后续按本计划实施。

## 一、需求概述

在 `NovaRTCWeb` 前端新增 `src/views/app/` 文件夹，实现一套适配手机屏幕的完整 IM 界面（登录 / 注册 / 会话列表 / 聊天 / 联系人 / 好友申请 / 我的），视觉遵循 animal-island-vue Skill 规范（`~/.kimi-code/skills/animal-island-vue/SKILL.md`），复用现有 Pinia store、API 与 `src/components/animal` 自定义组件。路由按手机 UA 自动跳转，桌面端行为不受影响。

## 二、已确认决策

| 决策项 | 结论 |
|---|---|
| 文件夹位置 | `src/views/app/`（与现有 views 平级） |
| 访问入口 | 路由守卫检测手机 UA 自动跳转，支持「切换到桌面版」覆盖标记 |
| 页面范围 | 完整 IM 套件：登录、注册、会话列表、聊天、联系人、好友申请、我的 + 底部 TabBar |
| 组件策略 | `animal-island-vue` npm 库已有组件（Button/Input/Form/Modal/Notification/Checkbox 等）直接 import；库没有的移动端组件（TabBar、NavBar、列表 Cell）按 Skill 规范在 `src/components/animal/` 以 `Ai*` 前缀自研，与现有 `AiAvatar`/`AiBadge`/`AiEmpty` 保持一致 |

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
- **修改 `index.html`**：viewport 增加 `viewport-fit=cover`（配合安全区适配）

### 4. 样式规范（遵循 Skill）

- 颜色/圆角/阴影只用 `animal-tokens.less` token；字体 Nunito / Noto Sans SC；2-3px 描边 + 硬阴影 + emoji 图标的动森风格，与现有页面一致
- 页面容器 `height: 100%` + `height: 100dvh` 双声明（iOS 地址栏收缩场景）
- TabBar、聊天输入栏预留 `env(safe-area-inset-bottom)`
- 不引入任何新依赖

## 五、验证方案

- `cd NovaRTCWeb && yarn build` 构建通过
- `yarn dev` + 浏览器 DevTools 手机模拟（iPhone）：登录 → 会话列表 → 进入聊天收发消息 → 联系人 → 新的朋友 → 我的 → 退出
- 桌面模式访问 `/` 不跳转；桌面访问 `/#/app` 被重定向回桌面版；手机模式访问 `/` 自动进入 `/app`

## 六、文件清单

| 操作 | 文件 |
|---|---|
| 新增 | `src/components/animal/AiNavBar.vue`、`AiTabBar.vue`、`AiCell.vue` |
| 新增 | `src/views/app/Login.vue`、`Register.vue`、`Layout.vue`、`Messages.vue`、`Chat.vue`、`Contacts.vue`、`FriendRequests.vue`、`Mine.vue` |
| 新增 | `src/utils/device.js` |
| 修改 | `src/router/index.js`、`index.html` |
