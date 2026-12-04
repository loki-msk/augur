import { useState } from "react";
import { Dialog } from "./Dialog.js";
import { PROVIDERS, hostOf, providerInfo, validateBaseUrl } from "../translator/providers.js";
import type { ProviderConfig, ProviderId } from "../translator/providers.js";

type Saved = { id: ProviderId; apiKey: string; model: string; baseUrl: string };

const STORE = "augur.llm";
const EMPTY: Saved = { id: "gemini", apiKey: "", model: "", baseUrl: "" };

function load(): Saved {
  try {
    const raw = sessionStorage.getItem(STORE);
    if (!raw) return EMPTY;
    const v = JSON.parse(raw) as Partial<Saved>;
    const id = PROVIDERS.some(p => p.id === v.id) ? (v.id as ProviderId) : "gemini";
    return {
      id,
      apiKey: typeof v.apiKey === "string" ? v.apiKey : "",
      model: typeof v.model === "string" ? v.model : "",
      baseUrl: typeof v.baseUrl === "string" ? v.baseUrl : "",
    };
  } catch {
    return EMPTY;
  }
}

export type LlmState = {
  saved: Saved;
  // Undefined means offline translation.
  config: ProviderConfig | undefined;
  update: (patch: Partial<Saved>) => void;
  clear: () => void;
};

// A key in .env.local (local dev only) is the fallback. On the deployed site the
// visitor's own key lives in sessionStorage for this tab and goes nowhere else.
export function useLlmConfig(): LlmState {
  const [saved, setSaved] = useState<Saved>(load);
  const persist = (next: Saved) => {
    setSaved(next);
    try {
      if (next.apiKey || next.baseUrl) sessionStorage.setItem(STORE, JSON.stringify(next));
      else sessionStorage.removeItem(STORE);
    } catch {
      /* storage unavailable: settings last until reload */
    }
  };
  // Dev server only: a VITE_* value is inlined into any production bundle.
  const envKey = import.meta.env.DEV ? (import.meta.env.VITE_GEMINI_KEY as string | undefined) : undefined;
  const savedUsable =
    saved.id === "custom" ? validateBaseUrl(saved.baseUrl) === null : saved.apiKey.trim() !== "";
  const config: ProviderConfig | undefined = savedUsable
    ? {
        id: saved.id,
        apiKey: saved.apiKey.trim(),
        model: saved.model.trim() || undefined,
        baseUrl: saved.baseUrl.trim() || undefined,
      }
    : envKey
      ? { id: "gemini", apiKey: envKey }
      : undefined;
  return {
    saved,
    config,
    update: patch => persist({ ...saved, ...patch }),
    clear: () => persist({ ...EMPTY, id: saved.id }),
  };
}

const SHORT: Record<ProviderId, string> = { gemini: "Gemini", openai: "OpenAI", anthropic: "Claude", custom: "Other" };
const REPO = "https://github.com/loki-msk/augur/blob/main/src/translator";

export function KeyBox({ llm }: { llm: LlmState }) {
  const { saved, config, update, clear } = llm;
  const info = providerInfo(saved.id);
  const [touched, setTouched] = useState(false);
  const [open, setOpen] = useState(false);
  const urlError = saved.id === "custom" && touched ? validateBaseUrl(saved.baseUrl) : null;
  const host = hostOf({ id: saved.id, baseUrl: saved.baseUrl });
  const active = config !== undefined;

  return (
    <>
      <button type="button" className="rulebook-bar" onClick={() => setOpen(true)}>
        <span className="rulebook-text">
          <b>Live AI translation</b>
          <span className="dim opt"> &middot; Optional</span>
        </span>
        <span className={`mode${active ? " live" : ""}`}>
          <span className="mode-dot" aria-hidden="true" />
          <span className="mode-text">{active ? providerInfo(config.id).label : "Offline translation"}</span>
        </span>
        <span className="rulebook-action">{"\u270E"} Set up</span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Live AI translation" eyebrow="Optional" variant="drawer">
      <div className="settings-body">
        <p className="hint first">
          AUGUR works without a key, using prepared translations for the example questions. Add a
          key and a model translates any question you type. You still review the query before it runs.
        </p>
        <div className="field">
          <span className="field-label" id="llm-provider-label">
            Provider
          </span>
          <div className="seg" role="radiogroup" aria-labelledby="llm-provider-label">
            {PROVIDERS.map(p => (
              <button
                type="button"
                role="radio"
                aria-checked={saved.id === p.id}
                key={p.id}
                className={`seg-btn${saved.id === p.id ? " on" : ""}`}
                title={p.label}
                onClick={() => update({ id: p.id })}
              >
                {SHORT[p.id]}
              </button>
            ))}
          </div>
        </div>
        <div className="field-row">
          <div className="field grow">
            <label htmlFor="llm-key">API key</label>
            <input
              id="llm-key"
              type="password"
              placeholder={info.keyRequired ? `Paste a ${info.label} API key` : "API key (if your endpoint needs one)"}
              value={saved.apiKey}
              onChange={e => update({ apiKey: e.target.value })}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        </div>
        {saved.id === "custom" && (
          <div className="field">
            <label htmlFor="llm-url">Endpoint base URL</label>
            <input
              id="llm-url"
              placeholder="https://openrouter.ai/api/v1  or  http://localhost:11434/v1"
              value={saved.baseUrl}
              onChange={e => update({ baseUrl: e.target.value })}
              onBlur={() => setTouched(true)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        )}
        <div className="field-row">
          <div className="field grow">
            <label htmlFor="llm-model">Model</label>
            <input
              id="llm-model"
              placeholder={info.defaultModel ? `Default: ${info.defaultModel}` : "Model name"}
              value={saved.model}
              onChange={e => update({ model: e.target.value })}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          {(saved.apiKey || saved.baseUrl) && (
            <button type="button" className="btn btn-quiet" onClick={clear}>
              Remove key
            </button>
          )}
        </div>
        {urlError && (
          <p className="error" role="alert">
            {urlError}
          </p>
        )}
        <ul className="safe-list">
          <li>
            <b>Stays in this tab.</b> Held in session storage and gone when you close it. It is
            never written to a server or to the page URL.
          </li>
          <li>
            <b>Goes to {host} only.</b> AUGUR has no backend. The only request your key appears in
            is the one to that host. Check it yourself in DevTools, Network tab.
          </li>
          <li>
            <b>Open source.</b>{" "}
            <a href={`${REPO}/providers.ts`} target="_blank" rel="noreferrer">
              Read the provider code
            </a>
            . Two small files use the key: providers.ts and toQuery.ts.
          </li>
          <li>
            <b>Keep it low-risk.</b> Use a throwaway key with a spending limit, and delete it
            afterwards.
            {info.keyUrl && (
              <>
                {" "}
                Get one at{" "}
                <a href={info.keyUrl} target="_blank" rel="noreferrer">
                  {new URL(info.keyUrl).host}
                </a>
                .
              </>
            )}
          </li>
        </ul>
      </div>
      </Dialog>
    </>
  );
}