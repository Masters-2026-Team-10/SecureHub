import { Component, type ReactNode } from "react";

type Props = { children: ReactNode; resetKey: string };
type State = { failed: boolean };

/** Catches a page that fails to load or render so the shell stays usable. */
export class PageErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidUpdate(previous: Props) {
    // Navigating to another page clears the error.
    if (this.state.failed && previous.resetKey !== this.props.resetKey)
      this.setState({ failed: false });
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="card" role="alert">
        <h1>This page could not be loaded</h1>
        <p>
          SecureHub may have been updated while this tab was open. Reload to get
          the latest version.
        </p>
        <button className="primary" onClick={() => window.location.reload()}>
          Reload SecureHub
        </button>
      </section>
    );
  }
}
