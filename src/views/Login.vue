<script setup>
// 登录页：账号密码 + 记住我 + 忘记密码/扫码登录入口
// 后端仅支持账号密码登录，忘记密码与扫码登录保留按钮、点击提示待补

import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Button, Checkbox, Form, FormItem, Input, Notification, useForm } from 'animal-island-vue';
import { useUserStore } from '@/stores/user.js';
import { getLoginAccount } from '@/utils/storage.js';
import { pendingFeature } from '@/utils/pending.js';

const router = useRouter();
const userStore = useUserStore();

const [form] = useForm();
const loading = ref(false);

const remembered = getLoginAccount();
const remember = ref(remembered ? ['remember'] : []);

const formState = reactive({
    userNum: remembered || '',
    password: '',
});

const RULES = {
    userNum: [{ required: true, message: '请输入账号' }],
    password: [{ required: true, message: '请输入密码' }],
};

async function handleFinish(values) {
    loading.value = true;
    try {
        await userStore.login({
            userNum: values.userNum,
            password: values.password,
            remember: remember.value.includes('remember'),
        });
        Notification.success({ message: '登录成功', description: '欢迎来到 NovaRTC 小岛', position: 'topRight' });
        router.push('/');
    } catch {
        // request.js 已统一提示错误
    } finally {
        loading.value = false;
    }
}
</script>

<template>
    <div class="login-page">
        <div class="login-card">
            <div class="login-card__logo">🏝️</div>
            <h1 class="login-card__title">NovaRTC IM</h1>
            <p class="login-card__subtitle">登录你的小岛，和好友聊天吧</p>

            <Form
                :form="form"
                layout="vertical"
                :initial-values="formState"
                :rules="RULES"
                @finish="handleFinish"
            >
                <FormItem name="userNum" label="账号">
                    <Input v-model="formState.userNum" size="large" placeholder="用户编号，如 U1001" allow-clear />
                </FormItem>
                <FormItem name="password" label="密码">
                    <Input
                        v-model="formState.password"
                        size="large"
                        type="password"
                        placeholder="请输入密码"
                        allow-clear
                    />
                </FormItem>

                <div class="login-card__row">
                    <Checkbox
                        v-model="remember"
                        size="small"
                        :options="[{ label: '记住账号', value: 'remember' }]"
                    />
                    <a class="login-card__link" @click.prevent="pendingFeature('忘记密码')">
                        忘记密码？
                    </a>
                </div>

                <Button type="primary" size="large" block html-type="submit" :loading="loading">
                    登 录
                </Button>
            </Form>

            <div class="login-card__footer">
                <a class="login-card__link" @click.prevent="pendingFeature('扫码登录')">📱 扫码登录</a>
                <router-link class="login-card__link" to="/register">注册新账号 →</router-link>
            </div>
        </div>
        <div class="login-page__ground" />
    </div>
</template>

<style lang="less" scoped>
.login-page {
    position: relative;
    display: flex;
    height: 100%;
    align-items: center;
    justify-content: center;
    background-color: #a8ded2;
    // 动森标志性波点背景
    background-image: radial-gradient(rgba(255, 255, 255, 0.35) 6px, transparent 6px);
    background-size: 42px 42px;

    &__ground {
        position: absolute;
        left: 0;
        right: 0;
        bottom: 0;
        height: 90px;
        background: #8ac68a;
        border-top: 4px solid #6fae6f;
    }
}

.login-card {
    position: relative;
    z-index: 1;
    width: 400px;
    padding: 36px 36px 28px;
    background: var(--bg-content);
    border: 3px solid var(--border-strong);
    border-radius: var(--r-lg);
    box-shadow: 0 10px 0 rgba(61, 52, 40, 0.12);

    &__logo {
        text-align: center;
        font-size: 44px;
        line-height: 1;
        filter: drop-shadow(0 3px 2px rgba(61, 52, 40, 0.15));
    }

    &__title {
        margin: 12px 0 4px;
        text-align: center;
        font-size: 24px;
        font-weight: 900;
        letter-spacing: 0.02em;
        color: var(--text);
    }

    &__subtitle {
        margin-bottom: 22px;
        text-align: center;
        font-size: 13px;
        color: var(--text-secondary);
    }

    &__row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-bottom: 16px;
    }

    &__link {
        font-size: 13px;
        font-weight: 700;
        color: var(--primary-active);
        cursor: pointer;

        &:hover {
            color: var(--primary);
        }
    }

    &__footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-top: 18px;
    }
}
</style>
