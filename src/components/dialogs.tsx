"use client";

import { useEffect, useState } from "react";
import type { OwnKey } from "@/lib/ai/client";
import { DEFAULT_MODELS } from "@/lib/ai/models";
import type { KeyedProviderId } from "@/lib/ai/providers";
import type { Draft } from "@/lib/library";
import { SECTION_IDS, TARGETS, type SectionId } from "@/lib/prompt/sections";
import { encodeShare, MAX_LINK, pickShared, type SharedPrompt } from "@/lib/share";
import type { Theme } from "@/lib/storage";
import { copyText, Dialog } from "./ui";

// --- Settings -----------------------------------------------------------------

interface SettingsProps {
  theme: Theme;
  onTheme: (theme: Theme) => void;
  ownKey: OwnKey | null;
  remembered: boolean;
  onKey: (key: OwnKey | null, remember: boolean) => void;
  siteAi: string;
  onClose: () => void;
}

const PROVIDER_NAMES: Record<KeyedProviderId, string> = { openai: "OpenAI", anthropic: "Anthropic (Claude)" };

export function SettingsDialog({ theme, onTheme, ownKey, remembered, onKey, siteAi, onClose }: SettingsProps) {
  const [provider, setProvider] = useState<KeyedProviderId>(ownKey?.provider ?? "openai");
  const [key, setKey] = useState("");
  const [model, setModel] = useState(ownKey?.model ?? "");
  const [remember, setRemember] = useState(remembered);
  const [error, setError] = useState("");

  return (
    <Dialog title="Settings" onClose={onClose}>
      <fieldset>
        <legend className="font-semibold">Theme</legend>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
          {(["system", "light", "dark"] as const).map((id) => (
            <label key={id} className="flex min-h-10 items-center gap-2">
              <input type="radio" name="theme" checked={theme === id} onChange={() => onTheme(id)} />
              {{ system: "Match my device", light: "Light", dark: "Dark" }[id]}
            </label>
          ))}
        </div>
      </fieldset>

      <section className="mt-6 border-t border-line pt-5">
        <h3 className="font-semibold">AI from this site</h3>
        <p className="mt-1 text-muted">{siteAi}</p>
      </section>

      <section className="mt-6 border-t border-line pt-5">
        <h3 className="font-semibold">Your own key</h3>
        <p className="mt-1 text-muted">Use your own AI account, without this site’s daily limit. Requests go from your browser straight to the provider, and the provider bills you.</p>
        {ownKey ? (
          <div className="mt-3 rounded-md bg-pine-wash p-3">
            <p>Using your {PROVIDER_NAMES[ownKey.provider]} key, ending in {ownKey.key.slice(-4)}. {remembered ? "It is remembered on this device." : "It is forgotten when you close this tab."}</p>
            <button type="button" className="btn mt-3" onClick={() => onKey(null, false)}>Remove key</button>
          </div>
        ) : (
          <form
            className="mt-3 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = key.trim();
              // Header values may only hold plain characters; anything else fails in a confusing way later.
              if (!/^[\x21-\x7e]{20,}$/.test(trimmed)) return setError("That does not look like a complete API key. Copy it again from your provider.");
              onKey({ provider, key: trimmed, model: model.trim() }, remember);
              setKey("");
            }}
          >
            <label className="block"><span className="mb-1 block font-medium">Provider</span>
              <select className="field" value={provider} onChange={(e) => setProvider(e.target.value as KeyedProviderId)}>
                {Object.entries(PROVIDER_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <label className="block"><span className="mb-1 block font-medium">API key</span>
              <input className="field font-mono" type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => { setKey(e.target.value); setError(""); }} aria-invalid={Boolean(error)} aria-describedby={error ? "key-error" : undefined} />
            </label>
            {error && <p id="key-error" role="alert" className="text-fix">{error}</p>}
            <label className="block"><span className="mb-1 block font-medium">Model <span className="font-normal text-muted">(optional)</span></span>
              <input className="field font-mono" autoComplete="off" spellCheck={false} placeholder={DEFAULT_MODELS[provider]} value={model} onChange={(e) => setModel(e.target.value)} />
            </label>
            <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Remember on this device</label>
            <div className="rounded-md bg-note-wash p-3 text-sm">
              <p className="font-semibold text-note">Before you add a key</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                <li>It is stored unencrypted in this browser. Anyone using this device, and some browser extensions, could read it.</li>
                <li>Use a separate key with a low spending limit, and delete it at the provider when you are done.</li>
                <li>Do not add a key on a shared computer.</li>
              </ul>
            </div>
            <button type="submit" className="btn btn-main">Use this key</button>
          </form>
        )}
      </section>
    </Dialog>
  );
}

// --- Share --------------------------------------------------------------------

