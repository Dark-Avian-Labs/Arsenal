import path from 'path';

import { createApp as createKitApp } from '@dark-avian-labs/server-kit';
import express, { type RequestHandler } from 'express';

import {
  APP_ID,
  APP_NAME,
  APP_VERSION,
  LEGAL_PAGE_URL,
  NODE_ENV,
  PROJECT_ROOT,
  SECURE_COOKIES,
  TRUST_PROXY,
  WOR_IMAGES_DIR,
} from './config.ts';
import { contentTypeForImagePath, isAllowedImageExtension } from './imageMime.ts';
import { assertCodexReady } from './probes.ts';
import { apiRouter } from './routes/api.ts';
import { authRouter } from './routes/auth.ts';

export interface CreateAppOptions {
  metricsMiddleware?: RequestHandler;
  clientDir?: string;
}

export interface AppBundle {
  app: express.Express;
}

export function createApp(options: CreateAppOptions = {}): AppBundle {
  const bundle = createKitApp({
    appName: APP_NAME,
    appId: APP_ID,
    appVersion: APP_VERSION,
    projectRoot: PROJECT_ROOT,
    clientDir: options.clientDir,
    nodeEnv: NODE_ENV,
    trustProxy: TRUST_PROXY,
    secureCookies: SECURE_COOKIES,
    legalPageUrl: LEGAL_PAGE_URL,
    jsonLimit: '1mb',
    metricsMiddleware: options.metricsMiddleware,
    readiness: async () => {
      await assertCodexReady();
      return true;
    },
    mount(app) {
      app.use('/api', (_req, res, next) => {
        res.setHeader('Cache-Control', 'no-store');
        next();
      });

      app.use(
        '/wor-images',
        (req, res, next) => {
          const ext = path.extname(req.path).toLowerCase();
          if (!isAllowedImageExtension(ext)) {
            res.status(404).end();
            return;
          }
          next();
        },
        express.static(WOR_IMAGES_DIR, {
          maxAge: '7d',
          setHeaders(res, filePath) {
            const contentType = contentTypeForImagePath(filePath);
            if (contentType) {
              res.setHeader('Content-Type', contentType);
            } else {
              res.setHeader('Content-Type', 'application/octet-stream');
              res.setHeader('Content-Disposition', 'attachment');
            }
            if (filePath.toLowerCase().endsWith('.svg')) {
              res.setHeader('Content-Security-Policy', "sandbox; script-src 'none'");
            }
            res.setHeader('X-Content-Type-Options', 'nosniff');
          },
        }),
      );

      app.get('/login', (_req, res) => {
        res.redirect('/sign-in');
      });
      app.get('/auth/login', (_req, res) => {
        res.redirect('/sign-in');
      });
      app.get('/auth/legal', (_req, res) => {
        res.redirect(LEGAL_PAGE_URL);
      });
    },
  });

  bundle.apiRouter.use('/auth', authRouter);
  bundle.apiRouter.use(apiRouter);
  return { app: bundle.app };
}
