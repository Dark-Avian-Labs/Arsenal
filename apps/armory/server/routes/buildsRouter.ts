import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import {
  DELETED_USER_LABEL,
  getOwnerDisplayName,
  getOwnerUsernames,
  resolveOwnerUsernames,
  resolveClerkUserIdByUsername,
} from '../auth/armoryUsers.ts';
import { getClerkUserId } from '../auth/clerkUser.ts';
import { getClerkAuthState } from '../auth/middleware.ts';
import { canReadBuild, loadoutGrantsBuild } from '../buildAccess.ts';
import { renderBuildCardSvg } from '../buildCard.ts';
import { bustCatalogResponseCache, sendCachedCatalogJson } from '../cache/catalogResponseCache.ts';
import { getCatalogDb, getUserDb } from '../db/connection.ts';
import {
  buildReadAccessContext,
  parseVisibility,
  resolveShareTokenForVisibility,
} from '../visibilityTokens.ts';
import {
  BUILD_SELECT_LIST,
  BUILD_SELECT_LIST_FROM_B,
  COPY_PREFIX,
  MAX_BUILDS_PER_USER,
  MAX_LOADOUTS_PER_USER,
  MAX_NAME_LENGTH,
  countUserBuilds,
  fetchPublicLoadoutsForUser,
  normalizeUserDescription,
  parseListPagination,
  parseNumericId,
  sendInternalError,
  toBuildListItem,
  toBuildResponse,
  type BuildRow,
} from './apiShared.ts';
import {
  EquipmentTypeSchema,
  MAX_EQUIPMENT_UNIQUE_NAME_LENGTH,
  ModConfigSchema,
} from './modConfigValidation.ts';
import { BuildUpdateBodySchema, UserContentNameSchema } from './userContentSchemas.ts';

function canReadBuildForRequest(
  db: ReturnType<typeof getUserDb>,
  req: Request,
  row: BuildRow,
  context: ReturnType<typeof buildReadAccessContext>,
): boolean {
  if (canReadBuild(row, context)) return true;
  const loadoutId = parseNumericId(req.query.loadout as string | string[] | undefined);
  if (loadoutId === null || context.shareToken === null) return false;
  const loadout = db
    .prepare(
      `SELECT l.clerk_user_id, l.visibility, l.share_token
       FROM loadouts l
       INNER JOIN loadout_builds lb ON lb.loadout_id = l.id
       WHERE l.id = ? AND lb.build_id = ?`,
    )
    .get(loadoutId, row.id) as
    | { clerk_user_id: string; visibility: string | null; share_token: string | null }
    | undefined;
  return loadout !== undefined && loadoutGrantsBuild(loadout, row, context.shareToken);
}

const BuildCreateBodySchema = z.object({
  name: UserContentNameSchema,
  equipment_type: EquipmentTypeSchema,
  equipment_unique_name: z.string().trim().min(1).max(MAX_EQUIPMENT_UNIQUE_NAME_LENGTH),
  mod_config: z.unknown(),
  visibility: z.unknown().optional(),
  description: z.unknown().optional(),
});

const PUBLIC_BUILDS_CATALOG_CACHE_KEY = 'builds:public-catalog';
const PUBLIC_BUILDS_CATALOG_TTL_MS = 30_000;

function notePublicBuildsCatalogChanged(): void {
  bustCatalogResponseCache(PUBLIC_BUILDS_CATALOG_CACHE_KEY);
}

export const buildsRouter: Router = Router();

