import { useEffect, useRef, useState } from "react";
import { Sparkles, Undo2 } from "lucide-react";
import { makeMix } from "./mix";
import type { Album } from "./wall";

export type MixProps = {
  albums: Album[];
  cells: number;
  uniqueMix?: boolean;
  layout?: string[];
  applyMix: (items: Album[], layout?: string[], uniqueMix?: boolean) => void;
};

export function Generate({
  albums,
  cells,
  layout,
  applyMix,
  uniqueMix,
}: MixProps) {
  const [mix, setMix] = useState<{
    original: Album[];
    wasUnique?: boolean;
    layout?: string[];
    items: Album[];
    summary: string;
  }>();
  const [progress, report] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef<AbortController | null>(null);
  const current = mix?.items === albums ? mix : undefined;
  useEffect(() => {
    setBusy(false);
    report("");
    if (mix && mix.items !== albums) setMix(undefined);
    return () => active.current?.abort();
  }, [albums, cells, layout]);
  async function generate() {
    const original = current?.original ?? albums;
    const controller = new AbortController();
    active.current = controller;
    report("Checking available artwork…");
    setBusy(true);
    try {
      const { items, count, personalized } = await makeMix(
        original,
        cells,
        controller.signal,
        current?.items,
        report,
      );
      if (controller.signal.aborted) return;
      if (!count) {
        report(
          "No new covers loaded. Your selection is unchanged. Check your connection or add photos.",
        );
        return;
      }
      report("");
      const summary =
        count +
        (personalized ? " recommended" : " starter") +
        (count === 1 ? " album" : " albums") +
        " added.";
      setMix({
        original,
        wasUnique: current ? current.wasUnique : uniqueMix,
        layout: current ? current.layout : layout,
        items,
        summary,
      });
      applyMix(items, undefined, true);
    } catch {
      if (!controller.signal.aborted)
        report(
          "Couldn’t generate a mix. Your selection is unchanged. Try again.",
        );
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return (
    <div className="generate">
      <div className="flex items-center gap-2">
        <button
          className="mix-action"
          title="Build a wallpaper with recommendations from your selected artists"
          disabled={busy}
          onClick={generate}
        >
          <Sparkles size={16} />
          {busy
            ? "Finding picks…"
            : current
              ? "Generate again"
              : "Auto-generate"}
        </button>
        {current && (
          <button
            className="undo-mix"
            aria-label="Undo auto-generation"
            title="Restore your selection and arrangement"
            onClick={() => {
              active.current?.abort();
              applyMix(current.original, current.layout, current.wasUnique);
              setMix(undefined);
            }}
          >
            <Undo2 size={15} />
            Undo
          </button>
        )}
      </div>
      <p role="status">
        {busy && <span className="spinner" aria-hidden="true" />}
        {progress ||
          current?.summary ||
          (albums.some((a) => !a.id.startsWith("photo:"))
            ? "Mix your selection with more from your artists."
            : "Start with a mix of suggested albums.")}
      </p>
    </div>
  );
}
