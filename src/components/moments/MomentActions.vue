<script setup>
// 动态、评论和偏好操作共用一个确认层。所有操作最终由服务端复核当前权限。
import { computed, ref, onBeforeUnmount } from 'vue';
import { Notification } from 'animal-island-vue';
import AppDialog from '@/components/common/AppDialog.vue';
import { request, showError } from './social.js';

const props = defineProps({ action: Object, user: Object });
const emit = defineEmits(['close', 'changed']);
const { post, target } = props.action;
const own = post?.author.id === props.user.id;
const kind = ref(props.action.kind);
const reason = ref('');
const busy = ref(false);
let disposed = false;

const titles = {
    manage: '动态操作', deletePost: '删除这条动态？', self: '改为仅自己可见？',
    deleteComment: '删除这条评论？', reportComment: '举报评论', reportPost: '举报动态',
    mute: '不看 TA 的动态？', block: '拉黑 TA 的动态？', unmute: '恢复显示 TA 的动态？',
    unblock: '解除动态拉黑？', appeal: '申请复核',
};
const tips = {
    deletePost: '删除后无法恢复，相关图片及互动也将不可见。',
    self: '已有互动会隐藏，不能再扩大这条动态的可见范围。',
    deleteComment: target?.rootId ? '删除后无法恢复。' : '相关回复也会一起隐藏。',
    mute: '仅从好友动态隐藏，不影响主页、通知或聊天。',
    block: '双方的动态、评论和通知将互不可见，不影响聊天。',
    unblock: '解除后仍按各自的动态权限展示。',
};
const hasReason = computed(() => ['reportPost', 'reportComment', 'appeal'].includes(kind.value));
const invalid = computed(() => hasReason.value && (!reason.value.trim() || Array.from(reason.value.trim()).length > 500));

async function submit() {
    if (invalid.value || busy.value) return;
    busy.value = true;
    try {
        switch (kind.value) {
            case 'deletePost':
                await request('post/delete', { postId: post.id });
                break;
            case 'self':
                await request('post/visibility', { postId: post.id, visibility: 'SELF', version: post.version });
                break;
            case 'deleteComment':
                await request('comment/delete', { commentId: target.id });
                break;
            case 'appeal':
            case 'reportComment':
            case 'reportPost': {
                const appeal = kind.value === 'appeal';
                await request(appeal ? 'report/appeal' : 'report/create', {
                    targetType: target?.targetType || (kind.value === 'reportComment' ? 'COMMENT' : 'POST'),
                    targetId: target?.targetId || target?.id || post.id,
                    reason: reason.value.trim(),
                });
                if (!disposed) Notification.success({ message: '已受理，可在「举报与申诉」查看进度', position: 'topRight' });
                break;
            }
            case 'mute':
            case 'unmute':
            case 'block':
            case 'unblock':
                await request('preference/set', {
                    targetUserId: post?.author.id || target.user.id,
                    kind: kind.value.endsWith('mute') ? 'MUTE' : 'BLOCK',
                    enabled: !kind.value.startsWith('un'),
                });
                break;
            default: return;
        }
        if (!disposed) emit('changed', kind.value);
    } catch (error) {
        if (!disposed) showError(error);
    } finally {
        busy.value = false;
    }
}
onBeforeUnmount(() => { disposed = true; });
</script>

<template>
    <AppDialog open :title="titles[kind]" :show-footer="kind !== 'manage'" :loading="busy" :confirm-disabled="invalid"
        :danger="['deletePost', 'deleteComment', 'block'].includes(kind)" @close="emit('close')" @confirm="submit">
        <div v-if="kind === 'manage'" class="options">
            <template v-if="own">
                <button v-if="post.status === 'PUBLISHED' && post.visibility !== 'SELF'" @click="kind = 'self'">改为仅自己可见</button>
                <button v-if="post.status === 'HIDDEN'" @click="kind = 'appeal'">申请复核</button>
                <button class="danger" @click="kind = 'deletePost'">删除动态</button>
            </template>
            <template v-else>
                <button @click="kind = 'mute'">不看 TA 的动态</button>
                <button @click="kind = 'block'">动态拉黑</button>
                <button class="danger" @click="kind = 'reportPost'">举报动态</button>
            </template>
        </div>
        <template v-else-if="hasReason">
            <textarea v-model="reason" :disabled="busy" rows="4" aria-label="原因" placeholder="请说明具体原因（1–500 字）" />
            <small>{{ Array.from(reason.trim()).length }} / 500</small>
        </template>
        <p v-else>{{ tips[kind] || titles[kind] }}</p>
    </AppDialog>
</template>

<style scoped lang="less">
.options { display: grid; gap: 5px; }
button, textarea { font: inherit; padding: 11px; color: var(--text); background: var(--bg-content); border: 1px solid var(--border); border-radius: var(--r-sm); }
button { cursor: pointer; &:hover { background: var(--bg-hover); } }
.danger { color: var(--error-active); }
textarea { width: 100%; resize: vertical; }
</style>
