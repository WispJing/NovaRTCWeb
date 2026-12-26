<script setup>
// 主聊天页：三栏布局（左菜单栏 | 会话/联系人列表 | 消息区 | 群右侧面板）

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Notification } from 'animal-island-vue';
import SideMenu from '@/components/chat/SideMenu.vue';
import ConversationList from '@/components/chat/ConversationList.vue';
import ContactPanel from '@/components/chat/ContactPanel.vue';
import FriendRequestPanel from '@/components/chat/FriendRequestPanel.vue';
import ChatHeader from '@/components/chat/ChatHeader.vue';
import MessageList from '@/components/chat/MessageList.vue';
import ChatImageViewer from '@/components/chat/ChatImageViewer.vue';
import ChatEditor from '@/components/chat/ChatEditor.vue';
import GroupPanel from '@/components/chat/GroupManagement.vue';
import SettingDrawer from '@/components/chat/SettingDrawer.vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import AiFriendStatusCard from '@/components/animal/AiFriendStatusCard.vue';
import AppDialog from '@/components/common/AppDialog.vue';
import { useWindowState } from '@/composables/useWindowState.js';
import { useImageViewerWindow } from '@/composables/useImageViewerWindow.js';
import { getPlatform } from '@/platform/index.js';
import { useChatStore } from '@/stores/chat.js';
import { useContactStore } from '@/stores/contact.js';
import { useUserStore } from '@/stores/user.js';
import { useSocialStore } from '@/stores/social.js';
import { socialConfig } from '@/config/social.js';
import { useSettingStore } from '@/stores/setting.js';
import { useMessageManagerWindow } from '@/utils/messageManagerWindow.js';

const { capabilities } = getPlatform();
const router = useRouter();
const chatStore = useChatStore();
const contactStore = useContactStore();
const userStore = useUserStore();
const settingStore = useSettingStore();
const inlineViewer = ref(null);
const {previewImage, momentPreview} = useImageViewerWindow(chatStore, userStore, inlineViewer);
const messageManagerWindow = capabilities.standaloneMessageWindow
    ? useMessageManagerWindow(chatStore, userStore, locateChatMessage)
    : null;

async function openMessageManager(chatId) {
    try {
        await messageManagerWindow?.open(chatId);
    } catch {
        Notification.error({ message: '无法打开消息管理窗口', position: 'topRight' });
    }
}

// 桌面端通过标题栏的同一状态同步设置，Web 端只切换页面布局。
if (capabilities.nativeWindow) useWindowState(settingStore);
const fullscreen = computed(() => settingStore.fullscreen !== false);

function toggleFullscreen() {
    if (!capabilities.nativeWindow) settingStore.update({ fullscreen: !fullscreen.value });
}

// 左侧菜单当前页签：message / contact / file
const activeMenu = ref('message');
const friendOpen = ref(false);
const groupPanelOpen = ref(false);
const friendProfileOpen = ref(false);
const settingOpen = ref(false);
const logoutOpen = ref(false);
const wsEverConnected = ref(false);
const replyTo = ref(null);
const forwardSource = ref(null);
const forwardTarget = ref('');
const messageListRef = ref(null);
const locatingChatId = ref('');
let conversationRevision = 0;
watch(() => [chatStore.currentChatId, userStore.token], () => { conversationRevision += 1; }, { flush: 'sync' });

async function locateChatMessage(chatId, messageId, isRequestCurrent, pageBefore) {
    if (!chatId || !messageId || !chatStore.findChat(chatId) || locatingChatId.value) return false;
    const revision = conversationRevision;
    const isCurrent = () => !homeDisposed && revision === conversationRevision && isRequestCurrent();
    // 只暂停目标会话的自动跟随，等待历史请求期间切去其他会话仍应显示末条。
    locatingChatId.value = chatId;
    try {
        const found = await chatStore.ensureHistoryMessage(chatId, messageId, isCurrent, pageBefore);
        if (!found || !isCurrent() || !chatStore.findChat(chatId)) return false;
        activeMenu.value = 'message';
        friendOpen.value = false;
        friendProfileOpen.value = false;
        groupPanelOpen.value = false;
        // 定位不调用 openChat，避免查看一条旧消息时将整个会话标为已读。
        chatStore.selectChat(chatId, true);
        const locatedRevision = conversationRevision;
        const canFocus = () => !homeDisposed && locatedRevision === conversationRevision && isRequestCurrent();
        await nextTick();
        // 虚拟列表要先挂载目标窗口；等待实际聚焦后再解除定位期间的标读保护。
        if (!canFocus()) return false;
        return (await messageListRef.value?.focusMessage(messageId, canFocus)) === true;
    } finally {
        locatingChatId.value = '';
    }
}

