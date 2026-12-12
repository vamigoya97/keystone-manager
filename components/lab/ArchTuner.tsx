"use client";

import { useEffect, useState } from "react";
import { ARCH_DEFAULTS, ARCH_KNOBS, type ArchTuning } from "@/components/nfc/archTuning";

const STORE = "lab-arch-tuning";

/** The lab's arch numbers: the defaults, with any changes kept in this browser between visits. */
export function useLabArchTuning() {
  const [tuning, setTuning] = useState<ArchTuning>(ARCH_DEFAULTS);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE) ?? "null");
      if (saved && typeof saved === "object") setTuning({ ...ARCH_DEFAULTS, ...saved });
    } catch {}
  }, []);
  const update = (next: ArchTuning) => {
    setTuning(next);
    localStorage.setItem(STORE, JSON.stringify(changed(next)));
  };
  return [tuning, update] as const;
}

/** Only the values that differ from the live defaults. */
function changed(t: ArchTuning): Partial<ArchTuning> {
  return Object.fromEntries(Object.entries(t).filter(([k, v]) => ARCH_DEFAULTS[k as keyof ArchTuning] !== v));
}

/**
 * Floating panel of sliders for the arch claim control. Changes show on every
 * lab phone at once; Replay restarts the claim phones so the drop-in plays
 * again. Copy values puts the changes on the clipboard to be made the live
 * defaults (components/nfc/archTuning.ts, ARCH_DEFAULTS).
 */
export default function ArchTuner({ tuning, onChange, onReplay }: { tuning: ArchTuning; onChange: (t: ArchTuning) => void; onReplay: () => void }) {
  const [open, setOpen] = useState(true);
  const [copied, setCopied] = useState(false);
  const diff = changed(tuning);
  const count = Object.keys(diff).length;

  async function copy() {
    await navigator.clipboard.writeText(`Arch tuning (components/nfc/archTuning.ts ARCH_DEFAULTS):\n${JSON.stringify(diff, null, 2)}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <aside
      aria-label="Arch tuning"
      className="fixed top-4 right-4 z-50 flex max-h-[calc(100dvh-2rem)] w-72 flex-col rounded-2xl border border-border-default bg-surface-raised/95 text-[12px] shadow-2xl backdrop-blur"
    >
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-[13px] font-semibold text-text-primary">
          Arch tuning {open ? "▾" : "▸"}
        </button>
        <span className="text-text-secondary">{count ? `${count} changed` : "Live values"}</span>
      </div>
      {open && (
        <>
          <div className="overflow-y-auto px-4 pb-2">
            {ARCH_KNOBS.map((g) => (
              <fieldset key={g.group} className="mb-3">
                <legend className="mb-1.5 text-[11px] font-medium tracking-wide text-text-secondary uppercase">{g.group}</legend>
                {g.knobs.map((k) => {
                  const v = tuning[k.key];
                  const edited = v !== ARCH_DEFAULTS[k.key];
                  return (
                    <label key={k.key} className="mb-1.5 block">
                      <span className="flex justify-between">
                        <span className={edited ? "text-accent" : "text-text-primary"}>{k.label}</span>
                        <button
                          type="button"
                          title={edited ? `Back to ${ARCH_DEFAULTS[k.key]}` : undefined}
                          disabled={!edited}
                          onClick={(e) => {
                            e.preventDefault();
                            onChange({ ...tuning, [k.key]: ARCH_DEFAULTS[k.key] });
                          }}
                          className="font-mono text-text-secondary tabular-nums enabled:hover:text-text-primary"
                        >
                          {v}
                          {k.unit ?? ""}
                        </button>
                      </span>
                      <input
                        type="range"
                        min={k.min}
                        max={k.max}
                        step={k.step}
                        value={v}
                        onChange={(e) => onChange({ ...tuning, [k.key]: Number(e.target.value) })}
                        className="w-full accent-[var(--color-accent,#fff)]"
                      />
                    </label>
                  );
                })}
              </fieldset>
            ))}
          </div>
          <div className="flex gap-2 border-t border-border-default px-4 py-3">
            <button onClick={onReplay} className="flex-1 rounded-lg bg-surface-elevated px-2 py-1.5 text-text-primary">
              Replay
            </button>
            <button onClick={() => onChange(ARCH_DEFAULTS)} disabled={!count} className="flex-1 rounded-lg px-2 py-1.5 text-text-secondary enabled:hover:text-text-primary disabled:opacity-40">
              Reset
            </button>
            <button onClick={copy} disabled={!count} className="flex-1 rounded-lg bg-text-primary px-2 py-1.5 font-medium text-surface disabled:opacity-40">
              {copied ? "Copied" : "Copy values"}
            </button>
          </div>
        </>
      )}
    </aside>
  );
}
