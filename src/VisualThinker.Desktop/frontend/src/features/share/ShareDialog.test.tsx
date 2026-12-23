import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { setMeasurerForTests } from "@/canvas/measurer";
import { defaultDocShape } from "@/features/share/testDoc";
import { ApiContext, type Api } from "@/rpc/api";
import { useBoardStore } from "@/store/boardStore";
import { useUiStore } from "@/store/uiStore";
import { ShareDialog } from "./ShareDialog";

type Share = {
  id: string;
  url: string;
  title: string;
  createdUtc: string;
  expiresUtc: string;
  protected: boolean;
};

const made: Share = {
  id: "abc",
  url: "https://share.test/s/abc",
  title: "Untitled",
  createdUtc: "2030-01-01T00:00:00Z",
  expiresUtc: "2030-01-08T00:00:00Z",
  protected: false,
};

const stale: Share = { ...made, id: "old", title: "Older", createdUtc: "2029-01-01T00:00:00Z" };

interface Host {
  configured: boolean;
  signedIn: boolean;
  verifyError: { code: string; message: string } | null;
  items: Share[];
  calls: { name: string; req: unknown }[];
}

function fakeApi(host: Host): Api {
  const note = (name: string, req: unknown) => host.calls.push({ name, req });
  const share = {
    getStatus: async () => ({ configured: host.configured, signedIn: host.signedIn }),
    startSignIn: async (req: unknown) => (note("startSignIn", req), { status: "ok", error: null }),
    verifySignIn: async (req: unknown) => {
      note("verifySignIn", req);
      if (host.verifyError) return { status: "error", error: host.verifyError };
      host.signedIn = true;
      return { status: "ok", error: null };
    },
    signOut: async () => ((host.signedIn = false), { status: "ok", error: null }),
    createShare: async (req: { password: string | null }) => {
      note("createShare", req);
      const s = { ...made, protected: req.password !== null };
      host.items = [s, ...host.items];
      return { status: "ok", share: s, error: null };
    },
    listShares: async () => ({ status: "ok", shares: host.items, error: null }),
    updateShare: async (req: unknown) => (note("updateShare", req), { status: "ok", error: null }),
    deleteShare: async (req: { id: string }) => {
      note("deleteShare", req);
      host.items = host.items.filter((i) => i.id !== req.id);
      return { status: "ok", error: null };
    },
  };
  return { share } as unknown as Api;
}

const newHost = (over: Partial<Host> = {}): Host => ({
  configured: true,
  signedIn: false,
  verifyError: null,
  items: [],
  calls: [],
  ...over,
});

async function typeTitle(value = "Road map") {
  fireEvent.change(await screen.findByTestId("share-link-title"), { target: { value } });
}

function open(host: Host) {
  useUiStore.getState().setShareOpen(true);
  render(
    <ApiContext.Provider value={fakeApi(host)}>
      <ShareDialog />
    </ApiContext.Provider>,
  );
}

beforeEach(() => {
  setMeasurerForTests({ width: (t, f) => [...t].length * f.sizePx * 0.6 });
  useBoardStore.getState().load(defaultDocShape());
});
afterEach(() => {
  cleanup();
  useUiStore.getState().setShareOpen(false);
});

test("tells the person when sharing is not set up", async () => {
  open(newHost({ configured: false }));
  expect(await screen.findByTestId("share-off")).toBeTruthy();
});

test("signs in with an emailed code, then creates a public link", async () => {
  const host = newHost();
  open(host);
  fireEvent.change(await screen.findByTestId("share-email"), { target: { value: "a@b.com" } });
  fireEvent.click(screen.getByTestId("share-send-code"));
  fireEvent.change(await screen.findByTestId("share-code"), { target: { value: "1234 5678" } });
  fireEvent.click(screen.getByTestId("share-verify"));

  fireEvent.click(await screen.findByTestId("share-expiry-30d"));
  await typeTitle();
  fireEvent.click(screen.getByTestId("share-create"));

  const url = (await screen.findByTestId("share-url")) as HTMLInputElement;
  expect(url.value).toBe(made.url);
  const create = host.calls.find((c) => c.name === "createShare")!.req as Record<string, unknown>;
  expect(create.expiresIn).toBe("30d");
  expect(create.password).toBeNull();
  expect(String(create.html)).toContain("<svg");
  expect(host.calls.find((c) => c.name === "verifySignIn")!.req).toEqual({
    email: "a@b.com",
    code: "1234 5678",
  });
});

test("a wrong code shows an error and stays on the code step", async () => {
  open(newHost({ verifyError: { code: "share:invalid_code", message: "x" } }));
  fireEvent.change(await screen.findByTestId("share-email"), { target: { value: "a@b.com" } });
  fireEvent.click(screen.getByTestId("share-send-code"));
  fireEvent.change(await screen.findByTestId("share-code"), { target: { value: "00000000" } });
  fireEvent.click(screen.getByTestId("share-verify"));
  expect((await screen.findByTestId("share-error")).textContent).toContain("wrong or has expired");
  expect(screen.getByTestId("share-code")).toBeTruthy();
});

test("a password-protected link needs at least six characters", async () => {
  const host = newHost({ signedIn: true });
  open(host);
  fireEvent.click(await screen.findByTestId("share-access-protected"));
  fireEvent.change(screen.getByTestId("share-password"), { target: { value: "12345" } });
  expect((screen.getByTestId("share-create") as HTMLButtonElement).disabled).toBe(true);

  fireEvent.change(screen.getByTestId("share-password"), { target: { value: "123456" } });
  await typeTitle();
  fireEvent.click(screen.getByTestId("share-create"));
  await screen.findByTestId("share-result");
  expect((host.calls.find((c) => c.name === "createShare")!.req as { password: string }).password).toBe(
    "123456",
  );
});

