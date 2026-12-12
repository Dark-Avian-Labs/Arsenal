import { createAuthMeRouter } from '@dark-avian-labs/server-kit';
import { Router, type Request, type Response } from 'express';

import { APP_NAME } from '../config.ts';
import { accountsRouter, adminRouter } from './accounts.ts';
import { artifactsRouter } from './artifacts.ts';
import { gearRouter } from './gear.ts';
import { heroesRouter } from './heroes.ts';
import { importRouter } from './import.ts';
import { outfitRouter } from './outfit.ts';

export const apiRouter = Router();

apiRouter.get('/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', app: APP_NAME });
});

apiRouter.use('/auth', createAuthMeRouter());
apiRouter.use('/accounts', accountsRouter);
apiRouter.use('/admin', adminRouter);
apiRouter.use('/gear', gearRouter);
apiRouter.use('/artifacts', artifactsRouter);
apiRouter.use('/heroes', heroesRouter);
apiRouter.use('/outfit', outfitRouter);
apiRouter.use('/import', importRouter);
