import { createAuthMeRouter } from '@dark-avian-labs/server-kit';

import { getCodexAppId } from '../core.ts';
import {
  CODEX_GAMES as REGISTRY_CODEX_GAMES,
  getGameMetadata,
  unknownGameMetadata,
} from '../games/metadataRegistry.ts';

const FALLBACK_CODEX_GAMES = ['warframe', 'epic7', 'wor'] as const;
const CODEX_GAMES = REGISTRY_CODEX_GAMES.length > 0 ? REGISTRY_CODEX_GAMES : FALLBACK_CODEX_GAMES;

export const authRouter = createAuthMeRouter({
  extend: () => ({
    app: getCodexAppId(),
    apps: CODEX_GAMES.map((id) => {
      const metadata = getGameMetadata(id) ?? {
        ...unknownGameMetadata,
        url: `/${id}`,
      };
      return { id, ...metadata };
    }),
  }),
});

authRouter.post('/logout', (_req, res) => {
  res.json({ ok: true, next: '/' });
});
