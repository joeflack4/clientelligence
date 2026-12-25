import { Component, type ReactNode } from 'react';

/** Without this, one error in a screen leaves the whole page blank. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="signin">
        <div className="card">
          <h1>Something went wrong</h1>
          <p>What you saved is safe. Reload the page to carry on.</p>
          <button className="btn primary" onClick={() => window.location.reload()}>Reload</button>
        </div>
      </main>
    );
  }
}
