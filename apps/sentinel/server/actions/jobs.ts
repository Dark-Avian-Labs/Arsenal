import type { SqliteDatabase } from '@dark-avian-labs/server-kit';

import { fetchJobs } from './client.ts';
import { setPollerMeta } from './writer.ts';

type Job = Awaited<ReturnType<typeof fetchJobs>>[number];
type Run = { owner: string; repo: string; runId: number; updated: number; status: string };
export async function syncJobs(db: SqliteDatabase) {
  // Bound the backfill per poll so live workflows take priority.
  const pending = db
    .prepare(`SELECT r.owner,r.repo,r.run_id AS runId,r.updated_at AS updated,r.status
 FROM runs r LEFT JOIN job_snapshots j USING(owner,repo,run_id)
 WHERE (j.status='retry' AND j.captured < ?) OR (COALESCE(j.status,'')<>'retry' AND
  (r.status='running' OR j.run_id IS NULL OR r.updated_at<>j.run_updated OR r.status<>j.status))
 ORDER BY r.status='running' DESC,COALESCE(j.captured,0),r.created_at DESC LIMIT 10`)
    .all(Date.now() - 10 * 60000) as Run[];
  let failed = false;
  for (const run of pending) {
    try {
      const jobs = await fetchJobs(run.owner, run.repo, run.runId);
      db.prepare('INSERT OR REPLACE INTO job_snapshots VALUES(?,?,?,?,?,?,?)').run(
        run.owner,
        run.repo,
        run.runId,
        run.updated,
        run.status,
        Date.now(),
        JSON.stringify(jobs),
      );
    } catch {
      failed = true;
      // Give other runs a turn if one repository or job is unavailable.
      db.prepare(`INSERT INTO job_snapshots VALUES(?,?,?,?,'retry',?,'[]')
       ON CONFLICT(owner,repo,run_id) DO UPDATE SET status='retry',captured=excluded.captured`).run(
        run.owner,
        run.repo,
        run.runId,
        run.updated,
        Date.now(),
      );
    }
  }
  setPollerMeta(db, 'job_error', failed ? '1' : '');
}
export function jobsInRange(db: SqliteDatabase, from: number, to: number) {
  const rows = db
    .prepare(`SELECT r.owner,r.repo,r.run_id AS runId,r.workflow_id AS workflow,r.run_number AS number,r.stopped_at AS stopped,j.jobs,j.captured
 FROM runs r JOIN job_snapshots j USING(owner,repo,run_id)
 WHERE j.status<>'retry' AND COALESCE(r.started_at,r.created_at)<=? AND CASE WHEN r.stopped_at>0 THEN r.stopped_at ELSE j.captured END>=?
 ORDER BY r.created_at DESC`)
    .all(to, from) as {
    owner: string;
    repo: string;
    runId: number;
    number: number;
    workflow: string;
    jobs: string;
    stopped: number | null;
    captured: number;
  }[];
  return rows.flatMap(({ jobs, captured, stopped, ...run }) =>
    (JSON.parse(jobs) as Job[]).map((job) => ({
      ...run,
      ...job,
      end:
        job.status === 'running'
          ? Math.min(to, Date.now(), captured + 90000, stopped && stopped > 0 ? stopped : Infinity)
          : job.end,
    })),
  );
}
