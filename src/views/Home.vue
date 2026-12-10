<script setup>
// 主聊天页：三栏布局（左菜单栏 | 会话/联系人列表 | 消息区 | 群右侧面板）

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { Button, Modal, Notification } from 'animal-island-vue';
import SideMenu from '@/components/chat/SideMenu.vue';
import ConversationList from '@/components/chat/ConversationList.vue';
import ContactPanel from '@/components/chat/ContactPanel.vue';
import FriendRequestPanel from '@/components/chat/FriendRequestPanel.vue';
import ChatHeader from '@/components/chat/ChatHeader.vue';
import MessageList from '@/components/chat/MessageList.vue';
import ChatEditor from '@/components/chat/ChatEditor.vue';
import GroupPanel from '@/components/chat/GroupManagement.vue';
import SettingDrawer from '@/components/chat/SettingDrawer.vue';
import AiEmpty from '@/components/animal/AiEmpty.vue';
import AiFriendStatusCard from '@/components/animal/AiFriendStatusCard.vue';
import { useChatStore } from '@/stores/chat.js';
import { useContactStore } from '@/stores/contact.js';
import { useUserStore } from '@/stores/user.js';
import { useSettingStore } from '@/stores/setting.js';
import { useConversationPreferencesStore } from '@/stores/conversationPreferences.js';
import { getGroup } from '@/api/group.js';
import { useMessageManagerWindow } from '@/utils/messageManagerWindow.js';
import { getCurrentWindow } from '@tauri-apps/api/window';

// Tauri 桌面端检测：桌面端窗口操作走 OS 窗口 API，Web 端保持 CSS 全屏切换
const isTauri = typeof window !== 'undefined' && !!window.__TAURI_INTERNALS__;

const router = useRouter();
const chatStore = useChatStore();
const contactStore = useContactStore();
const userStore = useUserStore();
const settingStore = useSettingStore();
const conversationPreferences = useConversationPreferencesStore();
watch(() => userStore.userId, (userId) => conversationPreferences.loadForAccount(userId), { immediate: true, flush: 'sync' });
const messageManagerWindow = isTauri ? useMessageManagerWindow(chatStore, userStore, locateChatMessage) : null;

async function openMessageManager(chatId) {
    try {
        await messageManagerWindow?.open(chatId);
    } catch {
        Notification.error({ message: '无法打开消息管理窗口', position: 'topRight' });
    }
}

const fullscreen = computed(() => settingStore.fullscreen !== false);

