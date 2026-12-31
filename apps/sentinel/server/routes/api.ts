import { createAuthMeRouter, requireAdmin } from '@dark-avian-labs/server-kit';
import { Router, type Request, type Response } from 'express';

import { actionsRouter } from '../actions/routes.ts';
import { sentinelAdminLog } from '../adminLog.ts';
import { APP_NAME } from '../config.ts';
import { fleetRouter } from '../metrics/fleetRoute.ts';
import { timelineRouter } from '../metrics/timeline.ts';

export const apiRouter = Router();

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', app: APP_NAME });
});

apiRouter.use('/admin/logs', requireAdmin, sentinelAdminLog.router());
apiRouter.use('/auth', createAuthMeRouter());
apiRouter.use('/fleet', fleetRouter);
apiRouter.use('/actions', actionsRouter);
apiRouter.use('/timeline', timelineRouter);
