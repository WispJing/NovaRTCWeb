<script setup>
// 注册页（后端：/api/register，字段 userNum/username/password/email）
// 手机/邮箱验证码依赖短信邮件服务，后端待补，此处仅保留基础注册

import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { Button, Form, FormItem, Input, Notification, useForm } from 'animal-island-vue';
import AiPasswordInput from '@/components/animal/AiPasswordInput.vue';
import * as authApi from '@/api/auth.js';
import { pendingFeature } from '@/utils/pending.js';

const router = useRouter();

const [form] = useForm();
const loading = ref(false);

const formState = reactive({
    userNum: '',
    username: '',
    email: '',
    password: '',
    confirm: '',
});

const RULES = {
    userNum: [
        { required: true, message: '请输入用户编号' },
        { pattern: /^[A-Za-z0-9_]{3,20}$/, message: '3-20 位字母、数字或下划线' },
    ],
    username: [
        { required: true, message: '请输入昵称' },
        { max: 20, message: '昵称不超过 20 个字符' },
    ],
    email: [
        {
            // 邮箱选填：为空直接通过，填写了才校验格式
            validator: (_rule, value) => {
                const email = (value ?? '').trim();
                return !email || /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email)
                    ? true
                    : '邮箱格式不正确';
            },
        },
    ],
    password: [
        { required: true, message: '请输入密码' },
        { min: 6, message: '密码至少 6 位' },
    ],
    confirm: [
        { required: true, message: '请再次输入密码' },
        {
            validator: (_rule, value) => (value === formState.password ? true : '两次输入的密码不一致'),
        },
    ],
};

async function handleFinish(values) {
    // 防止按钮在 loading 渲染前被重复触发，避免同一份注册请求并发提交
    if (loading.value) return;
    loading.value = true;
    try {
        await authApi.register({
            userNum: values.userNum,
            username: values.username,
            password: values.password,
            email: values.email || undefined,
        });
        Notification.success({
            message: '注册成功',
            description: '请使用账号密码登录',
            position: 'topRight',
        });
        router.push('/login');
    } catch (error) {
        if (error && error.code === 409) {
            // request.js 已弹出错误提示，这里无需重复
        }
    } finally {
        loading.value = false;
    }
}
</script>

<template>
    <div class="register-page">
        <div class="register-card">
            <div class="register-card__logo">🌱</div>
            <h1 class="register-card__title">注册新账号</h1>
            <p class="register-card__subtitle">选择你的编号，搬进 NovaRTC 小岛</p>

            <Form
                :form="form"
                layout="vertical"
                :initial-values="formState"
                :rules="RULES"
                @finish="handleFinish"
            >
                <FormItem name="userNum" label="用户编号">
                    <Input v-model="formState.userNum" placeholder="登录账号，如 U1007" allow-clear />
                </FormItem>
                <FormItem name="username" label="昵称">
                    <Input v-model="formState.username" placeholder="展示给好友的名字" allow-clear />
                </FormItem>
                <FormItem name="email" label="邮箱（选填）">
                    <Input v-model="formState.email" placeholder="请输入邮箱（选填）" allow-clear />
                </FormItem>
                <FormItem name="password" label="密码">
                    <AiPasswordInput v-model="formState.password" placeholder="至少 6 位" allow-clear />
                </FormItem>
                <FormItem name="confirm" label="确认密码">
                    <AiPasswordInput v-model="formState.confirm" placeholder="再次输入密码" allow-clear />
                </FormItem>

                <Button type="primary" size="large" block html-type="submit" :loading="loading">
                    注 册
                </Button>
            </Form>

            <div class="register-card__footer">
                <a class="register-card__link" @click.prevent="pendingFeature('验证码注册')">验证码注册</a>
                <router-link class="register-card__link" to="/login">← 已有账号，去登录</router-link>
            </div>
        </div>
        <div class="register-page__ground" />
    </div>
</template>

<style lang="less" scoped>
.register-page {
    position: relative;
    display: flex;
    height: 100%;
    align-items: center;
    justify-content: center;
    overflow-y: auto;
    background-color: #a8ded2;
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

.register-card {
    position: relative;
    z-index: 1;
    width: 420px;
    margin: 24px 0;
    padding: 32px 36px 26px;
    background: var(--bg-content);
    border: 3px solid var(--border-strong);
    border-radius: var(--r-lg);
    box-shadow: 0 10px 0 rgba(61, 52, 40, 0.12);

    &__logo {
        text-align: center;
        font-size: 40px;
        line-height: 1;
    }

    &__title {
        margin: 10px 0 4px;
        text-align: center;
        font-size: 22px;
        font-weight: 900;
        color: var(--text);
    }

    &__subtitle {
        margin-bottom: 18px;
        text-align: center;
        font-size: 13px;
        color: var(--text-secondary);
    }

    &__footer {
        display: flex;
        align-items: center;
        justify-content: space-between;
        margin-top: 16px;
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
}
</style>