async function toggleFullscreen() {
    if (isTauri) {
        await getCurrentWindow().toggleMaximize();
        return;
    }
    settingStore.update({ fullscreen: !fullscreen.value });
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
const locatingMessage = ref(false);
let conversationRevision = 0;
watch(() => [chatStore.currentChatId, userStore.token], () => { conversationRevision += 1; }, { flush: 'sync' });

async function locateChatMessage(chatId, messageId, isRequestCurrent) {
    if (!chatId || !messageId || !chatStore.findChat(chatId) || locatingMessage.value) return false;
    const revision = conversationRevision;
    const isCurrent = () => !homeDisposed && revision === conversationRevision && isRequestCurrent();
    locatingMessage.value = true;
    try {
        const found = await chatStore.ensureHistoryMessage(chatId, messageId, isCurrent);
        if (!found || !isCurrent() || !chatStore.findChat(chatId)) return false;
        activeMenu.value = 'message';
        friendOpen.value = false;
        friendProfileOpen.value = false;
        groupPanelOpen.value = false;
        // 定位不调用 openChat，避免查看一条旧消息时将整个会话标为已读。
        chatStore.currentChatId = chatId;
        const locatedRevision = conversationRevision;
        await nextTick();
        return !homeDisposed && locatedRevision === conversationRevision && isRequestCurrent()
            && !!messageListRef.value?.focusMessage(messageId);
    } finally {
        locatingMessage.value = false;
    }
}

function locateCurrentChatMessage(messageId, isCurrent) {
    return locateChatMessage(chatStore.currentChatId, messageId, isCurrent);
}
watch(() => [chatStore.currentChatId, userStore.token], () => {
    replyTo.value = null;
    forwardSource.value = null;
    forwardTarget.value = '';
});

watch(() => replyTo.value && (chatStore.messagesByChat[replyTo.value.chatId] || [])
    .find((message) => message.messageId === replyTo.value.messageId)?.type, (type) => {
    if (replyTo.value && (!type || type === 'recall')) replyTo.value = null;
});

function beginForward(message) {
    forwardSource.value = message;
    forwardTarget.value = '';
}

function confirmForward() {
    const message = forwardSource.value;
    const source = message && (chatStore.messagesByChat[message.chatId] || [])
        .find((item) => item.messageId === message.messageId);
    if (!source || source.type === 'recall' || !chatStore.findChat(forwardTarget.value) || !chatStore.wsStatus) return;
    chatStore.forwardMessage(source, forwardTarget.value);
    forwardSource.value = null;
}
let resizeUnlisten = null;
let homeDisposed = false;
let groupRefreshTimer = null;
let groupRefreshPending = false;
let muteRefreshTimer = null;
let muteExpiryTimer = null;
let muteRequestSequence = 0;
const groupMuteState = ref(null);
const muteClock = ref(Date.now());

async function refreshGroupMute() {
    const groupId = chatStore.currentChat?.chatType === 'group' ? chatStore.currentChat.groupId : '';
    if (!groupId || !userStore.token || homeDisposed) return;
    const sequence = ++muteRequestSequence;
    try {
        const result = await getGroup(groupId, true);
        if (homeDisposed || sequence !== muteRequestSequence || chatStore.currentChat?.groupId !== groupId) return;
        const member = (result.members || []).find((item) => item.userId === userStore.userId);
        groupMuteState.value = { groupId, role: result.role, muteAll: result.muteAll, muteUntil: member?.muteUntil };
        muteClock.value = Date.now();
        clearTimeout(muteExpiryTimer);
        const until = Date.parse(member?.muteUntil || '');
        if (until > muteClock.value) {
            muteExpiryTimer = setTimeout(() => { muteClock.value = Date.now(); }, Math.min(until - muteClock.value + 50, 2147483647));
        }
    } catch {
        // 保留上次状态；服务端仍会校验发送权限。
    }
}
const groupMuted = computed(() => {
    const state = groupMuteState.value;
    if (!state || state.groupId !== chatStore.currentChat?.groupId) return false;
    return (state.muteAll && state.role === 'MEMBER') || Date.parse(state.muteUntil || '') > muteClock.value;
});
watch(() => [chatStore.currentChat?.groupId, userStore.token], () => {
    muteRequestSequence++;
    clearTimeout(muteExpiryTimer);
    groupMuteState.value = null;
    refreshGroupMute();
}, { immediate: true });

// 群成员变更暂无推送；仅在前台低频刷新，避免重叠请求和后台通知刷屏。
async function refreshGroupConversations() {
    if (homeDisposed || groupRefreshPending || document.hidden || !userStore.token) return;
    groupRefreshPending = true;
    try {
        await chatStore.fetchChats(null, true, true);
    } catch {
        // 静默轮询失败时保留当前界面，等待下一次刷新。
    } finally {
        groupRefreshPending = false;
    }
}
function onVisibilityChange() {
    if (!document.hidden) {
        refreshGroupConversations();
        refreshGroupMute();
    }
}

// 只在原列表包含当前群且新列表不再包含时退出，避免初次加载误判。
watch(() => chatStore.conversations, (next, previous) => {
    const id = chatStore.currentChatId;
    if (!id || !previous?.some((chat) => chat.chatId === id && chat.chatType === 'group')
        || next.some((chat) => chat.chatId === id)) return;
    chatStore.currentChatId = '';
    groupPanelOpen.value = false;
    Notification.warning({ message: '群聊已不可用', description: '你可能已退出群聊或群聊已解散', position: 'topRight' });
});

onMounted(() => {
    chatStore.connectWs();
    Promise.all([
        chatStore.fetchChats(),
        contactStore.fetchContacts(),
        contactStore.fetchFriendRequests(),
    ]).catch(() => {});
    groupRefreshTimer = setInterval(refreshGroupConversations, 30000);
    muteRefreshTimer = setInterval(() => { if (!document.hidden) refreshGroupMute(); }, 10000);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('storage', conversationPreferences.syncPinned);
    // 桌面端：「全屏/窗口化」状态与 OS 窗口最大化状态双向同步
    if (isTauri) {
        const win = getCurrentWindow();
        const syncMaximized = async () => {
            try {
                settingStore.update({ fullscreen: await win.isMaximized() });
            } catch {
                // 窗口销毁或切换期间忽略状态同步错误。
            }
        };
        syncMaximized();
        win.onResized(syncMaximized).then((unlisten) => {
            if (homeDisposed) unlisten();
            else resizeUnlisten = unlisten;
        }).catch(() => {});
    }
});

onBeforeUnmount(() => {
    homeDisposed = true;
    clearInterval(groupRefreshTimer);
    clearInterval(muteRefreshTimer);
    clearTimeout(muteExpiryTimer);
    muteRequestSequence++;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('storage', conversationPreferences.syncPinned);
    resizeUnlisten?.();
    resizeUnlisten = null;
});

watch(
    () => chatStore.wsStatus,
    (value) => {
        if (value) wsEverConnected.value = true;
    }
);

const currentChat = computed(() => chatStore.currentChat);
const hasMore = computed(() => {
    const cursor = chatStore.cursors[chatStore.currentChatId];
    return cursor ? cursor.hasMore : false;
});

function handleMenu(key) {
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
        await chatStore.fetchChats();
        if (chatStore.findChat(chatId)) await chatStore.openChat(chatId);
    } catch {
        // 请求层已统一提示。
    }
}

