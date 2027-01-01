"use client";

import { useRef, useState } from "react";
import { folders, searchLibrary, type SavedPrompt } from "@/lib/library";
import { TARGETS } from "@/lib/prompt/sections";
import { COLLECTIONS, type Starter } from "@/lib/prompt/starters";
import { formatTime, Icon } from "./ui";

interface Props {
  library: SavedPrompt[];
  openId: string | null;
  searchRef: React.RefObject<HTMLInputElement | null>;
  tab: "mine" | "starters";
  onTab: (tab: "mine" | "starters") => void;
  onOpen: (prompt: SavedPrompt) => void;
  onDelete: (prompt: SavedPrompt) => void;
  onStarter: (starter: Starter) => void;
  onExport: () => void;
  onImport: (file: File) => void;
}

export function LibraryPanel({ library, openId, searchRef, tab, onTab, onOpen, onDelete, onStarter, onExport, onImport }: Props) {
  const [query, setQuery] = useState("");
  const [folder, setFolder] = useState<string>("*");
  const [collection, setCollection] = useState(COLLECTIONS[0].id);
  const fileRef = useRef<HTMLInputElement>(null);

  const names = folders(library);
  const active = folder === "*" || folder === "" || names.includes(folder) ? folder : "*";
  const found = searchLibrary(library, query, active === "*" ? null : active);
  const tabClass = (on: boolean) => `flex-1 border-b-2 py-2.5 font-semibold ${on ? "border-pine text-ink" : "border-line text-muted hover:text-ink"}`;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex" role="group" aria-label="Library view">
        <button type="button" aria-pressed={tab === "mine"} className={tabClass(tab === "mine")} onClick={() => onTab("mine")}>Saved</button>
        <button type="button" aria-pressed={tab === "starters"} className={tabClass(tab === "starters")} onClick={() => onTab("starters")}>Starters</button>
      </div>

      {tab === "mine" ? (
        <>
          <div className="space-y-2 p-3">
            <input ref={searchRef} type="search" className="field" placeholder="Search prompts" aria-label="Search saved prompts" value={query} onChange={(e) => setQuery(e.target.value)} />
            {names.length > 0 && (
              <select className="field" aria-label="Folder" value={active} onChange={(e) => setFolder(e.target.value)}>
                <option value="*">All folders</option>
                {names.map((name) => <option key={name} value={name}>{name}</option>)}
                <option value="">No folder</option>
              </select>
            )}
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-label="Saved prompts">
            {found.map((prompt) => (
              <li key={prompt.id} className={`group flex items-start rounded-md ${prompt.id === openId ? "bg-pine-wash" : "hover:bg-sheet"}`}>
                <button type="button" className="min-w-0 flex-1 px-2.5 py-2 text-left" aria-current={prompt.id === openId || undefined} onClick={() => onOpen(prompt)}>
                  <span className="block truncate font-semibold">{prompt.title}</span>
                  <span className="block truncate text-sm text-muted">
                    {TARGETS[prompt.versions[0].target].label}{prompt.folder && `, ${prompt.folder}`} · {formatTime(prompt.updatedAt)}
                  </span>
                </button>
                <button type="button" className="btn btn-quiet btn-icon text-muted" aria-label={`Delete ${prompt.title}`} onClick={() => onDelete(prompt)}><Icon name="trash" /></button>
              </li>
            ))}
            {!found.length && (
              <li className="px-2.5 py-3 text-muted">
                {library.length ? "No saved prompt matches. Try fewer words or another folder." : "Nothing saved yet. Prompts you save stay in this browser, on this device."}
              </li>
            )}
          </ul>
          <div className="flex gap-2 border-t border-line p-3">
            <button type="button" className="btn flex-1" onClick={() => fileRef.current!.click()}>Import</button>
            <button type="button" className="btn flex-1" onClick={onExport} disabled={!library.length}>Export</button>
            <input
              ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Library file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) onImport(file);
              }}
            />
          </div>
        </>
      ) : (
        <>
          <div className="p-3">
            <label className="sr-only" htmlFor="collection">Profession</label>
            <select id="collection" className="field" value={collection} onChange={(e) => setCollection(e.target.value)}>
              {COLLECTIONS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="Starter prompts">
            {COLLECTIONS.find((c) => c.id === collection)!.starters.map((starter) => (
              <li key={starter.id}>
                <button type="button" className="w-full rounded-md px-2.5 py-2 text-left hover:bg-sheet" onClick={() => onStarter(starter)}>
                  <span className="block font-semibold">{starter.title}</span>
                  <span className="line-clamp-2 text-sm text-muted">{starter.sections.task}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
