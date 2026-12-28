// 朋友圈主窗、子窗及消息层的同一份协议词典。按 WebView 惰性创建，不依赖登录或原生平台。
let instance;

export function socialConfig() {
    if (instance) return instance;
    const event = { feed: 'FEED', notice: 'NOTICE', refresh: 'REFRESH', invalidate: 'INVALIDATE', read: 'READ' };
    const view = {
        friends: 'friends', profile: 'profile', detail: 'detail', likes: 'likes',
        notices: 'notices', privacy: 'privacy', reports: 'reports',
    };
    const operation = {
        manage: 'manage', deletePost: 'deletePost', self: 'self', friends: 'friends', deleteComment: 'deleteComment',
        reportComment: 'reportComment', reportPost: 'reportPost', appeal: 'appeal',
        mute: 'mute', block: 'block', unmute: 'unmute', unblock: 'unblock', likes: view.likes,
    };
    const notice = { like: 'LIKE', comment: 'COMMENT', reply: 'REPLY', report: 'REPORT', moderation: 'MODERATION', appeal: 'APPEAL' };
    const api = {
        upload: 'media/upload', media: 'media/read', cover: 'cover/get', setCover: 'cover/set',
        feed: 'feed/list', publish: 'post/create', detail: 'post/detail', deletePost: 'post/delete', visibility: 'post/visibility',
        like: 'like/set', likes: 'like/list', comment: 'comment/create', comments: 'comment/list', deleteComment: 'comment/delete',
        notices: 'notice/list', unread: 'notice/unread', read: 'notice/read', sync: 'sync',
        preference: 'preference/set', preferences: 'preference/list', report: 'report/create', reports: 'report/mine', appeal: 'report/appeal',
    };
    const audience = { friends: 'FRIENDS', self: 'SELF' };
    const session = {
        store: 'social', changed: '登录状态已变更', seenKey: id => `moments-seen:${id}`,
        cursorKey: id => `moments-cursors:${id}`,
    };
    const title = '动态';
    const role = 'moments';
    instance = {
        api, event, view, operation, notice, session, audience,
        protectedReads: [api.cover, api.media, api.feed, api.detail, api.likes, api.comments, api.notices, api.unread, api.preferences, api.reports],
        friendship: {
            remove: '/contact/friend/remove', title: '解除好友关系', confirm: '解除好友',
            prompt: name => `确定与「${name}」解除好友关系？双方将无法再查看彼此的好友动态，已有聊天记录会保留。`,
        },
        menuKey: role, syncEvent: 'focus',
        protocol: {
            // 迁移前的十进制 ID 仍可读取；新增动态资源统一使用 uuid32。
            validId: id => typeof id === 'string' && /^(?:[0-9a-f]{32}|[1-9]\d{0,18})$/.test(id),
            root: '/social/', mediaRoot: '/social/media/', uploadField: 'file', system: 'system',
            messageId: id => `social:${id}`, socketEvent: session.store, events: Object.values(event),
            interactionNotices: [notice.comment, notice.like, notice.reply],
        },
        media: { original: 'original', thumb: 'thumb', accept: 'image/jpeg,image/png,image/webp', type: /^image\/(jpeg|png|webp)$/ },
        bridge: {
            role, keyPattern: /^[a-f0-9]{32}$/, nativeKey: 'moments_key', nativeWindow: 'moments_window',
            profile: view.profile, close: 'close', social: session.store, sync: 'SYNC',
            preview: 'preview', closePreview: 'closePreview',
            ready: 'ready', bye: 'bye', watch: 'watch', request: 'request', response: 'response',
            channel: key => `moments-${key}`, handshake: id => `moments-ready-${id}`,
            hello: 'moments:hello', popupReady: 'moments:ready', key: 'moments:key',
            connectTimeout: 8000, requestTimeout: 35000, uploadTimeout: 125000,
        },
        scene: { friends: audience.friends, profile: 'PROFILE' },
        editorType: { cover: 'cover', post: 'post' },
        status: { published: 'PUBLISHED', pending: 'PENDING', hidden: 'HIDDEN' },
        preference: { mute: 'MUTE', block: 'BLOCK' },
        targetType: { post: 'POST', comment: notice.comment },
        limits: { images: 9, bytes: 10 * 1024 * 1024, body: 1000, comment: 300, reason: 500, page: 20, subscriptions: 64 },
        toastPosition: 'topRight',
        titles: {
            [view.friends]: '好友动态', [view.profile]: '我的动态', [view.detail]: '动态详情', [view.likes]: '点赞名单',
            [view.notices]: '互动通知', [view.privacy]: '隐私设置', [view.reports]: '举报与申诉',
        },
        empty: {
            [view.friends]: '暂时没有好友动态', [view.profile]: '暂无可见动态', [view.detail]: '内容不可用', [view.likes]: '暂无可见点赞',
            [view.notices]: '暂无互动通知', [view.privacy]: '暂无屏蔽或拉黑的用户', [view.reports]: '暂无举报或申诉记录',
        },
        noticeText: {
            [notice.like]: '赞了你的动态', [notice.comment]: '评论了你的动态', [notice.reply]: '回复了你的评论',
            [notice.report]: '举报结果', [notice.moderation]: '审核结果', [notice.appeal]: '复核结果',
        },
        reportText: { REPORT: '举报', REVIEW: '审核', APPEAL: '申诉', OPEN: '待处理', PROCESSING: '处理中', RESOLVED: '已处理', REJECTED: '已驳回' },
        confirmations: {
            [operation.manage]: '动态操作', [operation.deletePost]: '删除这条动态？', [operation.self]: '改为仅自己可见？',
            [operation.friends]: '改为好友可见？',
            [operation.deleteComment]: '删除这条评论？', [operation.reportComment]: '举报评论', [operation.reportPost]: '举报动态',
            [operation.mute]: '不看 TA 的动态？', [operation.block]: '拉黑 TA 的动态？', [operation.unmute]: '恢复显示 TA 的动态？',
            [operation.unblock]: '解除动态拉黑？', [operation.appeal]: '申请复核',
        },
        tips: {
            [operation.deletePost]: '删除后无法恢复，相关图片及互动也将不可见。',
            [operation.self]: '只有你能查看这条动态和已有的点赞、评论。之后可以改回好友可见。',
            [operation.friends]: '当前和以后新增的好友都能看到这条动态。已有点赞和评论按共同好友关系显示。',
            [operation.deleteComment]: '相关回复也会一起隐藏。', deleteReply: '删除后无法恢复。',
            [operation.mute]: '仅从好友动态隐藏，不影响主页、通知或聊天。',
            [operation.block]: '双方的动态、评论和通知将互不可见，不影响聊天。',
            [operation.unblock]: '解除后仍按各自的动态权限展示。',
        },
        labels: {
            sideMenu: title, openFailed: '无法打开动态窗口，请允许弹窗或更新桌面客户端后重试',
            reopen: '请重新打开动态', closed: '窗口已关闭', timeout: '操作超时，请重试', blocked: '弹窗被拦截',
            title, menu: '互动通知与隐私设置', refresh: '刷新', publish: '发动态', pin: '置顶', unpin: '取消置顶',
            pinFailed: '无法更新置顶状态', noHost: '未连接到主窗口', expired: '会话已结束，请从聊天主窗口重新打开',
            connecting: '正在连接主窗口…', back: '‹ 返回', markRead: '已读本页', updates: '↑ 有新动态，点击查看',
            cover: '个人封面', defaultCover: '默认封面', setCover: '更换封面', profile: name => `${name} 的动态`,
            system: '系统通知', unmute: '取消不看', unblock: '解除拉黑', decision: '处理结果：', first: '发布第一条动态',
            loading: '加载中…', loadFailed: '加载失败', retry: '重试', more: '加载更多', end: '已经到底了',
            failed: '操作失败，请重试', invalid: '请求参数无效', unsupported: '不支持的动态操作',
            imageType: '仅支持 10 MB 内的 JPEG、PNG、WebP 图片', badImage: '无效的图片请求', unavailable: '图片不可用',
            imageLimit: '最多 9 张 JPG、PNG 或 WebP，每张不超过 10 MB', uploadFailed: '上传未完成',
            image: n => `图片 ${n}`, viewImage: n => `查看图片 ${n}`, preview: '图片预览', close: '关闭', prev: '上一张', next: '下一张',
            friends: '好友可见', self: '仅自己可见', toFriends: '发布给好友', placeholder: '分享这一刻…', body: '动态正文',
            selected: '所选图片', retryUpload: '重试上传', uploading: '上传中…', remove: '移除图片', pick: '选择、拖入或粘贴图片',
            add: '＋ 图片', visibility: '可见范围', history: '以后新增的好友也能看到这条动态。', discardPrompt: '放弃这条动态？',
            discard: '放弃',
            resume: '继续编辑',
            narrow: '改为仅自己可见',
            share: '改为好友可见',
            deletePost: '删除动态',
            mute: '不看 TA 的动态',
            block: '动态拉黑',
            reason: '原因', reasonHint: '请说明具体原因（1–500 字）', accepted: '已受理，可在「举报与申诉」查看进度',
            now: '刚刚', minutes: n => `${n} 分钟前`, hours: n => `${n} 小时前`, days: n => `${n} 天前`,
            commentPending: '评论已提交，审核通过后可见', pending: '待审核', hidden: '已下架，处理原因请查看互动通知',
            collapse: '收起', expand: '全文', openDetail: '查看详情', detail: '详情', unlike: '♥ 取消赞', like: '♡ 赞',
            comment: '评论', actions: '更多', count: n => ` 共 ${n} 人`, allComments: n => `查看全部 ${n} 条评论`,
            reply: '回复', delete: '删除', report: '举报', retryComments: '重试加载评论', moreComments: '更多评论',
            replyTo: name => `回复 ${name}`, writeComment: '写评论…', commentBody: '评论内容', send: '发送', cancel: '取消',
            commentLimit: '评论最多 300 字',
        },
    };
    return instance;
}