test("lists existing links and deletes one", async () => {
  const host = newHost({ signedIn: true, items: [made] });
  open(host);
  fireEvent.click(await screen.findByTestId("share-delete-abc"));
  await waitFor(() => expect(screen.getByTestId("share-none")).toBeTruthy());
  expect(host.calls.some((c) => c.name === "deleteShare")).toBe(true);
});

test("update sends the current board to an existing link", async () => {
  const host = newHost({ signedIn: true, items: [made] });
  open(host);
  fireEvent.click(await screen.findByTestId("share-update-abc"));
  await waitFor(() => expect(host.calls.some((c) => c.name === "updateShare")).toBe(true));
  const req = host.calls.find((c) => c.name === "updateShare")!.req as { id: string; html: string };
  expect(req.id).toBe("abc");
  expect(req.html).toContain("<svg");
});

test("an empty board is not uploaded", async () => {
  useBoardStore.getState().load(defaultDocShape(false));
  const host = newHost({ signedIn: true });
  open(host);
  await typeTitle();
  fireEvent.click(await screen.findByTestId("share-create"));
  await screen.findByTestId("share-error");
  expect(host.calls.some((c) => c.name === "createShare")).toBe(false);
  vi.restoreAllMocks();
});

test("a new link shows in the list at once even when the service list lags, and a deleted one stays gone", async () => {
  const host = newHost({ signedIn: true });
  const api = fakeApi(host);
  // The service's index lags: it never reports what was created or deleted.
  (api.share as unknown as { listShares: () => Promise<unknown> }).listShares = async () => ({
    status: "ok",
    shares: [stale],
    error: null,
  });
  useUiStore.getState().setShareOpen(true);
  render(
    <ApiContext.Provider value={api}>
      <ShareDialog />
    </ApiContext.Provider>,
  );
  await typeTitle();
  fireEvent.click(await screen.findByTestId("share-create"));
  await screen.findByTestId("share-result");
  const list = screen.getByTestId("share-list");
  expect(list.textContent).toContain("Untitled");
  expect(screen.getByTestId("share-delete-abc")).toBeTruthy();

  fireEvent.click(screen.getByTestId("share-delete-abc"));
  await waitFor(() => expect(screen.queryByTestId("share-delete-abc")).toBeNull());
  expect(screen.getByTestId("share-delete-old")).toBeTruthy();
});

test("shares the presentation page when that kind is chosen", async () => {
  const doc = defaultDocShape();
  const shape = doc.items.a!;
  if (shape.type !== "shape") throw new Error("Expected a test shape");
  doc.items.b = { ...shape, id: "b", label: [{ t: "Confidential" }] };
  doc.order.push("b");
  doc.slidePlan = { order: [], hidden: ["item:b"] };
  useBoardStore.getState().load(doc);
  const host = newHost({ signedIn: true });
  open(host);
  fireEvent.click(await screen.findByTestId("share-kind-presentation"));
  await typeTitle();
  fireEvent.click(screen.getByTestId("share-create"));
  await screen.findByTestId("share-result");
  const html = String((host.calls.find((c) => c.name === "createShare")!.req as { html: string }).html);
  expect(html).toContain('id="slides"');
  expect(html).toContain("Hi");
  expect(html).not.toContain("Confidential");
});

test("a board with nothing to present is not uploaded as a presentation", async () => {
  useBoardStore.getState().load(defaultDocShape(false));
  const host = newHost({ signedIn: true });
  open(host);
  fireEvent.click(await screen.findByTestId("share-kind-presentation"));
  await typeTitle();
  fireEvent.click(screen.getByTestId("share-create"));
  expect((await screen.findByTestId("share-error")).textContent).toContain("nothing on the board to present");
  expect(host.calls.some((c) => c.name === "createShare")).toBe(false);
});

test("a link cannot be created without a title, and the title goes to the service and the page", async () => {
  const host = newHost({ signedIn: true });
  open(host);
  const button = (await screen.findByTestId("share-create")) as HTMLButtonElement;
  expect(button.disabled).toBe(true);
  await typeTitle("   ");
  expect(button.disabled).toBe(true);
  await typeTitle("  Plans for 2027  ");
  fireEvent.click(button);
  await screen.findByTestId("share-result");
  const req = host.calls.find((c) => c.name === "createShare")!.req as { title: string; html: string };
  expect(req.title).toBe("Plans for 2027");
  expect(req.html).toContain('<meta name="title" content="Plans for 2027">');
});

test("update keeps the link's title unless a new one is typed", async () => {
  const host = newHost({ signedIn: true, items: [{ ...made, title: "Kept" }] });
  open(host);
  const titles = () => host.calls.filter((c) => c.name === "updateShare").map((c) => (c.req as { title: string }).title);
  fireEvent.click(await screen.findByTestId("share-update-abc"));
  await waitFor(() => expect(titles()).toEqual(["Kept"]));
  await typeTitle("Renamed");
  await waitFor(() => expect((screen.getByTestId("share-update-abc") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("share-update-abc"));
  await waitFor(() => expect(titles()).toEqual(["Kept", "Renamed"]));
});
