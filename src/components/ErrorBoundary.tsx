import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || '发生了意外错误，请刷新重试。',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Rimline ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen lab-canvas flex items-center justify-center p-6">
          <div className="max-w-lg w-full card-spotlight rounded-2xl p-6 space-y-4">
            <h2 className="font-display text-2xl font-bold text-white">
              数据同步或页面加载异常
            </h2>
            <p className="text-sm text-zinc-400 leading-relaxed">
              应用捕获到一个运行时错误（可能来自云端权限校验或网络中断）。您的本地训练计划不受影响。
            </p>
            <div className="bg-black/60 border border-white/10 rounded-xl p-3 text-xs font-mono text-zinc-300 break-all">
              {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="btn-shimmer px-4 py-2.5 text-sm font-semibold text-black bg-white hover:bg-zinc-200 rounded-xl transition-colors whitespace-nowrap"
            >
              重新加载应用
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
