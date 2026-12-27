import { useCallback, useEffect, useState } from "react";
import { ArrowRight, Box, Film, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { StudioShell } from "@/components/studio/shell";
import { WorldData } from "@/platform/world-data";
import { blank, openDraft, drafts, remember, type Draft } from "@/modules/studio/drafts";

import { useWords } from "@flyground/editor/components/studio/words";
const Editor = dynamic(() => import("@flyground/editor/components/studio/editor"), { ssr: false });

const Video = dynamic(() => import("@flyground/video/components/studio/video"), { ssr: false });
const Review = dynamic(() => import("@flyground/video/components/studio/scan-review"), { ssr: false });

export default function Home({
  user,
  params,
  limited,
}: {
  user: string;
  params: URLSearchParams;
  limited: boolean;
}) {
  const w = useWords(),
    [d, show] = useState<Draft>(),
    [conversion, offer] = useState<Draft>(),
    [film, video] = useState(false),
    [local, list] = useState<Draft[]>(),
    [error, fail] = useState(false);
  const refresh = useCallback(
    () =>
      drafts(user)
        .then(list)
        .catch(() => fail(true)),
    [user],
  );
  useEffect(() => {
    const a = new AbortController();
    openDraft(user, params, a.signal)
      .then((next) => {
        if (!a.signal.aborted) {
          if (next) {
            const { replacesCollision, ...draft } = next;
            if (replacesCollision) offer(draft);
            else open(draft);
          } else void refresh();
        }
      })
      .catch(() => {
        if (!a.signal.aborted) fail(true);
      });
    return () => a.abort();
  }, [params, refresh, user]);
  function open(next: Draft) {
    window.history.replaceState(null, "", "/create?draft=" + next.id);
    show(next);
  }
  if (conversion)
    return (
      <StudioShell title={w("partCollisions")} intro={w("replaceCollisionHint")}>
        <div className="st st-wrap">
          <button
            onClick={() => {
              offer(undefined);
              window.history.replaceState(null, "", "/create");
              void refresh();
            }}
          >
            {w("cancel")}
          </button>
          <button
            className="primary"
            onClick={() => {
              offer(undefined);
              open(conversion);
            }}
          >
            {w("convertParts")} <ArrowRight />
          </button>
        </div>
      </StudioShell>
    );
  if (d?.review)
    return (
      <Review
        initial={d}
        limited={limited}
        user={user}
        open={open}
        exit={() => {
          window.history.replaceState(null, "", "/create");
          show(undefined);
          video(false);
          void refresh();
        }}
      />
    );
  if (d)
    return (
      <WorldData map={d.manifest}>
        <Editor
          key={d.id}
          open={open}
          initial={d}
          user={user}
          limited={limited}
          exit={() => {
            window.history.replaceState(null, "", "/create");
            show(undefined);
            video(false);
            void refresh();
          }}
        />
      </WorldData>
    );
  return (
    <StudioShell title={w(film ? "film" : "new")} intro={w(film ? "filmHint" : "question")}>
      {error && (
        <div role="alert">
          {w("failed")} <a href="/create">{w("back")}</a>
        </div>
      )}
      {film ? (
        <Video
          back={() => {
            video(false);
            void refresh();
          }}
          open={open}
          user={user}
        />
      ) : local ? (
        <div className="st">
          <div className="st-choices">
            {(["film", "build"] as const).map((id, i) => (
              <button key={id} onClick={() => (i ? open(blank(w("untitled"))) : video(true))}>
                <span
                  style={{
                    backgroundImage: i ? "var(--catalog-scene)" : "var(--catalog-alt)",
                  }}
                >
                  {i ? <Box /> : <Film />}
                </span>
                <b>
                  {w(id)}
                  <ArrowRight />
                </b>
                <small>{w(i ? "buildHint" : "filmHint")}</small>
              </button>
            ))}
          </div>
          {local.length > 0 && <h2>{w("drafts")}</h2>}
          {local.map((row) => (
            <div className="st-row" key={row.id}>
              <button onClick={() => open(row)}>
                {row.manifest.name} <small>{row.updated && new Date(row.updated).toLocaleDateString()}</small>
              </button>
              <button
                aria-label={w("remove")}
                onClick={() => {
                  if (confirm(w("remove") + " · " + row.manifest.name + "?"))
                    void remember(user, row, true).then(refresh);
                }}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </div>
      ) : (
        !error && <p>{w("loading")}</p>
      )}
    </StudioShell>
  );
}