buildsRouter.get('/users/:username/builds', async (req: Request, res: Response) => {
  try {
    const username = String(req.params.username ?? '').trim();
    if (!username) {
      res.status(400).json({ error: 'username is required' });
      return;
    }
    const clerkUserId = resolveClerkUserIdByUsername(username);
    if (!clerkUserId) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const { limit, offset } = parseListPagination(req);
    const db = getUserDb();
    const rows = db
      .prepare(
        `SELECT ${BUILD_SELECT_LIST} FROM builds
         WHERE clerk_user_id = ? AND visibility = 'public'
         ORDER BY updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(clerkUserId, limit, offset) as BuildRow[];
    const ownerUsernames = await resolveOwnerUsernames([clerkUserId]);
    const loadouts = fetchPublicLoadoutsForUser(db, clerkUserId, ownerUsernames, {
      limit: MAX_LOADOUTS_PER_USER,
      offset: 0,
    });
    res.json({
      owner_user_id: clerkUserId,
      owner_username: getOwnerDisplayName(clerkUserId, ownerUsernames),
      builds: rows.map((row) => toBuildListItem(row, ownerUsernames)),
      loadouts,
      limit,
      offset,
    });
  } catch (err) {
    sendInternalError(res, 'users.buildsByUsername', err);
  }
});

buildsRouter.get('/builds', (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const clerkUserId = getClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const { limit, offset } = parseListPagination(req, {
      defaultLimit: MAX_BUILDS_PER_USER,
      max: MAX_BUILDS_PER_USER,
    });
    const rows = db
      .prepare(
        `SELECT ${BUILD_SELECT_LIST} FROM builds WHERE clerk_user_id = ? ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
      )
      .all(clerkUserId, limit, offset) as BuildRow[];

    const builds = rows.map((row) => toBuildResponse(row, true));

    res.json({ builds, limit, offset });
  } catch (err) {
    sendInternalError(res, 'builds.list', err);
  }
});

buildsRouter.get('/builds/catalog', (req: Request, res: Response) => {
  try {
    sendCachedCatalogJson(
      req,
      res,
      PUBLIC_BUILDS_CATALOG_CACHE_KEY,
      () => {
        const db = getUserDb();
        const rows = db
          .prepare(
            `SELECT equipment_type, equipment_unique_name, COUNT(*) AS build_count
             FROM builds
             WHERE visibility = 'public'
             GROUP BY equipment_type, equipment_unique_name
             ORDER BY equipment_type ASC, equipment_unique_name ASC`,
          )
          .all() as Array<{
          equipment_type: string;
          equipment_unique_name: string;
          build_count: number;
        }>;
        return { entries: rows };
      },
      { ttlMs: PUBLIC_BUILDS_CATALOG_TTL_MS, cacheControl: 'public, max-age=30' },
    );
  } catch (err) {
    sendInternalError(res, 'builds.catalog', err);
  }
});

