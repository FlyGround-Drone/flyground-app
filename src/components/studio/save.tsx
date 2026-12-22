import { useState } from "react";
import { backup, remember, type Draft } from "@/modules/studio/drafts";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../ui/dialog";
import { useWords } from "./words";

export const canAlign = true;
export const projectLink: (draft: Draft) => null = () => null;
export function Save({ d, close, saved }: { d: Draft; close: () => void; saved: (d: Draft) => void }) {
  const w = useWords(), [error, fail] = useState(false);
  return <Dialog open onOpenChange={close}>
    <DialogContent className="st">
      <DialogTitle>{w("save")}</DialogTitle>
      <DialogDescription>{d.manifest.name}</DialogDescription>
      <button className="primary" onClick={async () => {
        try {
          await remember("local", d);
          await (await import("@/modules/studio/drafts")).saveProject(d);
          saved(d);
        } catch { fail(true); }
      }}>{w("save")}</button>
      <button onClick={() => backup(d).catch(() => fail(true))}>{w("backup")}</button>
      {error && <p role="alert">{w("storage")}</p>}
    </DialogContent>
  </Dialog>;
}
