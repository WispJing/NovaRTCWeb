// 路由：hash 模式，登录/注册/主聊天/后台/404 页面

import { createRouter, createWebHashHistory } from 'vue-router';
import { getToken } from '@/utils/storage.js';

const routes = [
    {
        path: '/',
        name: 'home',
        component: () => import('@/views/Home.vue'),
        meta: { title: 'NovaRTC IM' },
    },
    {
        path: '/login',
        name: 'login',
        component: () => import('@/views/Login.vue'),
        meta: { title: '登录', public: true },
    },
    {
        path: '/register',
        name: 'register',
        component: () => import('@/views/Register.vue'),
        meta: { title: '注册', public: true },
    },
    {
        path: '/manage',
        name: 'manage',
        component: () => import('@/views/Manage.vue'),
        meta: { title: '后台管理' },
    },
    {
        path: '/404',
        name: 'notFound',
        component: () => import('@/views/NotFound.vue'),
        meta: { title: '页面不存在', public: true },
    },
    {
        path: '/:pathMatch(.*)*',
        redirect: '/404',
    },
];

const router = createRouter({
    history: createWebHashHistory(),
    routes,
});

router.beforeEach((to) => {
    const token = getToken();
    if (!to.meta.public && !token) {
        return { path: '/login' };
    }
    if (token && (to.path === '/login' || to.path === '/register')) {
        return { path: '/' };
    }
    document.title = to.meta.title ? `${to.meta.title} - NovaRTC IM` : 'NovaRTC IM';
    return true;
});

export default router;
