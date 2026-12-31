import {
  ErrorBoundary,
  Layout,
  NotFoundPage,
  ProtectedRoute,
  SignInPage,
  SignUpPage,
} from '@dark-avian-labs/ui';
import { lazy } from 'react';
import { createBrowserRouter, createRoutesFromElements, Route } from 'react-router';

import { App } from '../App';
import { SentinelRouteSkeleton } from '../features/shell/skeletons';
import { APP_PATHS } from './paths';

const HistoryPage = lazy(() =>
  import('../features/home/Timeline').then((m) => ({ default: m.HistoryPage })),
);
const HomePage = lazy(() =>
  import('../features/home/HomePage').then((mod) => ({
    default: mod.HomePage,
  })),
);
const AppDetailPage = lazy(() =>
  import('../features/fleet/AppDetailPage').then((mod) => ({
    default: mod.AppDetailPage,
  })),
);
const ForgejoPage = lazy(() =>
  import('../features/forgejo/ForgejoPage').then((mod) => ({
    default: mod.ForgejoPage,
  })),
);

const LogsPage = lazy(() =>
  import('../features/logs/LogsPage').then((mod) => ({
    default: mod.LogsPage,
  })),
);

export const router = createBrowserRouter(
  createRoutesFromElements(
    <Route
      element={
        <ErrorBoundary>
          <App />
        </ErrorBoundary>
      }
    >
      <Route element={<Layout showSearch={false} suspenseFallback={<SentinelRouteSkeleton />} />}>
        <Route
          path={APP_PATHS.home}
          element={
            <ProtectedRoute requireAdmin pending={<SentinelRouteSkeleton />}>
              <HomePage />
            </ProtectedRoute>
          }
        />
        <Route
          path={APP_PATHS.history}
          element={
            <ProtectedRoute requireAdmin pending={<SentinelRouteSkeleton />}>
              <HistoryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={APP_PATHS.appDetail}
          element={
            <ProtectedRoute requireAdmin pending={<SentinelRouteSkeleton />}>
              <AppDetailPage />
            </ProtectedRoute>
          }
        />
        <Route
          path={APP_PATHS.forgejo}
          element={
            <ProtectedRoute requireAdmin pending={<SentinelRouteSkeleton />}>
              <ForgejoPage />
            </ProtectedRoute>
          }
        />
        <Route path={`${APP_PATHS.signIn}/*`} element={<SignInPage />} />
        <Route path={`${APP_PATHS.signUp}/*`} element={<SignUpPage />} />
        <Route
          path={APP_PATHS.logs}
          element={
            <ProtectedRoute requireAdmin pending={<SentinelRouteSkeleton />}>
              <LogsPage />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Route>,
  ),
);
