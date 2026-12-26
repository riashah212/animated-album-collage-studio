import { useRef, useState } from "react";
import { ImagePlus, Link2, X } from "lucide-react";
import { importPhotos } from "./photos";
import type { Album } from "./wall";

export function PhotoTools({
  add,
  hasItems,
}: {
  add: (photos: Album[], replace: boolean) => void;
  hasItems: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [files, choose] = useState<File[]>([]);
  const [status, report] = useState("");
  const [busy, setBusy] = useState(false);
  const latest = useRef(add);
  latest.current = add;
  async function save(replace: boolean) {
    setBusy(true);
    report("");
    try {
      const photos = await importPhotos(files);
      latest.current(photos, replace);
      if (photos.length < files.length)
        report(
          "Skipped " + (files.length - photos.length) + " unreadable files.",
        );
      dialog.current?.close();
    } catch (err) {
      report(err instanceof Error ? err.message : "Could not save photos.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="upload"
        title="Import photos or animated GIFs from your device"
        onClick={() => input.current?.click()}
      >
        <ImagePlus size={17} />
        Add photos & GIFs
      </button>
      <input
        ref={input}
        hidden
        type="file"
        accept="image/*"
        multiple
        onChange={(e) => {
          const selected = Array.from(e.target.files || []);
          e.target.value = "";
          if (selected.length) {
            choose(selected);
            report("");
            dialog.current?.showModal();
          }
        }}
      />
      <dialog
        ref={dialog}
        onClose={() => choose([])}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
      >
        <h2>
          {files.length === 1
            ? "Add this photo?"
            : "Add " + files.length + " photos?"}
        </h2>
        <p>
          {hasItems
            ? "Keep your current images or replace them with " +
              (files.length === 1 ? "this photo." : "these photos.")
            : "Your photos stay on your device."}
        </p>
        <div className="actions">
          <button
            className="export"
            title="Add photos to your current selection"
            disabled={busy}
            onClick={() => save(false)}
          >
            {busy && <span className="spinner" aria-hidden="true" />}
            {busy
              ? "Importing…"
              : hasItems
                ? "Add to current wallpaper"
                : "Create wallpaper"}
          </button>
          {hasItems && (
            <button
              disabled={busy}
              title="Remove the current images from this wallpaper and use only the new selection"
              onClick={() => save(true)}
            >
              {files.length === 1
                ? "Use only this photo"
                : "Use only these photos"}
            </button>
          )}
          <button
            disabled={busy}
            title="Cancel import"
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
        </div>
        {status && <p role="alert">{status}</p>}
      </dialog>
      {status && <p role="status">{status}</p>}
    </>
  );
}
export function PhotoLink({
  item,
  save,
}: {
  item: Album;
  save: (link: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState("");
  return (
    <>
      <button
        className={item.link ? "linked" : ""}
        title="Add or edit photo link"
        aria-label={"Edit link for " + item.title}
        onClick={() => {
          setValue(item.link || "");
          dialog.current?.showModal();
        }}
      >
        <Link2 size={16} />
      </button>
      <dialog ref={dialog}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save(value.trim());
            dialog.current?.close();
          }}
        >
          <div className="flex justify-between items-center">
            <h2>Photo link</h2>
            <button
              type="button"
              title="Close"
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X size={18} />
            </button>
          </div>
          <p>
            Double-click this photo to open a website. Leave blank to remove its
            link.
          </p>
          <input
            className="search w-full"
            aria-label="Photo URL"
            autoFocus
            type="url"
            pattern="https?://.+"
            placeholder="https://example.com"
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
          <button className="export" title="Save photo link">
            Save link
          </button>
        </form>
      </dialog>
    </>
  );
}
