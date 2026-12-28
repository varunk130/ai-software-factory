import { Component, type ReactNode } from "react";

/** Shows a way back if a screen fails, instead of an empty page. */
export class Safety extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main>
        <section className="panel">
          <h1>This screen couldn't be shown</h1>
          <p>Reload the page to try again. A live job keeps running on your computer.</p>
          <p className="onward"><button className="main" onClick={() => location.reload()}>Reload</button><button onClick={() => { location.hash = "#/start"; location.reload(); }}>Back to the jobs</button></p>
        </section>
      </main>
    );
  }
}