function locateCurrentChatMessage(messageId, isCurrent, pageBefore) {
    return locateChatMessage(chatStore.currentChatId, messageId, isCurrent, pageBefore);
}
watch(() => [chatStore.currentChatId, userStore.token], () => {
    replyTo.value = null;
    forwardSource.value = null;
    forwardTarget.value = '';
});

// 引用和转发只保留用户已选择的一条消息，翻页回收正文不等于撤回。
watch(() => replyTo.value && chatStore.applyKnownRecall(replyTo.value).type, (type) => {
    if (type === 'recall') replyTo.value = null;
});

function beginForward(message) {
    forwardSource.value = message;
    forwardTarget.value = '';
}

function confirmForward() {
    const message = forwardSource.value;
    const source = message && chatStore.applyKnownRecall(message);
    if (!source || source.type === 'recall' || !chatStore.findChat(forwardTarget.value) || !chatStore.wsStatus) return;
    chatStore.forwardMessage(source, forwardTarget.value);
    forwardSource.value = null;
}
let homeDisposed = false;
let muteExpiryTimer = null;
const muteClock = ref(Date.now());

// 首次会话快照和群事件均携带本人权限；到期仅更新本地时钟。
function scheduleMuteExpiry() {
    clearTimeout(muteExpiryTimer);
    muteClock.value = Date.now();
    const until = Date.parse(chatStore.currentChat?.muteUntil || '');
    if (until > muteClock.value) {
        muteExpiryTimer = setTimeout(scheduleMuteExpiry, Math.min(until - muteClock.value + 50, 2147483647));
    }
}
watch([() => chatStore.currentChatId, () => chatStore.currentChat?.muteUntil], scheduleMuteExpiry, { immediate: true });
const groupMuted = computed(() => {
    const state = chatStore.currentChat;
    if (state?.chatType !== 'group') return false;
    return (state.muteAll && state.role === 'MEMBER') || Date.parse(state.muteUntil || '') > muteClock.value;
});

// 只在原列表包含当前群且新列表不再包含时退出，避免初次加载误判。
watch(() => chatStore.conversations, (next, previous) => {
    const id = chatStore.currentChatId;
    if (!id || !previous?.some((chat) => chat.chatId === id && chat.chatType === 'group')
        || next.some((chat) => chat.chatId === id)) return;
    chatStore.selectChat('');
    groupPanelOpen.value = false;
    Notification.warning({ message: '群聊已不可用', description: '你可能已退出群聊或群聊已解散', position: 'topRight' });
});

onMounted(() => {
    chatStore.connectWs();
});

onBeforeUnmount(() => {
    homeDisposed = true;
    clearTimeout(muteExpiryTimer);
});

watch(
    () => chatStore.wsStatus,
    (value) => {
        if (value) wsEverConnected.value = true;
    }
);

const currentChat = computed(() => chatStore.currentChat);
const hasMore = computed(() => {
    const cursor = chatStore.browsingHistory ? chatStore.historyWindow : chatStore.cursors[chatStore.currentChatId];
    return !!cursor?.hasMore;
});

const moments = getPlatform().moments;
const momentsConfig = socialConfig();
const social = useSocialStore();
watch(() => userStore.userId, id => social.attach(id), { flush: 'sync', immediate: true });
onMounted(() => {
    if (chatStore.wsStatus) social.sync();
    window.addEventListener(momentsConfig.syncEvent, social.sync);
});
onBeforeUnmount(() => {
    window.removeEventListener(momentsConfig.syncEvent, social.sync);
    social.attach('');
});

function handleMenu(key) {
    if (key === momentsConfig.menuKey) {
        const info = userStore.userInfo;
      if (info) moments.open({
        id: info.userId,
        name: info.username,
        avatar: info.avatarUrl
      }, social.request, chatStore.subscribeMoments, momentPreview).catch(() => {
            Notification.error({ message: momentsConfig.labels.openFailed, position: momentsConfig.toastPosition });
        });
        return;
    }
    if (key === 'setting') {
        settingOpen.value = true;
        return;
    }
    if (key === 'manage') {
        router.push('/manage');
        return;
    }
    if (key === 'logout') {
        logoutOpen.value = true;
        return;
    }
    if (key === 'toggleFullscreen') {
        toggleFullscreen();
        return;
    }
    activeMenu.value = key;
}

