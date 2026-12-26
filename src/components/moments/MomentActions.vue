<script setup>
// 动态、评论和偏好操作共用一个确认层。所有操作最终由服务端复核当前权限。
import { computed, ref, onBeforeUnmount } from 'vue';
import { Notification } from 'animal-island-vue';
import AppDialog from '@/components/common/AppDialog.vue';
import { request, showError } from './social.js';
import { socialConfig } from '@/config/social.js';

const { api, operation, confirmations, tips, targetType, audience, status, preference, labels, limits, toastPosition } = socialConfig();
const props = defineProps({ action: Object, user: Object });
const emit = defineEmits(['close', 'changed']);
const { post, target } = props.action;
const own = post?.author.id === props.user.id;
const kind = ref(props.action.kind);
const reason = ref('');
const busy = ref(false);
const submitError = ref('');
let disposed = false;

const tip = computed(() => kind.value === operation.deleteComment && target?.rootId ? tips.deleteReply : tips[kind.value]);
const hasReason = computed(() => [operation.reportPost, operation.reportComment, operation.appeal].includes(kind.value));
const invalid = computed(() => hasReason.value && (!reason.value.trim() || Array.from(reason.value.trim()).length > limits.reason));

async function submit() {
    if (invalid.value || busy.value) return;
  submitError.value = '';
    busy.value = true;
    try {
        switch (kind.value) {
            case operation.deletePost:
                await request(api.deletePost, { postId: post.id });
                break;
            case operation.self:
          case operation.friends:
            await request(api.visibility, {
              postId: post.id, version: post.version,
              visibility: kind.value === operation.self ? audience.self : audience.friends,
            });
                break;
            case operation.deleteComment:
                await request(api.deleteComment, { commentId: target.id });
                break;
            case operation.appeal:
            case operation.reportComment:
            case operation.reportPost: {
                const appeal = kind.value === operation.appeal;
                await request(appeal ? api.appeal : api.report, {
                    targetType: target?.targetType || (kind.value === operation.reportComment ? targetType.comment : targetType.post),
                    targetId: target?.targetId || target?.id || post.id,
                    reason: reason.value.trim(),
                });
                if (!disposed) Notification.success({ message: labels.accepted, position: toastPosition });
                break;
            }
            case operation.mute:
            case operation.unmute:
            case operation.block:
            case operation.unblock:
                await request(api.preference, {
                    targetUserId: post?.author.id || target.user.id,
                    kind: [operation.mute, operation.unmute].includes(kind.value) ? preference.mute : preference.block,
                    enabled: [operation.mute, operation.block].includes(kind.value),
                });
                break;
            default: return;
        }
        if (!disposed) emit('changed', kind.value);
    } catch (error) {
      if (disposed) return;
      if (kind.value === operation.self || kind.value === operation.friends) {
        submitError.value = error?.message || labels.failed;
      } else showError(error);
    } finally {
        busy.value = false;
    }
}
onBeforeUnmount(() => { disposed = true; });
</script>

<template>
    <AppDialog open :title="confirmations[kind]" :show-footer="kind !== operation.manage" :loading="busy" :confirm-disabled="invalid"
        :danger="[operation.deletePost, operation.deleteComment, operation.block].includes(kind)" @close="emit('close')" @confirm="submit">
        <div v-if="kind === operation.manage" class="options">
            <template v-if="own">
              <template v-if="post.status === status.published">
                <button v-if="post.visibility === audience.self" @click="kind = operation.friends">{{
                    labels.share
                  }}
                </button>
                <button v-else @click="kind = operation.self">{{ labels.narrow }}</button>
              </template>
                <button v-if="post.status === status.hidden" @click="kind = operation.appeal">{{ confirmations[operation.appeal] }}</button>
                <button class="danger" @click="kind = operation.deletePost">{{ labels.deletePost }}</button>
            </template>
            <template v-else>
                <button @click="kind = operation.mute">{{ labels.mute }}</button>
                <button @click="kind = operation.block">{{ labels.block }}</button>
                <button class="danger" @click="kind = operation.reportPost">{{ confirmations[operation.reportPost] }}</button>
            </template>
        </div>
        <template v-else-if="hasReason">
            <textarea v-model="reason" :disabled="busy" rows="4" :aria-label="labels.reason" :placeholder="labels.reasonHint" />
            <small>{{ Array.from(reason.trim()).length }} / {{ limits.reason }}</small>
        </template>
        <p v-else>{{ tip || confirmations[kind] }}</p>
      <p v-if="submitError" class="danger" role="alert">{{ submitError }}</p>
    </AppDialog>
</template>

<style scoped lang="less">
.options { display: grid; gap: 5px; }
button, textarea { font: inherit; padding: 11px; color: var(--text); background: var(--bg-content); border: 1px solid var(--border); border-radius: var(--r-sm); }
button { cursor: pointer; &:hover { background: var(--bg-hover); } }
.danger { color: var(--error-active); }
textarea { width: 100%; resize: vertical; }
</style>
