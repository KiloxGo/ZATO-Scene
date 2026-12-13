import { Component, StrictMode } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./styles.css";
import "./scriptEditor.css";
import "./workspace.css";
import "./videoExport.css";

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("编辑器运行时错误", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="game-shell notranslate" translate="no">
        <section className="workspace-error" role="alert">
          <h1>编辑器遇到了一个界面错误</h1>
          <p>已保存的作品仍保留在本机。可重新载入尝试恢复，尚未保存的修改可能无法恢复。</p>
          <button type="button" onClick={() => window.location.reload()}>重新载入编辑器</button>
          <details><summary>错误信息</summary><code>{this.state.error.message}</code></details>
        </section>
        <img className="site-corner-logo" src="/brand/zato-game-scene-generator.png" alt="Z.A.T.O. Game Scene Generator" />
      </main>
    );
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