function selectConversation(chat) {
    // 右键「标记已读」走只读分支
    if (chat && chat._markReadOnly) {
        chatStore.markReadThroughLastReceived(chat.chatId);
        return;
    }
    friendOpen.value = false;
    friendProfileOpen.value = false;
    chatStore.openChat(chat.chatId);
}

function openFriendRequests() {
    friendOpen.value = true;
    contactStore.fetchFriendRequests().catch(() => {});
}

async function chatWithContact(contact) {
    activeMenu.value = 'message';
    friendOpen.value = false;
    try {
        await chatStore.openChatWithContact(contact.userId);
    } catch {
        // request.js 已统一提示
    }
}

async function groupCreated(chatId) {
    activeMenu.value = 'message';
    friendOpen.value = false;
    try {
        if (!chatStore.findChat(chatId)) await chatStore.fetchChats();
        if (chatStore.findChat(chatId)) await chatStore.openChat(chatId);
    } catch {
        // 请求层已统一提示。
    }
}

function groupLeft(chatId) {
    if (chatStore.currentChatId === chatId) chatStore.selectChat('');
    chatStore.clearChatHistory(chatId);
    chatStore.conversations = chatStore.conversations.filter((chat) => chat.chatId !== chatId);
    groupPanelOpen.value = false;
}

async function confirmLogout() {
    logoutOpen.value = false;
    await userStore.logout();
    router.push('/login');
}
</script>

