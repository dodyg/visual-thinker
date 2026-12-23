import { useBoardStore } from "@/store/boardStore";
import { prepareBackgroundForExport } from "@/features/backgrounds/backgrounds";
import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, Copy, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { buildBoardViewerHtml } from "@/features/export/exportViewerHtml";
import { boardThumbnail, withThumbnail } from "./thumbnail";
import { buildBoardPresentationHtml } from "@/features/presentation/exportHtml";
import { translate, useT, type StringKey } from "@/features/i18n/i18n";
import { useApi, type Api } from "@/rpc/api";
import { useUiStore } from "@/store/uiStore";

const EXPIRIES = ["1d", "3d", "7d", "14d", "30d"] as const;
type Expiry = (typeof EXPIRIES)[number];

type Shares = Awaited<ReturnType<Api["share"]["listShares"]>>["shares"];
type Share = Shares[number];

/** Turns a host error into a sentence; unknown codes fall back to the host's own message. */
function errorText(error: { code: string; message: string } | null | undefined): string {
  const key = `share.error.${(error?.code ?? "").replace(/^share:/, "")}` as StringKey;
  const lang = useUiStore.getState().language;
  const known = translate(lang, key);
  return known !== key ? known : error?.message || translate(lang, "share.failed");
}

/** File > Share online: sign in with an email code once, then publish the diagram at a link. */
export function ShareDialog() {
  const t = useT();
  const open = useUiStore((s) => s.shareOpen);
  const setOpen = useUiStore((s) => s.setShareOpen);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto overflow-x-hidden sm:max-w-lg"
        data-testid="share-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t("share.title")}</DialogTitle>
          <DialogDescription>{t("share.description")}</DialogDescription>
        </DialogHeader>
        {/* Mounted only while open, so it re-checks the sign-in each time. */}
        {open && <ShareBody />}
      </DialogContent>
    </Dialog>
  );
}

type Kind = "diagram" | "presentation";

type Phase = "loading" | "off" | "email" | "code" | "ready";

