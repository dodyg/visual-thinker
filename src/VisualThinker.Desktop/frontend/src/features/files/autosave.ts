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
  private explicitWrite: Promise<void> | null = null;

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

  /** Keep a later autosave from overtaking the snapshot while a native save dialog is open. */
  writeFile(write: () => Promise<void>): Promise<void> {
    if (this.explicitWrite) return this.explicitWrite;
    const pending = Promise.resolve(this.running).then(write).finally(() => {
      this.explicitWrite = null;
      if (this.rerun && this.dirty) void this.pump();
    });
    this.explicitWrite = pending;
    return pending;
  }

  /** Writes pending changes now and waits for any write in flight. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.explicitWrite) await this.explicitWrite;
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
    if (this.explicitWrite) {
      this.rerun = true;
      return this.explicitWrite;
    }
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
      if (!this.dirty) return;
      const generation = this.generation;
      try {
        const snapshot = this.opts.read();
        if (!snapshot) return;
        if (!await this.opts.send(snapshot)) throw new Error("Autosave failed");
        if (generation !== this.generation) return;
        this.markSaved(snapshot.revision);
      } catch (error) {
        if (generation !== this.generation) return;
        this.opts.onError(error);
      }
      // After a failure only newer changes (queued while writing) justify another attempt, never the same write.
      if (!this.rerun) return;
    }
  }
}