export function ShareDialog({ draft, onClose }: { draft: Draft; onClose: () => void }) {
  const target = TARGETS[draft.target];
  const filled = target.order.filter((id) => draft.sections[id].trim());
  const hasValues = Object.values(draft.values).some((v) => v.trim());
  const [chosen, setChosen] = useState<SectionId[]>(filled);
  const [title, setTitle] = useState(Boolean(draft.title));
  const [values, setValues] = useState(false);
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState<boolean | null>(null);

  useEffect(() => {
    let current = true;
    if (!chosen.length) return;
    encodeShare(pickShared(draft, { sections: chosen, title, values })).then((code) => {
      if (current) setLink(`${location.origin}${location.pathname}#p=${code}`);
    });
    return () => { current = false; };
  }, [draft, chosen, title, values]);

  const change = (update: () => void) => { setCopied(null); setLink(""); update(); };
  const tooLong = link.length > MAX_LINK;
  return (
    <Dialog title="Share this prompt" onClose={onClose}>
      <p>The link itself contains the text you tick. No copy is kept on a server, so a link cannot be taken back, and anyone who has it can read it.</p>
      <fieldset className="mt-4">
        <legend className="font-semibold">Include</legend>
        {filled.map((id) => (
          <label key={id} className="flex min-h-10 items-center gap-2">
            <input type="checkbox" checked={chosen.includes(id)} onChange={(e) => change(() => setChosen(SECTION_IDS.filter((s) => (s === id ? e.target.checked : chosen.includes(s)))))} />
            <span className="shrink-0">{target.sections[id].label}</span>
            <span className="truncate text-sm text-muted">{draft.sections[id]}</span>
          </label>
        ))}
        {draft.title && <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={title} onChange={(e) => change(() => setTitle(e.target.checked))} />Title</label>}
        {hasValues && <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={values} onChange={(e) => change(() => setValues(e.target.checked))} />Variable values I filled in</label>}
      </fieldset>
      {chosen.length === 0 ? <p className="mt-4 text-fix">Tick at least one section.</p> : tooLong ? (
        <p className="mt-4 text-fix" role="alert">This is too long for a link. Untick a long section, or export it as a file from your library.</p>
      ) : (
        <div className="mt-4">
          <label htmlFor="share-link" className="font-semibold">Link</label>
          <div className="mt-1 flex gap-2">
            <input id="share-link" className="field font-mono text-sm" readOnly value={link} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn btn-main" disabled={!link} onClick={async () => setCopied(await copyText(link))}>Copy link</button>
          </div>
          <p role="status" className="mt-2 text-sm text-muted">
            {copied === true ? "Link copied." : copied === false ? "Your browser blocked copying. Select the link and copy it yourself." : link.length > 4_000 ? "This is a long link. Some chat apps may cut it off, so test it first." : ""}
          </p>
        </div>
      )}
    </Dialog>
  );
}

export function SharedDialog({ shared, onOpen, onClose }: { shared: SharedPrompt | "broken"; onOpen: (shared: SharedPrompt) => void; onClose: () => void }) {
  if (shared === "broken") {
    return (
      <Dialog title="This link does not work" onClose={onClose}>
        <p>Part of it may be missing. Ask the sender to copy the whole link again.</p>
        <button type="button" className="btn btn-main mt-4" onClick={onClose}>Go to my workspace</button>
      </Dialog>
    );
  }
  const target = TARGETS[shared.target];
  return (
    <Dialog title={shared.title || "Someone shared a prompt with you"} onClose={onClose}>
      <p className="text-muted">{target.label} prompt. Read it before you use it: a prompt can contain instructions you would not want to run.</p>
      <div className="mt-4 space-y-4">
        {target.order.filter((id) => shared.sections[id].trim()).map((id) => (
          <section key={id}>
            <h3 className="font-semibold">{target.sections[id].label}</h3>
            <p className="prompt-text mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{shared.sections[id]}</p>
          </section>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        <button type="button" className="btn btn-main" onClick={() => onOpen(shared)}>Open in my workspace</button>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  );
}

// --- Shortcuts ------------------------------------------------------------------

export function ShortcutsDialog({ mod, onClose }: { mod: string; onClose: () => void }) {
  const rows = [
    [`${mod} S`, "Save"],
    [`${mod} Enter`, "Run the main action in the start box"],
    [`${mod} K`, "Search saved prompts"],
    ["Alt C", "Copy the finished prompt"],
    ["Alt N", "New prompt"],
    [`${mod} /`, "Show this list"],
    ["Esc", "Close a window"],
  ];
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose}>
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-5 gap-y-3">
        {rows.map(([keys, action]) => (
          <div key={keys} className="contents">
            <dt className="flex gap-1">{keys.split(" ").map((k) => <kbd key={k} className="rounded border border-field bg-paper px-2 py-0.5 font-mono text-sm">{k}</kbd>)}</dt>
            <dd>{action}</dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
