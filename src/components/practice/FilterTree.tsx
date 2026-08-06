"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { DomainGroup, Section } from "@/lib/practice";

const DIFFICULTIES = [
  { value: "E", label: "Easy" },
  { value: "M", label: "Medium" },
  { value: "H", label: "Hard" },
] as const;

const STATUSES = [
  { value: "unanswered", label: "Unanswered" },
  { value: "correct", label: "Correct" },
  { value: "incorrect", label: "Incorrect" },
  { value: "marked", label: "Marked for review" },
] as const;

// How many questions before the summary appears - a checkpoint, not a cap.
// Whichever is chosen, finishing one offers Continue, so this sets how often a
// student gets feedback rather than how much they are allowed to practise.
const SESSION_LENGTHS = [
  { value: "10", title: "Quick", detail: "10 questions" },
  { value: "25", title: "Standard", detail: "25 questions" },
  { value: "50", title: "Deep", detail: "50 questions" },
  { value: "endless", title: "Endless", detail: "No summary" },
] as const;

const DEFAULT_SESSION_LENGTH = "25";

export function FilterTree({ section, domains }: { section: Section; domains: DomainGroup[] }) {
  const router = useRouter();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [selectedSkills, setSelectedSkills] = useState<Set<string>>(new Set());
  const [difficulties, setDifficulties] = useState<Set<string>>(new Set());
  const [statuses, setStatuses] = useState<Set<string>>(new Set());
  const [sessionLength, setSessionLength] = useState<string>(DEFAULT_SESSION_LENGTH);

  const totalSelected = useMemo(() => {
    if (selectedSkills.size === 0) return domains.reduce((sum, d) => sum + d.skills.reduce((s, sk) => s + sk.total, 0), 0);
    let sum = 0;
    for (const d of domains) for (const sk of d.skills) if (selectedSkills.has(sk.skill)) sum += sk.total;
    return sum;
  }, [domains, selectedSkills]);

  function toggleDomain(domain: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(domain)) {
        next.delete(domain);
      } else {
        next.add(domain);
      }
      return next;
    });
  }

  function toggleSkill(skill: string) {
    setSelectedSkills((prev) => {
      const next = new Set(prev);
      if (next.has(skill)) {
        next.delete(skill);
      } else {
        next.add(skill);
      }
      return next;
    });
  }

  function toggleSet(set: Set<string>, setter: (s: Set<string>) => void, value: string) {
    const next = new Set(set);
    if (next.has(value)) {
      next.delete(value);
    } else {
      next.add(value);
    }
    setter(next);
  }

  function handleClear() {
    setSelectedSkills(new Set());
    setDifficulties(new Set());
    setStatuses(new Set());
    setSessionLength(DEFAULT_SESSION_LENGTH);
  }

  function handleStart() {
    const params = new URLSearchParams();
    if (selectedSkills.size > 0) params.set("skills", [...selectedSkills].join(","));
    if (difficulties.size > 0) params.set("difficulty", [...difficulties].join(","));
    if (statuses.size > 0) params.set("status", [...statuses].join(","));
    params.set("len", sessionLength);
    router.push(`/app/question-bank/${section}/practice?${params.toString()}`);
  }

  return (
    <div>
      <div className="mt-6 flex flex-col gap-2">
        {domains.map((group) => {
          const isOpen = expanded.has(group.domain);
          return (
            <div key={group.domain} className="rounded-[2px] border border-divider bg-surface">
              <button
                type="button"
                onClick={() => toggleDomain(group.domain)}
                className="flex min-h-11 w-full items-center justify-between px-4 text-left"
              >
                <span className="font-medium text-text">{group.domain}</span>
                <span className={`text-text-3 transition-transform ${isOpen ? "rotate-90" : ""}`}>›</span>
              </button>
              {isOpen && (
                <ul className="flex flex-col gap-1 border-t border-divider px-2 py-2">
                  {group.skills.map((skill) => {
                    const checked = selectedSkills.has(skill.skill);
                    return (
                      <li key={skill.skill}>
                        <button
                          type="button"
                          onClick={() => toggleSkill(skill.skill)}
                          className="flex min-h-11 w-full items-center gap-3 rounded-[2px] px-2 text-left hover:bg-canvas"
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-[2px] border ${
                              checked ? "border-blue bg-blue" : "border-input-border"
                            }`}
                          >
                            {checked && <span className="text-xs text-text">✓</span>}
                          </span>
                          <span className="flex-1 text-sm text-text">{skill.skill}</span>
                          <span className="text-xs text-text-3">
                            {skill.solved} of {skill.total}
                          </span>
                          {/* Coverage, not accuracy - see the note on the
                              dashboard. percentColor would paint a beginner's
                              every skill row red for not having got to them. */}
                          {skill.solvedPercent !== null && (
                            <span className="w-10 text-right text-xs font-medium text-text-2">
                              {skill.solvedPercent}%
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-6 flex flex-col gap-4 rounded-[2px] border border-divider bg-surface p-4">
        <div>
          <p className="mb-2 text-sm text-text-2">Difficulty</p>
          <div className="flex gap-2">
            {DIFFICULTIES.map((d) => (
              <FilterChip
                key={d.value}
                label={d.label}
                active={difficulties.has(d.value)}
                onClick={() => toggleSet(difficulties, setDifficulties, d.value)}
              />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-sm text-text-2">Status</p>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <FilterChip
                key={s.value}
                label={s.label}
                active={statuses.has(s.value)}
                onClick={() => toggleSet(statuses, setStatuses, s.value)}
              />
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-sm text-text-2">Session length</p>
          <div className="grid grid-cols-2 gap-2">
            {SESSION_LENGTHS.map((option) => {
              const active = sessionLength === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSessionLength(option.value)}
                  aria-pressed={active}
                  className={`flex min-h-11 flex-col justify-center rounded-[2px] border px-3 py-2 text-left ${
                    active ? "border-blue bg-blue/10" : "border-divider"
                  }`}
                >
                  <span className={`text-sm ${active ? "text-text" : "text-text-2"}`}>
                    {option.title}
                    {option.value === DEFAULT_SESSION_LENGTH && (
                      <span className="ml-1.5 text-[10px] uppercase tracking-wide text-yellow">Best</span>
                    )}
                  </span>
                  <span className="text-xs text-text-3">{option.detail}</span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-text-3">
            A checkpoint, not a limit — you can carry straight on afterwards.
          </p>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-14 z-30 flex items-center justify-between border-t border-divider bg-surface px-4 py-3 md:bottom-0 md:left-64">
        <button
          type="button"
          onClick={handleClear}
          className="flex min-h-11 items-center rounded-[2px] px-4 text-sm text-text-2 hover:text-text"
        >
          Clear all
        </button>
        <button
          type="button"
          onClick={handleStart}
          disabled={totalSelected === 0}
          className="flex min-h-11 items-center rounded-[2px] bg-blue-button px-6 text-sm font-medium text-on-accent disabled:opacity-50"
        >
          Start ({totalSelected})
        </button>
      </div>
    </div>
  );
}

function FilterChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex min-h-11 items-center rounded-[2px] border px-3 text-sm ${
        active ? "border-blue bg-blue/10 text-text" : "border-divider text-text-2"
      }`}
    >
      {label}
    </button>
  );
}
