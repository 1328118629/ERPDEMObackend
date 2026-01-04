import React, { Component, ErrorInfo, ReactNode } from "react";
import { Button, Card } from "../ui/components/SharedUI";

interface ErrorBoundaryProps {
  children?: ReactNode; 
  moduleName?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * 🛡️ ErrorBoundary
 * Handles runtime crashes in dynamic modules and provides a recovery UI.
 */
// Fix: Explicitly importing and extending Component from react ensures TypeScript recognizes inherited properties.
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    // Fix: state property is correctly recognized as inherited from Component.
    this.state = {
        hasError: false,
        error: null,
    };
  }

  // Standard React lifecycle method for determining state after an error occurs.
  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  // Catch the error and log it for diagnostics.
  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    // Fix: props property is correctly recognized as inherited from Component.
    const { moduleName } = this.props;
    console.error(`[Nexus Kernel] Module '${moduleName || 'Unknown'}' Crashed:`, error, errorInfo);
  }

  // Handler to clear error state and reset the application state.
  private handleReset = () => {
    // Fix: setState method is correctly recognized as inherited from Component.
    this.setState({ hasError: false, error: null });
    window.location.reload(); 
  };

  public render(): ReactNode {
    // Fix: state and props are correctly recognized as inherited members.
    const { hasError, error } = this.state;
    const { moduleName, children } = this.props;

    if (hasError) {
      return (
        <div className="h-full w-full flex items-center justify-center p-10 animate-in fade-in">
            <Card className="max-w-md w-full border-l-4 border-l-rose-500 bg-rose-50/20 shadow-xl">
                <div className="flex items-start gap-4 mb-4">
                    <div className="p-3 bg-rose-100 text-rose-600 rounded-full text-xl">💥</div>
                    <div>
                        <h2 className="text-lg font-bold text-slate-900">Module Malfunction</h2>
                        <p className="text-sm text-slate-500 mt-1">
                            The <span className="font-mono font-bold text-slate-700">{moduleName || 'System'}</span> module encountered a critical error.
                        </p>
                    </div>
                </div>
                
                <div className="bg-slate-900 text-slate-300 p-3 rounded text-[10px] font-mono mb-6 overflow-auto max-h-32">
                    {error?.message || "Unknown Error"}
                </div>

                <div className="flex gap-3 justify-end">
                    <Button variant="outline" onClick={() => (window.location.href = "/")}>Return Home</Button>
                    <Button variant="primary" className="bg-rose-600 border-rose-600" onClick={this.handleReset}>Restart Kernel</Button>
                </div>
            </Card>
        </div>
      );
    }

    return children;
  }
}