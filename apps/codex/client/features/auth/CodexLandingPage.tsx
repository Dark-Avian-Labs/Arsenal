import { Show } from '@clerk/react';
import { Navigate } from 'react-router';

import { AccountRequiredPage } from './AccountRequiredPage';
import { getAuthFallbackRedirect } from './authRedirect';

export function CodexLandingPage() {
  return (
    <>
      <Show when="signed-in">
        <Navigate to={getAuthFallbackRedirect()} replace />
      </Show>
      <Show when="signed-out">
        <AccountRequiredPage />
      </Show>
    </>
  );
}
