import { Component, type ErrorInfo, type ReactNode } from 'react';

import { useUiTranslation } from '../i18n/instance';

type State = { hasError: boolean };

function ChunkErrorFallback() {
  const { t } = useUiTranslation();
  return (
    <div
      className="flex min-h-[40vh] flex-col items-center justify-center gap-3 px-6 text-center"
      role="alert"
    >
      <p className="text-muted text-sm">{t('errorBoundary.chunk')}</p>
      <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
        {t('common.reload')}
      </button>
    </div>
  );
}

function isChunkLoadError(error: Error): boolean {
  return (
    error.name === 'ChunkLoadError' ||
    /Loading chunk .* failed/i.test(error.message) ||
    /Failed to fetch dynamically imported module/i.test(error.message) ||
    /ChunkLoadError/i.test(error.message)
  );
}

export class ChunkErrorBoundary extends Component<{ children: ReactNode }, State> {
  public state: State = { hasError: false };

  public static getDerivedStateFromError(error: Error): State | null {
    return isChunkLoadError(error) ? { hasError: true } : null;
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    if (!isChunkLoadError(error)) throw error;
    console.error('Chunk load failed', error, info);
  }

  public render() {
    if (!this.state.hasError) return this.props.children;
    return <ChunkErrorFallback />;
  }
}
