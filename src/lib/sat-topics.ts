import "server-only";
import { cache } from "react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { TOPIC_CONTENT, type TopicContent } from "@/lib/sat-topics-content";

// The public /sat-mavzulari pages, joined from two halves that are kept apart
// on purpose:
//
//   sat-topics-content.ts  SAT TOP's own words. Safe to publish.
//   public.questions       counts only. Never text.
//
// This module reads section, domain, skill and difficulty - four short
// category columns - and nothing else. It cannot return question text,
// rationale text, choices or answers, because it never selects them. That is
// the guarantee that lets these pages be crawlable while the bank itself
// stays behind sign-in, and it is enforced by the select() below rather than
// by anyone remembering.
//
// WHY THE COUNTS COME FROM THE DATABASE AT ALL. CLAUDE.md forbids hardcoding
// statistics in the UI, and it is right to: a page that says "245 Command of
// Evidence questions" is making a checkable claim about the product. Read it
// live and it cannot rot into a lie. If the read fails the page drops the
// numbers rather than guessing - the same choice getQuestionCount() makes,
// for the same reason.

export type SatTopic = TopicContent & {
  section: "math" | "rw";
  domain: string;
  total: number;
  easy: number;
  medium: number;
  hard: number;
};

export type SatDomainGroup = {
  section: "math" | "rw";
  domain: string;
  total: number;
  topics: SatTopic[];
};

type TaxonomyRow = {
  section: string | null;
  domain: string | null;
  skill: string | null;
  difficulty: string | null;
};

// 3,287 rows against Supabase's 1,000-row page is four round trips. That is
// the whole cost, it is paid on the server, and the routes that use it declare
// revalidate = 86400 - so in production this runs once a day, not once a
// visit. .order("id") is not decoration: .range() is OFFSET/LIMIT, and OFFSET
// without ORDER BY has no defined row order in Postgres, so the same row can
// arrive on two pages while another never arrives at all. The same bug was
// found and fixed in the question bank's filter tree; it is not repeated here.
const PAGE = 1000;

async function readTaxonomy(): Promise<TaxonomyRow[]> {
  const supabase = createServerSupabaseClient();
  const rows: TaxonomyRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("questions")
      .select("section,domain,skill,difficulty")
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const page = (data ?? []) as TaxonomyRow[];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return rows;
}

/**
 * Every topic that has an editorial entry AND at least one question behind it,
 * with its real counts. Null when the bank cannot be read - callers render the
 * prose without the figures rather than inventing them.
 *
 * cache() so the 29 statically generated topic pages and the index share one
 * read per render pass instead of each paying for its own.
 */
export const getSatTopics = cache(async (): Promise<SatTopic[] | null> => {
  try {
    const rows = await readTaxonomy();

    type Agg = { section: string; domain: string; total: number; easy: number; medium: number; hard: number };
    const bySkill = new Map<string, Agg>();
    for (const row of rows) {
      if (!row.skill || !row.domain || !row.section) continue;
      const agg =
        bySkill.get(row.skill) ??
        { section: row.section, domain: row.domain, total: 0, easy: 0, medium: 0, hard: 0 };
      agg.total += 1;
      if (row.difficulty === "E") agg.easy += 1;
      else if (row.difficulty === "M") agg.medium += 1;
      else if (row.difficulty === "H") agg.hard += 1;
      bySkill.set(row.skill, agg);
    }

    const topics: SatTopic[] = [];
    for (const content of TOPIC_CONTENT) {
      const agg = bySkill.get(content.skill);
      if (!agg) {
        // A `skill` in the content file that matches nothing in the bank. This
        // does not throw - one mistyped label should not take the whole
        // section down - but it must be loud, because the failure mode is a
        // page that looks fine and quietly claims the topic does not exist.
        console.error(
          `[sat-topics] no questions found for skill "${content.skill}" (slug ${content.slug}). ` +
            `The skill string must match public.questions.skill exactly.`
        );
        continue;
      }
      if (agg.section !== "math" && agg.section !== "rw") continue;
      topics.push({
        ...content,
        section: agg.section,
        domain: agg.domain,
        total: agg.total,
        easy: agg.easy,
        medium: agg.medium,
        hard: agg.hard,
      });
    }

    // The reverse check: a skill in the bank that nobody has written a page
    // for. Not an error - it is a content backlog item - but worth saying out
    // loud so it does not sit unnoticed.
    for (const skill of bySkill.keys()) {
      if (!TOPIC_CONTENT.some((c) => c.skill === skill)) {
        console.warn(`[sat-topics] bank skill "${skill}" has no public topic page yet.`);
      }
    }

    return topics;
  } catch (error) {
    console.error("[sat-topics] taxonomy unavailable:", error);
    return null;
  }
});

/** One topic by URL slug, or null if it has no page or the bank is unreadable. */
export async function getSatTopic(slug: string): Promise<SatTopic | null> {
  const topics = await getSatTopics();
  return topics?.find((t) => t.slug === slug) ?? null;
}

/**
 * Grouped for the index, Reading and Writing first then Math, and within each
 * section in the domain order the exam itself uses rather than alphabetically.
 */
export function groupByDomain(topics: SatTopic[]): SatDomainGroup[] {
  const order = [
    "Information and Ideas",
    "Craft and Structure",
    "Expression of Ideas",
    "Standard English Conventions",
    "Algebra",
    "Advanced Math",
    "Problem-Solving and Data Analysis",
    "Geometry and Trigonometry",
  ];
  const groups = new Map<string, SatDomainGroup>();
  for (const topic of topics) {
    const group =
      groups.get(topic.domain) ??
      { section: topic.section, domain: topic.domain, total: 0, topics: [] };
    group.total += topic.total;
    group.topics.push(topic);
    groups.set(topic.domain, group);
  }
  return [...groups.values()].sort((a, b) => {
    const ai = order.indexOf(a.domain);
    const bi = order.indexOf(b.domain);
    // A domain that is not in the list above (a new one added to the bank)
    // sorts last rather than to the front, which is what indexOf's -1 would do.
    return (ai === -1 ? order.length : ai) - (bi === -1 ? order.length : bi);
  });
}

/** Slugs for generateStaticParams. Static - deliberately not a database read. */
export function allTopicSlugs(): string[] {
  return TOPIC_CONTENT.map((c) => c.slug);
}