async function groupLeft(chatId) {
    if (chatStore.currentChatId === chatId) chatStore.currentChatId = '';
    chatStore.conversations = chatStore.conversations.filter((chat) => chat.chatId !== chatId);
    groupPanelOpen.value = false;
    try { await chatStore.fetchChats(); } catch { /* 请求层已提示 */ }
}

async function confirmLogout() {
    logoutOpen.value = false;
    await userStore.logout();
    router.push('/login');
}
</script>

<template>
    <div class="im-page" :class="{ 'im-page--window': !fullscreen }">
    <div class="im-layout">
        <!-- 左侧主菜单 -->
        <SideMenu
            :active-menu="activeMenu"
            :unread-total="chatStore.unreadBadgeTotal"
            :unread-dot="chatStore.unreadBadgeTotal === 0 && chatStore.unreadTotal > 0"
            :pending-count="contactStore.pendingCount"
            :fullscreen="fullscreen"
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
                    :locating="locatingMessage"
                    @click.capture="groupPanelOpen = false"
                    :messages="chatStore.currentMessages"
                    :chat="currentChat"
                    :my-id="userStore.userId"
                    :has-more="hasMore"
                    :loading="chatStore.historyLoading"
                    @load-older="chatStore.loadOlder(currentChat.chatId)"
                    @forward="beginForward"
                    @quote="replyTo = $event"
                />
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
            @updated="refreshGroupMute"
        />

        <Modal
            :open="!!forwardSource"
            title="转发消息"
            :width="380"
            :typewriter="false"
            @close="forwardSource = null"
        >
            <p>选择要转发到的会话：</p>
            <div class="forward-list">
                <label v-for="chat in chatStore.conversations" :key="chat.chatId" class="forward-list__item">
                    <input v-model="forwardTarget" type="radio" :value="chat.chatId" />
                    <span>{{ chat.title || '会话' }}</span>
                </label>
                <span v-if="!chatStore.conversations.length">暂无可转发的会话</span>
            </div>
            <template #footer>
                <Button size="small" @click="forwardSource = null">取消</Button>
                <Button type="primary" size="small" :disabled="!forwardTarget || !chatStore.wsStatus" @click="confirmForward">转发</Button>
            </template>
        </Modal>
        <!-- 弹层 -->
        <SettingDrawer v-model:open="settingOpen" />
        <Modal
            v-if="currentChat && currentChat.chatType === 'single'"
            v-model:open="friendProfileOpen"
            title="好友资料"
            :width="420"
            :show-footer="false"
            :typewriter="false"
            @close="friendProfileOpen = false"
        >
            <AiFriendStatusCard
                :name="currentChat.title"
                :avatar-url="currentChat.avatarUrl"
                :online="currentChat.online"
                :user-num="currentChat.targetUserNum"
                :last-message-time="currentChat.lastMessageTime"
            />
        </Modal>
        <Modal
            v-model:open="logoutOpen"
            title="退出登录？"
            :typewriter="false"
            @close="logoutOpen = false"
            @ok="confirmLogout"
        >
            确定要退出 NovaRTC IM 吗？
        </Modal>
    </div>
    </div>
</template>

<style lang="less" scoped>
// 页面容器：全屏占满；窗口化时退为带留白的背景，聊天区收缩成圆角窗口
.im-page {
    height: 100%;
    background: var(--bg);
    transition: background var(--d-base) var(--ease);

    &--window {
        // 动森标志性波点背景
        background-color: #a8ded2;
        background-image: radial-gradient(rgba(255, 255, 255, 0.35) 6px, transparent 6px);
        background-size: 42px 42px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 32px;

        .im-layout {
            height: min(760px, 100%);
            width: min(1200px, 100%);
            border-radius: var(--r-lg);
            border: 3px solid var(--border-strong);
            overflow: hidden;
        }
    }
}

.chat-main {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    height: 100%;
    background: var(--bg);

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
    border-right: 2px solid var(--border);
}
</style>