buildsRouter.get('/builds/by-user', async (req: Request, res: Response) => {
  try {
    const db = getUserDb();

    const userIdRaw = req.query.clerk_user_id;
    const clerkUserId =
      typeof userIdRaw === 'string' && userIdRaw.trim() !== '' ? userIdRaw.trim() : null;
    if (!clerkUserId) {
      res.status(400).json({ error: 'clerk_user_id is required' });
      return;
    }
    if (!/^user_[A-Za-z0-9]+$/.test(clerkUserId)) {
      res.status(400).json({ error: 'Invalid clerk_user_id' });
      return;
    }

    const { limit, offset } = parseListPagination(req);
    const rows = db
      .prepare(
        `SELECT ${BUILD_SELECT_LIST} FROM builds
         WHERE clerk_user_id = ? AND visibility = 'public'
         ORDER BY updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(clerkUserId, limit, offset) as BuildRow[];

    // Only ids that own public builds may cost a Clerk lookup.
    const ownerUsernames =
      rows.length > 0
        ? await resolveOwnerUsernames([clerkUserId])
        : getOwnerUsernames([clerkUserId]);
    const loadouts = fetchPublicLoadoutsForUser(db, clerkUserId, ownerUsernames, {
      limit: MAX_LOADOUTS_PER_USER,
      offset: 0,
    });

    res.json({
      owner_user_id: clerkUserId,
      owner_username: getOwnerDisplayName(clerkUserId, ownerUsernames),
      builds: rows.map((row) => toBuildListItem(row, ownerUsernames)),
      loadouts,
      limit,
      offset,
    });
  } catch (err) {
    sendInternalError(res, 'builds.byUser', err);
  }
});

buildsRouter.get('/builds/by-equipment', async (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const sessionUserId = getClerkUserId(req);

    const equipmentType =
      typeof req.query.equipment_type === 'string' ? req.query.equipment_type.trim() : '';
    const equipmentUniqueName =
      typeof req.query.equipment_unique_name === 'string'
        ? req.query.equipment_unique_name.trim()
        : '';

    if (!equipmentType || !equipmentUniqueName) {
      res.status(400).json({ error: 'equipment_type and equipment_unique_name are required' });
      return;
    }

    const { limit, offset } = parseListPagination(req);
    const rows = db
      .prepare(
        `SELECT ${BUILD_SELECT_LIST} FROM builds
         WHERE equipment_type = ? AND equipment_unique_name = ?
           AND visibility = 'public'
         ORDER BY updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(equipmentType, equipmentUniqueName, limit, offset) as BuildRow[];

    const ownerUsernames = await resolveOwnerUsernames(rows.map((r) => r.clerk_user_id));

    const loadoutRows = db
      .prepare(
        `SELECT DISTINCT l.id, l.name, l.clerk_user_id, l.visibility, l.updated_at
         FROM loadouts l
         INNER JOIN loadout_builds lb ON lb.loadout_id = l.id
         INNER JOIN builds b ON b.id = lb.build_id
         WHERE b.equipment_type = ? AND b.equipment_unique_name = ?
           AND (COALESCE(b.visibility, 'private') = 'public' OR b.clerk_user_id = ?)
           AND (COALESCE(l.visibility, 'private') = 'public' OR l.clerk_user_id = ?)
         ORDER BY l.updated_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(
        equipmentType,
        equipmentUniqueName,
        sessionUserId ?? '',
        sessionUserId ?? '',
        limit,
        offset,
      ) as Array<{
      id: number;
      name: string;
      clerk_user_id: string;
      visibility: string | null;
      updated_at: string;
    }>;

    const loadoutOwnerNames = await resolveOwnerUsernames(loadoutRows.map((r) => r.clerk_user_id));
    const loadouts = loadoutRows.map((row) => ({
      id: String(row.id),
      name: row.name,
      owner_user_id: row.clerk_user_id,
      owner_username: getOwnerDisplayName(row.clerk_user_id, loadoutOwnerNames),
      owner_deleted: loadoutOwnerNames.get(row.clerk_user_id) === DELETED_USER_LABEL,
      visibility: row.visibility ?? 'private',
      updated_at: row.updated_at,
      is_own: sessionUserId != null && row.clerk_user_id === sessionUserId,
    }));

    res.json({
      builds: rows.map((row) => toBuildListItem(row, ownerUsernames)),
      loadouts,
      limit,
      offset,
    });
  } catch (err) {
    sendInternalError(res, 'builds.byEquipment', err);
  }
});

buildsRouter.get('/builds/favorites', (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const clerkUserId = getClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const isAdmin = getClerkAuthState(req).isArmoryAdmin;
    const { limit, offset } = parseListPagination(req, {
      defaultLimit: MAX_BUILDS_PER_USER,
      max: MAX_BUILDS_PER_USER,
    });
    const rows = db
      .prepare(
        `SELECT ${BUILD_SELECT_LIST_FROM_B}
         FROM builds b
         INNER JOIN build_favorites f ON f.build_id = b.id
         WHERE f.clerk_user_id = ?
           AND (? = 1 OR b.visibility = 'public' OR b.clerk_user_id = ?)
         ORDER BY f.created_at DESC
         LIMIT ? OFFSET ?`,
      )
      .all(clerkUserId, isAdmin ? 1 : 0, clerkUserId, limit, offset) as BuildRow[];

    const builds = rows.map((row) => toBuildResponse(row));

    res.json({ builds, limit, offset });
  } catch (err) {
    sendInternalError(res, 'builds.favorites.list', err);
  }
});

buildsRouter.post('/builds/:id/favorite', (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const clerkUserId = getClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const id = parseNumericId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid build id' });
      return;
    }

    const row = db.prepare(`SELECT ${BUILD_SELECT_LIST} FROM builds WHERE id = ?`).get(id) as
      | BuildRow
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const authState = getClerkAuthState(req);
    const readContext = buildReadAccessContext(req, clerkUserId, authState.isArmoryAdmin);
    if (!canReadBuild(row, readContext)) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    db.prepare(
      `INSERT OR IGNORE INTO build_favorites (clerk_user_id, build_id, created_at)
       VALUES (?, ?, datetime('now'))`,
    ).run(clerkUserId, id);

    res.json({ success: true, favorited: true });
  } catch (err) {
    sendInternalError(res, 'builds.favorite.add', err);
  }
});

buildsRouter.delete('/builds/:id/favorite', (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const clerkUserId = getClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const id = parseNumericId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid build id' });
      return;
    }

    db.prepare('DELETE FROM build_favorites WHERE clerk_user_id = ? AND build_id = ?').run(
      clerkUserId,
      id,
    );

    res.json({ success: true, favorited: false });
  } catch (err) {
    sendInternalError(res, 'builds.favorite.remove', err);
  }
});

buildsRouter.get('/builds/:id/loadouts', async (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const id = parseNumericId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid build id' });
      return;
    }

    const uid = getClerkUserId(req);
    const buildRow = db.prepare(`SELECT ${BUILD_SELECT_LIST} FROM builds WHERE id = ?`).get(id) as
      | BuildRow
      | undefined;
    const authState = getClerkAuthState(req);
    const readContext = buildReadAccessContext(req, uid, authState.isArmoryAdmin);
    if (!buildRow || !canReadBuildForRequest(db, req, buildRow, readContext)) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const rows = db
      .prepare(
        `SELECT l.id, l.name, l.clerk_user_id, l.visibility
         FROM loadout_builds lb
         INNER JOIN loadouts l ON l.id = lb.loadout_id
         WHERE lb.build_id = ?
           AND (l.visibility = 'public' OR (? IS NOT NULL AND l.clerk_user_id = ?))
         ORDER BY l.updated_at DESC`,
      )
      .all(id, uid, uid) as Array<{
      id: number;
      name: string;
      clerk_user_id: string;
      visibility: string;
    }>;

    const ownerUsernames = await resolveOwnerUsernames(rows.map((r) => r.clerk_user_id));
    const loadouts = rows.map((row) => ({
      id: String(row.id),
      name: row.name,
      owner_user_id: row.clerk_user_id,
      owner_username: getOwnerDisplayName(row.clerk_user_id, ownerUsernames),
      owner_deleted: ownerUsernames.get(row.clerk_user_id) === DELETED_USER_LABEL,
      is_own: row.clerk_user_id === uid,
    }));

    res.json({ loadouts });
  } catch (err) {
    sendInternalError(res, 'builds.loadouts', err);
  }
});

buildsRouter.get('/builds/:id/card.svg', async (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const id = parseNumericId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid build id' });
      return;
    }

    const row = db.prepare(`SELECT ${BUILD_SELECT_LIST} FROM builds WHERE id = ?`).get(id) as
      | BuildRow
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const access = buildReadAccessContext(
      req,
      getClerkUserId(req),
      getClerkAuthState(req).isArmoryAdmin,
    );
    if (!canReadBuildForRequest(db, req, row, access)) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const ownerUsernames = await resolveOwnerUsernames([row.clerk_user_id]);
    let equipmentName = row.equipment_type;
    try {
      const cat = getCatalogDb()
        .prepare(
          `SELECT name FROM warframes WHERE unique_name = ?
           UNION ALL SELECT name FROM weapons WHERE unique_name = ?
           UNION ALL SELECT name FROM companions WHERE unique_name = ?
           LIMIT 1`,
        )
        .get(row.equipment_unique_name, row.equipment_unique_name, row.equipment_unique_name) as
        | { name: string | null }
        | undefined;
      if (cat?.name) equipmentName = cat.name;
    } catch {
      // Fallback to equipment type label if catalog unavailable.
    }

    const svg = renderBuildCardSvg({
      buildName: row.name,
      equipmentName,
      equipmentType: row.equipment_type,
      ownerName: getOwnerDisplayName(row.clerk_user_id, ownerUsernames) ?? 'Tenno',
      description: row.description ?? null,
      modConfigRaw: row.mod_config,
    });

    res.setHeader(
      'Cache-Control',
      row.visibility === 'public' ? 'public, max-age=300' : 'private, no-store',
    );
    res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
    res.send(svg);
  } catch (err) {
    sendInternalError(res, 'builds.card', err);
  }
});

buildsRouter.get('/builds/:id', async (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const id = parseNumericId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid build id' });
      return;
    }

    const row = db.prepare(`SELECT ${BUILD_SELECT_LIST} FROM builds WHERE id = ?`).get(id) as
      | BuildRow
      | undefined;
    if (!row) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const sessionUserId = getClerkUserId(req);
    const isOwner = row.clerk_user_id === sessionUserId;
    const authState = getClerkAuthState(req);
    const isGameAdmin = authState.isArmoryAdmin;
    const accessContext = buildReadAccessContext(req, sessionUserId, isGameAdmin);
    if (!canReadBuildForRequest(db, req, row, accessContext)) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const canEdit = isOwner || isGameAdmin;
    const ownerUsernames = await resolveOwnerUsernames([row.clerk_user_id]);
    const isFavorited =
      sessionUserId != null
        ? Boolean(
            db
              .prepare(
                'SELECT 1 FROM build_favorites WHERE clerk_user_id = ? AND build_id = ? LIMIT 1',
              )
              .get(sessionUserId, id),
          )
        : false;

    res.json({
      build: toBuildResponse(row, isOwner || isGameAdmin),
      owner_user_id: row.clerk_user_id,
      owner_username: getOwnerDisplayName(row.clerk_user_id, ownerUsernames),
      owner_deleted: ownerUsernames.get(row.clerk_user_id) === DELETED_USER_LABEL,
      is_owner: isOwner,
      can_edit: canEdit,
      is_favorited: isFavorited,
    });
  } catch (err) {
    sendInternalError(res, 'builds.getById', err);
  }
});

buildsRouter.post('/builds', (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const clerkUserId = getClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const bodyResult = BuildCreateBodySchema.safeParse(req.body);
    if (!bodyResult.success) {
      res.status(400).json({ error: 'Invalid build payload' });
      return;
    }

    const { name, equipment_type, equipment_unique_name, mod_config } = bodyResult.data;
    const visRaw = bodyResult.data.visibility;
    const visibility = parseVisibility(visRaw);
    const shareToken = resolveShareTokenForVisibility(undefined, visibility, null);
    const description = normalizeUserDescription(bodyResult.data.description);

    const modConfigResult = ModConfigSchema.safeParse(mod_config);
    if (!modConfigResult.success) {
      res.status(400).json({ error: 'Invalid mod_config' });
      return;
    }

    if (countUserBuilds(db, clerkUserId) >= MAX_BUILDS_PER_USER) {
      res.status(403).json({
        error: `Build limit reached (max ${MAX_BUILDS_PER_USER} per user)`,
      });
      return;
    }

    const result = db
      .prepare(
        `INSERT INTO builds (clerk_user_id, name, equipment_type, equipment_unique_name, mod_config, visibility, description, share_token, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`,
      )
      .run(
        clerkUserId,
        name,
        equipment_type,
        equipment_unique_name,
        JSON.stringify(modConfigResult.data),
        visibility,
        description,
        shareToken,
      );

    notePublicBuildsCatalogChanged();
    res.json({ success: true, id: result.lastInsertRowid });
  } catch (err) {
    sendInternalError(res, 'builds.create', err);
  }
});

buildsRouter.put('/builds/:id', (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const clerkUserId = getClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const id = parseNumericId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid build id' });
      return;
    }
    const bodyResult = BuildUpdateBodySchema.safeParse(req.body);
    if (!bodyResult.success) {
      const nameIssue = bodyResult.error.issues.some((issue) => issue.path[0] === 'name');
      res.status(400).json({ error: nameIssue ? 'Invalid name' : 'Invalid build payload' });
      return;
    }
    const { name: sanitizedName, mod_config, visibility: visRaw } = bodyResult.data;
    const modConfigResult = ModConfigSchema.safeParse(mod_config);
    if (!modConfigResult.success) {
      res.status(400).json({ error: 'Invalid mod_config' });
      return;
    }
    const bodyRecord = req.body as Record<string, unknown>;
    const hasVisibility = Object.prototype.hasOwnProperty.call(bodyRecord, 'visibility');

    const authState = getClerkAuthState(req);
    const isGameAdmin = authState.isArmoryAdmin;

    const existing = isGameAdmin
      ? (db.prepare('SELECT visibility, share_token FROM builds WHERE id = ?').get(id) as
          | { visibility: string | null; share_token: string | null }
          | undefined)
      : (db
          .prepare('SELECT visibility, share_token FROM builds WHERE id = ? AND clerk_user_id = ?')
          .get(id, clerkUserId) as
          | { visibility: string | null; share_token: string | null }
          | undefined);
    if (!existing) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const visibility = hasVisibility
      ? parseVisibility(visRaw)
      : parseVisibility(existing.visibility, 'private');
    const shareToken = hasVisibility
      ? resolveShareTokenForVisibility(existing.visibility, visibility, existing.share_token)
      : existing.share_token;
    const hasDescription = Object.prototype.hasOwnProperty.call(bodyRecord, 'description');
    const description = hasDescription
      ? normalizeUserDescription(bodyRecord.description)
      : undefined;

    let sql = 'UPDATE builds SET name = ?, mod_config = ?';
    const params: Array<string | number | null> = [
      sanitizedName,
      JSON.stringify(modConfigResult.data),
    ];
    if (hasVisibility) {
      sql += ', visibility = ?, share_token = ?';
      params.push(visibility, shareToken);
    }
    if (description !== undefined) {
      sql += ', description = ?';
      params.push(description);
    }
    sql += ", updated_at = datetime('now') WHERE id = ?";
    params.push(id);
    if (!isGameAdmin) {
      sql += ' AND clerk_user_id = ?';
      params.push(clerkUserId);
    }

    const result = db.prepare(sql).run(...params);

    if (result.changes < 1) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    notePublicBuildsCatalogChanged();
    res.json({ success: true });
  } catch (err) {
    sendInternalError(res, 'builds.update', err);
  }
});

buildsRouter.delete('/builds/:id', (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const clerkUserId = getClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const id = parseNumericId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid build id' });
      return;
    }
    const authState = getClerkAuthState(req);
    const isGameAdmin = authState.isArmoryAdmin;

    const changes = db.transaction(() => {
      const row = isGameAdmin
        ? (db.prepare('SELECT id FROM builds WHERE id = ?').get(id) as { id: number } | undefined)
        : (db
            .prepare('SELECT id FROM builds WHERE id = ? AND clerk_user_id = ?')
            .get(id, clerkUserId) as { id: number } | undefined);
      if (!row) {
        return 0;
      }
      db.prepare('DELETE FROM loadout_builds WHERE build_id = ?').run(id);
      const buildResult = isGameAdmin
        ? db.prepare('DELETE FROM builds WHERE id = ?').run(id)
        : db.prepare('DELETE FROM builds WHERE id = ? AND clerk_user_id = ?').run(id, clerkUserId);
      return buildResult.changes;
    })();

    if (changes < 1) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }
    notePublicBuildsCatalogChanged();
    res.json({ success: true });
  } catch (err) {
    sendInternalError(res, 'builds.delete', err);
  }
});

buildsRouter.post('/builds/:id/copy', (req: Request, res: Response) => {
  try {
    const db = getUserDb();
    const clerkUserId = getClerkUserId(req);
    if (!clerkUserId) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }
    const id = parseNumericId(req.params.id);
    if (id === null) {
      res.status(400).json({ error: 'Invalid build id' });
      return;
    }
    const source = db.prepare(`SELECT ${BUILD_SELECT_LIST} FROM builds WHERE id = ?`).get(id) as
      | BuildRow
      | undefined;
    if (!source) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const authState = getClerkAuthState(req);
    const isGameAdmin = authState.isArmoryAdmin;
    const readContext = buildReadAccessContext(req, clerkUserId, isGameAdmin);
    if (!canReadBuildForRequest(db, req, source, readContext)) {
      res.status(404).json({ error: 'Build not found' });
      return;
    }

    const requestedName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const requestedNameTruncated = requestedName.slice(0, MAX_NAME_LENGTH);
    const copyName =
      requestedNameTruncated.length > 0
        ? requestedNameTruncated
        : `${COPY_PREFIX}${source.name.trim().slice(0, MAX_NAME_LENGTH - COPY_PREFIX.length)}`;

    if (countUserBuilds(db, clerkUserId) >= MAX_BUILDS_PER_USER) {
      res.status(403).json({
        error: `Build limit reached (max ${MAX_BUILDS_PER_USER} per user)`,
      });
      return;
    }

    const result = db
      .prepare(
        `INSERT INTO builds (clerk_user_id, name, equipment_type, equipment_unique_name, mod_config, visibility, description, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'private', ?, datetime('now'), datetime('now'))`,
      )
      .run(
        clerkUserId,
        copyName,
        source.equipment_type,
        source.equipment_unique_name,
        source.mod_config,
        normalizeUserDescription(source.description),
      );

    notePublicBuildsCatalogChanged();
    res.json({ success: true, id: result.lastInsertRowid });
  } catch (err) {
    sendInternalError(res, 'builds.copy', err);
  }
});
