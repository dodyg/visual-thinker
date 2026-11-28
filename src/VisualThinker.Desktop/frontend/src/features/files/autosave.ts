export const AUTOSAVE_DEBOUNCE_MS = 2000;

export interface AutosaveSnapshot {
  boardId: string;
  revision: number;
  json: string;
}

export interface AutosaveOptions {
  debounceMs?: number;
  /** The current board, or null when none is open. */
  read(): AutosaveSnapshot | null;
  /** Writes one snapshot; resolves true when the host accepted it. */
  send(snapshot: AutosaveSnapshot): Promise<boolean>;
  /** Called whenever the dirty state may have changed. */
  onDirtyChange(dirty: boolean): void;
  onError(error: unknown): void;
}

/**
 * Debounced autosave. A change schedules a write 2 s after the last change; never two writes at once (changes made
 * during a write are written right after it); nothing is written when nothing changed since the last success. A
 * failed write leaves the board dirty and is not retried until the next change.
 */
export class Autosaver {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<void> | null = null;
  private rerun = false;
  private changedRevision = 0;
  private savedRevision = 0;
  private lastDirty = false;
  private generation = 0;

  constructor(private readonly opts: AutosaveOptions) {}

  get dirty(): boolean {
    return this.changedRevision > this.savedRevision;
  }

  /** The document changed (not a viewport-only change). */
  notifyChange(revision: number): void {
    this.changedRevision = Math.max(this.changedRevision, revision);
    this.emitDirty();
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.pump();
    }, this.opts.debounceMs ?? AUTOSAVE_DEBOUNCE_MS);
  }

  /** An explicit save wrote this revision. */
  markSaved(revision: number): void {
    this.savedRevision = Math.max(this.savedRevision, revision);
    this.emitDirty();
  }

  /** A different board was loaded: forget everything about the previous one. */
  reset(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.rerun = false;
    this.generation++;
    this.changedRevision = 0;
    this.savedRevision = 0;
    this.emitDirty();
  }

  /** Writes pending changes now and waits for any write in flight. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    await this.pump();
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private emitDirty(): void {
    if (this.lastDirty === this.dirty) return;
    this.lastDirty = this.dirty;
    this.opts.onDirtyChange(this.dirty);
  }

  private pump(): Promise<void> {
    if (this.running) {
      this.rerun = true;
      return this.running;
    }
    const run = this.loop().finally(() => {
      if (this.running === run) this.running = null;
    });
    this.running = run;
    return run;
  }

  private async loop(): Promise<void> {
    for (;;) {
      this.rerun = false;
      const snapshot = this.dirty ? this.opts.read() : null;
      if (!snapshot) return;
      const generation = this.generation;
      let ok = false;
      try {
        ok = await this.opts.send(snapshot);
      } catch (error) {
        this.opts.onError(error);
      }
      if (generation !== this.generation) return; // another board was loaded meanwhile
      if (ok) {
        this.savedRevision = Math.max(this.savedRevision, snapshot.revision);
        this.emitDirty();
      }
      // After a failure only newer changes (queued while writing) justify another attempt, never the same write.
      if (!this.rerun) return;
    }
  }
}
