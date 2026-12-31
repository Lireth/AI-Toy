import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);

// 首屏渲染完成后的空闲时间预取搜索面板与拼音词典，降低首次打开搜索的等待
const preloadSearch = () => {
  void import('./services/pinyin').then((module) => module.ensurePinyin());
  void import('./components/search/GlobalSearch');
};
if (typeof window.requestIdleCallback === 'function') {
  window.requestIdleCallback(preloadSearch, { timeout: 4000 });
} else {
  window.setTimeout(preloadSearch, 2000);
}

// 仅生产构建注册 Service Worker，支持离线访问应用壳
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((error: unknown) => {
      console.warn('[AI-Toy] Service Worker 注册失败', error);
    });
  });
}
