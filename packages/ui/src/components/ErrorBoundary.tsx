import { Component, type ErrorInfo, type ReactNode } from 'react';

import { useUiTranslation } from '../i18n/instance';
import { Button } from './Button';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  fallbackHint?: string;
  fallbackReloadLabel?: string;
}

function ErrorFallback({
  title,
  hint,
  reloadLabel,
}: {
  title?: string;
  hint?: string;
  reloadLabel?: string;
}) {
  const { t } = useUiTranslation();
  return (
    <div className="glass-surface mx-auto mt-8 max-w-md p-6">
      <h1 className="text-lg font-semibold">{title ?? t('errorBoundary.title')}</h1>
      <p className="text-muted mt-2 text-sm">{hint ?? t('errorBoundary.hint')}</p>
      <div className="modal-actions mt-4">
        <Button variant="accent" onClick={() => window.location.reload()}>
          {reloadLabel ?? t('common.reload')}
        </Button>
      </div>
    </div>
  );
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          title={this.props.fallbackTitle}
          hint={this.props.fallbackHint}
          reloadLabel={this.props.fallbackReloadLabel}
        />
      );
    }
    return this.props.children;
  }
}
