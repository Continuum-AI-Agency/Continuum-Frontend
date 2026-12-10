'use client';

// One module whose body throws while drawing costs that body, never the canvas: the frame (title,
// menu, window chips) stays, and the card says it could not be drawn. The next read, or another
// window, is another chance: `resetKey` is what the body draws, and a new one clears the failure.

import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { moduleType: string; resetKey: unknown; fallback: ReactNode; children: ReactNode };
type State = { failed: boolean; resetKey: unknown };

export class BodyBoundary extends Component<Props, State> {
  state: State = { failed: false, resetKey: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return Object.is(props.resetKey, state.resetKey)
      ? null
      : { failed: false, resetKey: props.resetKey };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(`[live] module ${this.props.moduleType} could not be drawn`, error, info);
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
