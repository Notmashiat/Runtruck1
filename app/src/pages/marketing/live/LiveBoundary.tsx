// Around the whole live demo (its state, its bridge to the journey, its
// routers): if anything in it fails, the website goes on without it, the
// panes of glass left empty, instead of the error taking the page down.
import { Component, type ReactNode } from 'react';

export class LiveBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.warn('The live demo stopped:', error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
