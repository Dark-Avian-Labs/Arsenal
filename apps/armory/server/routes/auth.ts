import { createAuthMeRouter } from '@dark-avian-labs/server-kit';
import type { Router } from 'express';

import { hasActiveArmoryUser, syncArmoryUserFromClerk } from '../auth/armoryUsers.ts';

export const authRouter: Router = createAuthMeRouter({
  async extend(_req, { userId }) {
    if (!hasActiveArmoryUser(userId)) {
      await syncArmoryUserFromClerk(userId);
    }
  },
});
