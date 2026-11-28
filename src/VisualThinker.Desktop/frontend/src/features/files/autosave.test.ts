import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { Autosaver, type AutosaveSnapshot } from "./autosave";

let revision = 0;
let sent: AutosaveSnapshot[] = [];
let dirtyEvents: boolean[] = [];
let errors: unknown[] = [];
let sendImpl: (s: AutosaveSnapshot) => Promise<boolean>;

function make() {
  return new Autosaver({
    read: () => ({ boardId: "b1", revision, json: `{"r":${revision}}` }),
    send: (s) => {
      sent.push(s);
      return sendImpl(s);
    },
    onDirtyChange: (d) => dirtyEvents.push(d),
    onError: (e) => errors.push(e),
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  revision = 0;
  sent = [];
  dirtyEvents = [];
  errors = [];
  sendImpl = () => Promise.resolve(true);
});
afterEach(() => vi.useRealTimers());

const edit = (a: Autosaver) => a.notifyChange(++revision);

test("5 rapid edits produce one autosave 2 s after the last", async () => {
  const a = make();
  for (let i = 0; i < 5; i++) {
    edit(a);
    await vi.advanceTimersByTimeAsync(500);
  }
  expect(sent).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1499);
  expect(sent).toHaveLength(0);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent).toHaveLength(1);
  expect(sent[0]?.revision).toBe(5);
  expect(a.dirty).toBe(false);
  expect(dirtyEvents).toEqual([true, false]);
});

test("nothing is written when nothing changed", async () => {
  const a = make();
  await a.flush();
  await vi.advanceTimersByTimeAsync(10_000);
  expect(sent).toHaveLength(0);
});

test("a failed write keeps dirty and is not retried until the next change", async () => {
  sendImpl = () => Promise.resolve(false);
  const a = make();
  edit(a);
  await vi.advanceTimersByTimeAsync(2000);
  expect(sent).toHaveLength(1);
  expect(a.dirty).toBe(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(sent).toHaveLength(1);
  sendImpl = () => Promise.resolve(true);
  edit(a);
  await vi.advanceTimersByTimeAsync(2000);
  expect(sent).toHaveLength(2);
  expect(a.dirty).toBe(false);
});

test("a thrown error is reported and keeps dirty", async () => {
  sendImpl = () => Promise.reject(new Error("boom"));
  const a = make();
  edit(a);
  await vi.advanceTimersByTimeAsync(2000);
  expect(errors).toHaveLength(1);
  expect(a.dirty).toBe(true);
});

test("never two writes in flight; edits during a write are written right after it", async () => {
  let release: (v: boolean) => void = () => {};
  sendImpl = () => new Promise<boolean>((r) => (release = r));
  const a = make();
  edit(a);
  await vi.advanceTimersByTimeAsync(2000);
  expect(sent).toHaveLength(1);
  edit(a);
  await vi.advanceTimersByTimeAsync(2000); // debounce fires while the first write is still pending
  expect(sent).toHaveLength(1);
  sendImpl = () => Promise.resolve(true);
  release(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(sent).toHaveLength(2);
  expect(sent[1]?.revision).toBe(2);
  expect(a.dirty).toBe(false);
});

test("flush writes immediately and cancels the pending timer", async () => {
  const a = make();
  edit(a);
  await a.flush();
  expect(sent).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(5000);
  expect(sent).toHaveLength(1);
});

test("markSaved clears dirty without a write", async () => {
  const a = make();
  edit(a);
  a.markSaved(1);
  expect(a.dirty).toBe(false);
  await vi.advanceTimersByTimeAsync(2000);
  expect(sent).toHaveLength(0);
});

test("a write finishing after reset does not mark the new board saved", async () => {
  let release: (v: boolean) => void = () => {};
  sendImpl = () => new Promise<boolean>((r) => (release = r));
  const a = make();
  edit(a);
  await vi.advanceTimersByTimeAsync(2000);
  a.reset();
  revision = 0;
  a.notifyChange(1);
  release(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(a.dirty).toBe(true);
});
