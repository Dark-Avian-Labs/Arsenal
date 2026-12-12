import { EventEmitter } from 'node:events';

import { log } from '../logger.ts';
import type { AdminLogUpdate } from './types.ts';

export type AdminLogListener = (update: AdminLogUpdate) => void;

/**
 * In-process fan-out for live admin log updates (events, run state, progress lines).
 * The SSE route subscribes; writers publish. A throwing listener never breaks a writer.
 */
export class AdminLogBus {
  readonly #emitter = new EventEmitter();

  constructor() {
    this.#emitter.setMaxListeners(0);
  }

  publish(update: AdminLogUpdate): void {
    this.#emitter.emit('update', update);
  }

  subscribe(listener: AdminLogListener): () => void {
    const safe: AdminLogListener = (update) => {
      try {
        listener(update);
      } catch (error) {
        log('warn', 'admin log listener failed', {
          error: error instanceof Error ? error.message : String(error),
        });
      }
    };
    this.#emitter.on('update', safe);
    return () => {
      this.#emitter.off('update', safe);
    };
  }

  listenerCount(): number {
    return this.#emitter.listenerCount('update');
  }
}

export function createAdminLogBus(): AdminLogBus {
  return new AdminLogBus();
}
