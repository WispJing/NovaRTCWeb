import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';

// animal-island-vue 官方要求：入口统一引入一次样式（含字体）
import 'animal-island-vue/style';
import './styles/main.less';

const app = createApp(App);

app.use(createPinia());
app.use(router);

app.mount('#app');