function ShareBody() {
  const t = useT();
  const api = useApi();
  const displayName = useUiStore((s) => s.displayName);
  const [phase, setPhase] = useState<Phase>("loading");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<Kind>("diagram");
  const [expiry, setExpiry] = useState<Expiry>("7d");
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<Share | null>(null);
  const [shares, setShares] = useState<Shares>([]);

  // The service lists links from an index that can lag by up to a minute, so links made or deleted in this
  // session are merged in locally: a new link shows at once and a deleted one does not come back.
  const created = useRef(new Map<string, Share>());
  const gone = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    const res = await api.share.listShares({});
    if (res.status === "ok") {
      const known = new Set(res.shares.map((s) => s.id));
      const extra = [...created.current.values()].filter((s) => !known.has(s.id));
      setShares(
        [...res.shares, ...extra]
          .filter((s) => !gone.current.has(s.id))
          .sort((a, b) => b.createdUtc.localeCompare(a.createdUtc)),
      );
    } else if (res.error?.code === "share:unauthorized") setPhase("email");
  }, [api]);

  useEffect(() => {
    let alive = true;
    api.share
      .getStatus({})
      .then(async (s) => {
        if (!alive) return;
        if (!s.configured) return setPhase("off");
        setPhase(s.signedIn ? "ready" : "email");
        if (s.signedIn) await refresh();
      })
      .catch(() => alive && setPhase("off"));
    return () => {
      alive = false;
    };
  }, [api, refresh]);

  /** Runs one host call; shows its error, or returns true on success. */
  const run = async (
    call: () => Promise<{ status: string; error: { code: string; message: string } | null }>,
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await call();
      if (res.status === "ok") return true;
      setError(errorText(res.error));
      if (res.error?.code === "share:unauthorized") setPhase("email");
    } catch {
      setError(t("share.failed"));
    } finally {
      setBusy(false);
    }
    return false;
  };

  const sendCode = async () => {
    if (await run(() => api.share.startSignIn({ email }))) setPhase("code");
  };

  const verify = async () => {
    if (await run(() => api.share.verifySignIn({ email, code }))) {
      setCode("");
      setPhase("ready");
      await refresh();
    }
  };

  /** Builds the page for the chosen "Share as" kind, or sets the error and returns null. */
  const build = (pageTitle: string): string | null => {
    const lang = useUiStore.getState().language;
    if (kind === "presentation") {
      const built = buildBoardPresentationHtml(pageTitle);
      if ("error" in built) {
        setError(translate(lang, built.error));
        return null;
      }
      return built.html;
    }
    const html = buildBoardViewerHtml(pageTitle);
    if (!html) setError(translate(lang, "export.empty"));
    return html;
  };

  const create = async () => {
    const linkTitle = title.trim();
    if (!linkTitle) return;
    await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
    const page = build(linkTitle);
    if (!page) return;
    const html = withThumbnail(page, await boardThumbnail(kind));
    let share: Share | null = null;
    const ok = await run(async () => {
      const res = await api.share.createShare({
        html,
        expiresIn: expiry,
        title: linkTitle,
        password: protect ? password : null,
      });
      share = res.share;
      return res;
    });
    if (ok && share) {
      created.current.set((share as Share).id, share);
      setMade(share);
      setTitle("");
      await refresh();
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t("share.copied"));
    } catch {
      toast.error(t("share.copyFailed"));
    }
  };

  /** Replaces the page behind an existing link with the current board; the link, expiry and password stay. */
  const update = async (id: string, current: string) => {
    // A title typed in the field renames the link; otherwise it keeps the one it has.
    const linkTitle = title.trim() || current || displayName;
    await prepareBackgroundForExport(useBoardStore.getState().doc.canvas.background);
    const page = build(linkTitle);
    if (!page) return;
    const html = withThumbnail(page, await boardThumbnail(kind));
    if (await run(() => api.share.updateShare({ id, html, title: linkTitle }))) {
      toast.success(t("share.updated"));
      setTitle("");
      const local = created.current.get(id);
      if (local) created.current.set(id, { ...local, title: linkTitle });
      await refresh();
    }
  };

  const remove = async (id: string) => {
    if (await run(() => api.share.deleteShare({ id }))) {
      toast.success(t("share.deleted"));
      gone.current.add(id);
      created.current.delete(id);
      if (made?.id === id) setMade(null);
      await refresh();
    }
  };

  const signOut = async () => {
    await run(() => api.share.signOut({}));
    setShares([]);
    setMade(null);
    setPhase("email");
  };

  const date = (iso: string) => new Date(iso).toLocaleDateString(useUiStore.getState().language);
  const passwordOk = !protect || password.length >= 6;

  if (phase === "loading") return null;
  if (phase === "off") return <p data-testid="share-off">{t("share.offNotice")}</p>;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {phase !== "ready" && <p className="text-sm text-muted-foreground">{t("share.privacy")}</p>}

      {phase === "email" && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void sendCode();
          }}
        >
          <Label htmlFor="share-email">{t("share.email")}</Label>
          <Input
            id="share-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            data-testid="share-email"
          />
          <Button type="submit" disabled={busy || !email.includes("@")} data-testid="share-send-code">
            {t("share.sendCode")}
          </Button>
        </form>
      )}

      {phase === "code" && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <p className="text-sm">{t("share.codeSent", { email })}</p>
          <Label htmlFor="share-code">{t("share.code")}</Label>
          <Input
            id="share-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={9}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            data-testid="share-code"
          />
          <div className="flex gap-2">
            <Button
              type="submit"
              disabled={busy || code.replace(/\D/g, "").length !== 8}
              data-testid="share-verify"
            >
              {t("share.verify")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setPhase("email")}>
              {t("share.back")}
            </Button>
          </div>
        </form>
      )}

      {phase === "ready" && (
        <>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="share-link-title">{t("share.linkTitle")}</Label>
            <Input
              id="share-link-title"
              required
              maxLength={120}
              placeholder={t("share.linkTitlePlaceholder")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-testid="share-link-title"
            />
            <p className="text-sm text-muted-foreground">{t("share.linkTitleHint")}</p>
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label>{t("share.what")}</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={kind}
              onValueChange={(v) => v && setKind(v as Kind)}
              data-testid="share-kind"
            >
              <ToggleGroupItem value="diagram" data-testid="share-kind-diagram">
                {t("share.kindDiagram")}
              </ToggleGroupItem>
              <ToggleGroupItem value="presentation" data-testid="share-kind-presentation">
                {t("share.kindPresentation")}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label>{t("share.expiry")}</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={expiry}
              onValueChange={(v) => v && setExpiry(v as Expiry)}
              data-testid="share-expiry"
            >
              {EXPIRIES.map((e) => (
                <ToggleGroupItem key={e} value={e} data-testid={`share-expiry-${e}`}>
                  {t(`share.expiry${e}` as StringKey)}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="flex items-center justify-between gap-3">
            <Label>{t("share.access")}</Label>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={protect ? "protected" : "public"}
              onValueChange={(v) => v && setProtect(v === "protected")}
              data-testid="share-access"
            >
              <ToggleGroupItem value="public" data-testid="share-access-public">
                {t("share.public")}
              </ToggleGroupItem>
              <ToggleGroupItem value="protected" data-testid="share-access-protected">
                {t("share.protected")}
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          {protect && (
            <Input
              type="password"
              autoComplete="new-password"
              aria-label={t("share.password")}
              placeholder={t("share.password")}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="share-password"
            />
          )}
          <Button onClick={() => void create()} disabled={busy || !passwordOk || !title.trim()} data-testid="share-create">
            {busy ? t("share.creating") : t("share.create")}
          </Button>

          {made && (
            <div className="rounded-md border p-3" data-testid="share-result">
              <p className="mb-2 font-medium">{t("share.created")}</p>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  dir="ltr"
                  value={made.url}
                  aria-label={t("share.copy")}
                  onFocus={(e) => e.target.select()}
                  data-testid="share-url"
                />
                <Button variant="outline" onClick={() => void copy(made.url)} data-testid="share-copy">
                  {t("share.copy")}
                </Button>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">
                {t("share.expires", { date: date(made.expiresUtc) })}
              </p>
            </div>
          )}

          <section
            className="rounded-md border"
            data-testid="share-links"
            aria-labelledby="share-links-title"
          >
            <p id="share-links-title" className="border-b px-3 py-2 text-sm font-medium">
              {t("share.mine")}
            </p>
            <div className="max-h-48 overflow-y-auto px-3 py-2">
              {shares.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="share-none">
                  {t("share.none")}
                </p>
              ) : (
                <ul className="flex flex-col gap-1" data-testid="share-list">
                  {shares.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex min-w-0 items-baseline gap-1">
                        <span className="max-w-[12rem] truncate" title={s.title || s.id}>
                          {s.title || s.id}
                        </span>
                        <span
                          className="flex shrink-0 items-center gap-1 text-muted-foreground"
                          title={t("share.expires", { date: date(s.expiresUtc) })}
                          aria-label={t("share.expires", { date: date(s.expiresUtc) })}
                        >
                          <Clock className="size-3.5" aria-hidden="true" />
                          {date(s.expiresUtc)}
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-1">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title={t("share.copy")}
                          aria-label={t("share.copy")}
                          onClick={() => void copy(s.url)}
                        >
                          <Copy />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title={t("share.update")}
                          aria-label={t("share.update")}
                          disabled={busy}
                          onClick={() => void update(s.id, s.title)}
                          data-testid={`share-update-${s.id}`}
                        >
                          <RefreshCw />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          title={t("share.delete")}
                          aria-label={t("share.delete")}
                          onClick={() => void remove(s.id)}
                          data-testid={`share-delete-${s.id}`}
                        >
                          <Trash2 />
                        </Button>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
          <Button
            variant="link"
            className="self-start px-0"
            onClick={() => void signOut()}
            data-testid="share-signout"
          >
            {t("share.signOut")}
          </Button>
        </>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive" data-testid="share-error">
          {error}
        </p>
      )}
    </div>
  );
}
