import type { ProgramDef } from "../programs/index.js";

type Props = {
  programs: ProgramDef[];
  value: string;
  onChange: (id: string) => void;
};

const GLYPH: Record<string, string> = { estate: "\u00a7", benefits: "\u25c8" };

export function ProgramSelector({ programs, value, onChange }: Props) {
  return (
    <div className="programs" role="radiogroup" aria-label="Program">
      {programs.map(p => {
        const on = p.id === value;
        return (
          <button
            type="button"
            role="radio"
            aria-checked={on}
            key={p.id}
            className={`program-card${on ? " on" : ""}`}
            onClick={() => onChange(p.id)}
          >
            <span className="program-glyph" aria-hidden="true">
              {GLYPH[p.id] ?? "\u2022"}
            </span>
            <span className="program-text">
              <span className="program-name">{p.label}</span>
              <span className="program-desc">{p.description}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