<template>
    <div class="im-page" :class="{ 'im-page--window': !capabilities.nativeWindow && !fullscreen }">
    <div class="im-layout">
        <!-- 左侧主菜单 -->
        <SideMenu
            :active-menu="activeMenu"
            :unread-total="chatStore.unreadBadgeTotal"
            :unread-dot="chatStore.unreadBadgeTotal === 0 && chatStore.unreadTotal > 0"
            :pending-count="contactStore.pendingCount"
            :moments-dot="social.dot"
            :fullscreen="fullscreen"
            :show-layout-toggle="!capabilities.nativeWindow"
            @select="handleMenu"
        />

        <!-- 第二栏：会话 / 联系人 / 文件 -->
        <ConversationList
            v-if="activeMenu === 'message'"
            :conversations="chatStore.conversations"
            :current-chat-id="chatStore.currentChatId"
            @select="selectConversation"
        />
        <ContactPanel
            v-else-if="activeMenu === 'contact'"
            :pending-count="contactStore.pendingCount"
            @chat="chatWithContact"
            @open-friend-requests="openFriendRequests"
            @group-created="groupCreated"
        />
        <div v-else-if="activeMenu === 'file'" class="file-panel">
            <AiEmpty
                icon="📁"
                title="文件中心"
                description="文件中心尚未开放，可在聊天窗口收发文件"
            />
        </div>

        <!-- 主区域 -->
        <div class="chat-main">
            <div v-if="wsEverConnected && !chatStore.wsStatus" class="chat-main__ws-banner">
                ⚠️ 实时连接已断开，正在重连…
            </div>

            <FriendRequestPanel v-if="friendOpen" />

            <template v-else-if="currentChat">
                <ChatHeader
                    :chat="currentChat"
                    :panel-open="groupPanelOpen"
                    @toggle-panel="groupPanelOpen = !groupPanelOpen"
                    @open-profile="friendProfileOpen = true"
                />
                <MessageList
                    ref="messageListRef"
                    :locating="locatingChatId === currentChat.chatId"
                    @click.capture="groupPanelOpen = false"
                    :messages="chatStore.currentMessages"
                    :chat="currentChat"
                    :my-id="userStore.userId"
                    :has-more="hasMore"
                    :loading="chatStore.historyLoading"
                    @load-older="chatStore.loadOlder(currentChat.chatId)"
                    @load-newer="chatStore.loadNewer(currentChat.chatId)"
                    @latest="chatStore.returnToLatest(currentChat.chatId)"
                    @preview-image="previewImage"
                    @forward="beginForward"
                    @quote="replyTo = $event"
                />
                <ChatImageViewer ref="inlineViewer" />
                <div v-if="groupMuted" class="chat-main__mute-banner" role="status" @click="groupPanelOpen = false">正在禁言，暂无法发送消息</div>
                <ChatEditor
                    @click.capture="groupPanelOpen = false"
                    :chat-id="currentChat.chatId"
                    :disabled="!chatStore.wsStatus || groupMuted"
                    :reply-to="replyTo"
                    :locate-message="locateCurrentChatMessage"
                    @cancel-reply="replyTo = null"
                    @open-message-manager="openMessageManager"
                    @send="(text, replyId, mentions) => chatStore.sendText(text, replyId, mentions)"
                    @send-image="(payload) => chatStore.sendImage(payload.url)"
                    @send-text-image="(payload) => chatStore.sendTextImage(payload.text, payload.url)"
                    @send-attachment="(payload) => chatStore.sendAttachment(payload)"
                />
            </template>

            <div v-else class="chat-main__welcome">
                <AiEmpty
                    icon="🏝️"
                    title="欢迎来到 NovaRTC 小岛"
                    description="从左侧选择会话开始聊天，或在联系人里找位好友吧"
                />
            </div>
        </div>

        <!-- 群右侧面板 -->
        <GroupPanel
            v-if="groupPanelOpen && currentChat && currentChat.chatType === 'group'"
            :chat="currentChat"
            @left="groupLeft"
        />

        <AppDialog
            :open="!!forwardSource"
            title="转发消息"
            :width="380"
            confirm-text="转发"
            cancel-text="取消"
            :confirm-disabled="!forwardTarget || !chatStore.wsStatus"
            @close="forwardSource = null"
            @confirm="confirmForward"
        >
            <p>选择要转发到的会话：</p>
            <div class="forward-list">
                <label v-for="chat in chatStore.conversations" :key="chat.chatId" class="forward-list__item">
                    <input v-model="forwardTarget" type="radio" :value="chat.chatId" />
                    <span>{{ chat.title || '会话' }}</span>
                </label>
                <span v-if="!chatStore.conversations.length">暂无可转发的会话</span>
            </div>
        </AppDialog>
        <!-- 弹层 -->
        <SettingDrawer v-model:open="settingOpen" />
        <AppDialog
            v-if="currentChat && currentChat.chatType === 'single'"
            v-model:open="friendProfileOpen"
            title="好友资料"
            :width="420"
            :show-footer="false"
            @close="friendProfileOpen = false"
        >
            <AiFriendStatusCard
                :name="currentChat.title"
                :avatar-url="currentChat.avatarUrl"
                :online="currentChat.online"
                :user-num="currentChat.targetUserNum"
                :last-message-time="currentChat.lastMessageTime"
            />
        </AppDialog>
        <AppDialog
            v-model:open="logoutOpen"
            title="退出登录？"
            message="确定要退出 NovaRTC IM 吗？"
            confirm-text="退出登录"
            cancel-text="取消"
            @close="logoutOpen = false"
            @confirm="confirmLogout"
        />
    </div>
    </div>
</template>

<style lang="less" scoped>
// 桌面端贴合标题栏；Web 窗口化保留轻量留白，不再嵌套厚边框。
.im-page {
    height: 100%;
    overflow-x: clip;
    background: var(--bg);
    transition: background var(--d-base) var(--ease);

    &--window {
        background: var(--bg-composer);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;

        .im-layout {
            height: min(760px, 100%);
            width: min(1200px, 100%);
            border-radius: var(--r-lg);
            box-shadow: var(--shadow-surface);
            overflow: hidden;
        }
    }
}

.chat-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    height: 100%;
    background: var(--bg-content);

    &__ws-banner {
        padding: 6px 16px;
        background: #fdf3d7;
        border-bottom: 2px solid var(--warning);
        color: var(--warning-active);
        font-size: 12px;
        font-weight: 700;
        text-align: center;
    }

    &__mute-banner {
        padding: 8px 16px;
        background: var(--bg-disabled);
        color: var(--text-secondary);
        font-size: 13px;
        text-align: center;
    }

    &__welcome {
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: center;
    }
}

.forward-list {
    max-height: 260px;
    overflow-y: auto;
    &__item { display: flex; align-items: center; gap: 8px; padding: 8px; cursor: pointer; }
}

.file-panel {
    display: flex;
    width: 280px;
    align-items: center;
    justify-content: center;
    background: var(--bg-content);
    border-right: 1px solid var(--border-subtle);
}
</style>
