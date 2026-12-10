import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred in the Recovery Bureau.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('TRACE AI ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F2E9] text-[#22221F] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-[#D5D1C6] p-8">
            <p className="font-mono text-xs tracking-widest uppercase text-[#C4512D] mb-2">
              Bureau Notice
            </p>
            <h1 className="font-serif text-2xl font-semibold mb-3">
              Investigation Record Interrupted
            </h1>
            <p className="text-sm text-[#66665D] leading-relaxed mb-6">
              A data access or network constraint interrupted this view. No records were lost.
            </p>
            <pre className="font-mono text-xs bg-[#F5F2E9] border border-[#D5D1C6] p-3 overflow-x-auto text-[#22221F] mb-6">
              {this.state.message}
            </pre>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#22221F] text-white text-sm font-medium hover:bg-[#C4512D] transition-colors cursor-pointer"
            >
              Reload Bureau
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
