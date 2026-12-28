// 联系人与好友申请

import { defineStore } from 'pinia';
import { Notification } from 'animal-island-vue';
import * as contactApi from '@/api/contact.js';

export const useContactStore = defineStore('contact', {
    state: () => ({
        contacts: [],
        contactsRevision: 0,
        friendRequests: [],
        loaded: false,
        myUserId: '',
    }),

    getters: {
        // 收到的待处理申请数（「新的朋友」角标）
        pendingCount: (state) =>
            state.friendRequests.filter(
                (item) => item.status === 'PENDING' && item.receiverId === state.myUserId
            ).length,
    },

    actions: {
        async fetchContacts() {
            const revision = ++this.contactsRevision;
            const owner = this.myUserId;
            const contacts = await contactApi.listContacts();
            if (revision !== this.contactsRevision || owner !== this.myUserId) return;
            this.contacts = contacts;
            this.loaded = true;
        },

        async removeFriend(targetUserId) {
            const owner = this.myUserId;
            await contactApi.removeFriend(targetUserId);
            if (owner !== this.myUserId) return;
            this.contactsRevision++;
            this.contacts = this.contacts.filter(item => item.userId !== targetUserId);
        },

        async fetchFriendRequests() {
            this.friendRequests = await contactApi.listFriendRequests();
        },

        // 按用户编号发送好友申请
        async sendRequest(targetUserNum, requestMsg) {
            await contactApi.sendFriendRequest(targetUserNum, requestMsg);
            Notification.success({ message: '好友申请已发送', position: 'topRight' });
            await this.fetchFriendRequests();
        },

        // 接收方同意/拒绝，申请方撤销：ACCEPTED / REJECTED / CANCELED
        async handleRequest(requestId, status) {
            await contactApi.handleFriendRequest(requestId, status);
            await Promise.all([this.fetchFriendRequests(), this.fetchContacts()]);
        },

        // 在线状态广播（WS PRESENCE）：status 0=ONLINE 1=OFFLINE
        applyPresence(userId, online) {
            const contact = this.contacts.find((item) => item.userId === userId);
            if (contact) {
                contact.online = online;
            }
        },

        // 记录当前用户 ID，供 pendingCount 区分「收到的申请」
        setMyUserId(userId) {
            this.myUserId = userId;
        },
    },
});
