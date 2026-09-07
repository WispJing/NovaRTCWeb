---
name: animal-island-vue
description: 在 NovaRTCWeb 中使用 animal-island-vue，或按其设计语言开发缺失的 Ai* 基础组件时使用。适用于组件、页面和交互改动；不用于生成独立 HTML 演示页。
---

# NovaRTCWeb 的 animal-island-vue Skill

本 Skill 只适用于 `NovaRTCWeb/`。它把动物森友会风格落到现有 Vue 3 + Vite 应用中；以仓库代码和已安装的 `animal-island-vue` 版本为准，不复刻通用演示页面的工作流。

## 先确认事实，再实现

1. 阅读任务涉及的组件和相邻实现，优先复用现有模式。
2. 需要使用库组件时，从 `animal-island-vue` 直接导入；可用导出和 props 以 `node_modules/animal-island-vue/dist/types/index.d.ts` 为准。
3. 组件库的全局样式已在 `src/main.js` 导入。不要改为 CDN、不要生成独立 `index.html`、不要内联重写整套组件库。
4. 遇到组件库没有的能力，再在 `src/components/animal/` 创建或扩展 `Ai*` 组件。先参考最接近的现有 `AiAvatar`、`AiBadge`、`AiEmpty`、`AiContextMenu` 与 `AiAttachmentPreview`。

直接根据任务和现有代码作出普通实现决定。只有产品行为无法从需求、相邻代码或后端能力判断，或变更涉及安全边界时，才请求澄清。

## 实现约定

- 使用 Vue 单文件组件、`<script setup>`、JavaScript ESM、4 空格缩进、单引号和分号；不引入 TypeScript、JSX 或 React 模式。
- 已有库组件能覆盖需求时直接使用，避免重复实现 Button、Input、Modal、Tabs、Form、Tooltip、Notification 等。
- 自研基础组件使用 `Ai` 前缀，放在 `src/components/animal/`；文件顶部用中文说明职责和关键交互，行内注释只解释原因。
- 使用 `src/styles/animal-tokens.less` 的 CSS 变量和既有 Less mixin。颜色、圆角和阴影遵从其 token；不要引入新的主题色或冷灰、纯黑、冷蓝焦点环。
- 保持暖色羊皮纸背景、暖棕文本、圆润边角和克制的动效。主操作可用现有库组件的立体效果；卡片和普通控件不要堆叠夸张阴影。
- 交互控件应保留键盘可达性、禁用态、焦点态和加载态。Teleport、全局事件或计时器必须在组件卸载时正确清理。
- 用户可见提示统一使用 `Notification`，位置为 `topRight`。
- 不能把尚未由后端提供的功能伪装成可用功能；沿用 `pendingFeature()` 的入口策略。

## 组件库缺项的开发步骤

1. 确认库的当前导出中没有等价组件，且仓库内没有可复用的 `Ai*` 组件。
2. 明确组件最小 props、emits、slot 和 `defineExpose` 接口，只暴露调用方确实需要的能力。
3. 以现有组件的 BEM 类名和 scoped Less 写法实现，优先使用 token；避免为一次性页面需求创建泛化组件。
4. 在使用点接入并覆盖空态、失败态或禁用态等相关边界。

## 验证

- 代码改动默认运行 `yarn build`。
- 只有涉及 Tauri 配置或桌面端差异时运行 `yarn build:tauri`。
- 涉及 REST、WebSocket 或交互行为时，在后端可用的情况下按受影响路径联调；环境不可用时完成独立检查并说明未验证范围。

## 禁止事项

- 不要要求用户先指定页面类型，也不要因普通实现选择而中断任务。
- 不要输出或维护供双击预览的单文件 HTML、CDN Vue 脚本、手写的库组件镜像或通用提示词模板。
- 不要依据旧版清单假定 DatePicker、TimePicker、Image、Wallet 等组件已经可用；先检查当前安装版本的类型声明。
- 不要手改由其他工具生成的协议文件，或因视觉工作放宽 Tauri CSP 与 capabilities。
