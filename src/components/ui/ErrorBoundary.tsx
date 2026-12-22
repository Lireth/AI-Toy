import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Download, RotateCw } from 'lucide-react';
import { STORAGE_KEY } from '../../constants';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[AI-Toy] 界面渲染异常', error, info.componentStack);
  }

  private downloadRawBackup = () => {
    const raw = localStorage.getItem(STORAGE_KEY) || '{}';
    const blob = new Blob([raw], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-toy-emergency-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F3E8] p-6 text-[#171717]">
        <div className="max-w-md rounded-2xl border-2 border-[#171717] bg-white p-7 text-center shadow-[6px_6px_0_#171717]">
          <p className="font-mono text-xs font-bold">AI-TOY · SAFE MODE</p>
          <h1 className="mt-2 text-2xl font-black">页面遇到了一点小意外</h1>
          <p className="mt-2 text-sm text-[#625E54]">你的数据已持久化保存在浏览器 LocalStorage 中。可以先下载一份原始备份，然后重新加载页面。</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={this.downloadRawBackup} className="nb-btn text-xs"><Download className="h-4 w-4" />下载原始数据</button>
            <button type="button" onClick={() => { window.location.hash = '#/'; window.location.reload(); }} className="nb-btn-accent text-xs"><RotateCw className="h-4 w-4" />重新加载</button>
          </div>
        </div>
      </div>
    );
  }
}
