import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useT } from "@/features/i18n/i18n";
import { useUiStore } from "@/store/uiStore";
import { getFileCommands } from "./fileCommands";

export function SaveFailureBanner() {
  const failure = useUiStore((s) => s.saveFailure);
  const t = useT();
  const [busy, setBusy] = useState(false);
  if (!failure) return null;

  async function run(action: "retry" | "saveAs") {
    setBusy(true);
    try {
      await getFileCommands()?.[action]();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-background flex flex-wrap items-center gap-2 border-b px-3 py-2 text-sm">
      <span role="alert" className="flex-1">
        <strong>{t("file.saveFailed")}</strong> {failure.detail}
      </span>
      <Button size="sm" disabled={busy} onClick={() => void run("retry")}>
        {t("file.retry")}
      </Button>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void run("saveAs")}>
        {t("file.saveAs")}
      </Button>
    </div>
  );
}
