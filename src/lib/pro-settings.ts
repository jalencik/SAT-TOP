import "server-only";
import { createServerSupabaseClient } from "@/lib/supabase/server";

// WHAT STAFF FILL IN FOR SAT TOP PRO (migration 20270102180000): the weekly
// live lesson, the score promise's switch and terms, and the teacher videos.
// Read on the server only - the join link is for Pro students - and read so
// that a table the owner has not created yet is "nothing set", never a crash.

export type LiveHour = {
  /** When the next lesson starts, as an ISO time, or null when none is set. */
  startsAt: string | null;
  topic: string;
  teacher: string;
  /** The join link (Zoom, Google Meet, Telegram). Pro only. */
  link: string;
};

export type ScorePromise = { on: boolean; terms: string };

export type TeacherVideo = { youtubeId: string; teacher: string };

export const EMPTY_LIVE_HOUR: LiveHour = { startsAt: null, topic: "", teacher: "", link: "" };

export function notReady(error: { code?: string } | null): boolean {
  return ["PGRST205", "42P01"].includes(error?.code ?? "");
}

const text = (v: unknown, max = 2000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function parseLiveHour(data: unknown): LiveHour {
  const d = (data ?? {}) as Record<string, unknown>;
  const startsAt = typeof d.startsAt === "string" && !Number.isNaN(Date.parse(d.startsAt)) ? d.startsAt : null;
  const link = text(d.link, 500);
  return {
    startsAt,
    topic: text(d.topic, 200),
    teacher: text(d.teacher, 100),
    link: /^https:\/\/[^\s]+$/.test(link) ? link : "",
  };
}

export function parseScorePromise(data: unknown): ScorePromise {
  const d = (data ?? {}) as Record<string, unknown>;
  return { on: d.on === true, terms: text(d.terms, 8000) };
}

async function readSetting(key: "live_hour" | "score_promise"): Promise<unknown> {
  const { data, error } = await createServerSupabaseClient()
    .from("pro_settings")
    .select("data")
    .eq("key", key)
    .maybeSingle();
  if (notReady(error)) return null;
  if (error) throw error;
  return data?.data ?? null;
}

export async function readLiveHour(): Promise<LiveHour> {
  return parseLiveHour(await readSetting("live_hour"));
}

export async function readScorePromise(): Promise<ScorePromise> {
  return parseScorePromise(await readSetting("score_promise"));
}

export async function readTeacherVideo(questionId: string): Promise<TeacherVideo | null> {
  const { data, error } = await createServerSupabaseClient()
    .from("question_videos")
    .select("youtube_id, teacher")
    .eq("question_id", questionId)
    .maybeSingle();
  if (notReady(error)) return null;
  if (error) throw error;
  return data ? { youtubeId: data.youtube_id as string, teacher: (data.teacher as string) ?? "" } : null;
}

/**
 * Whether the next lesson is still worth showing: it has not started more
 * than two hours ago (so a student who arrives late still finds the link).
 */
export function liveHourIsAhead(hour: LiveHour, now: number = Date.now()): boolean {
  if (!hour.startsAt) return false;
  return Date.parse(hour.startsAt) + 2 * 60 * 60 * 1000 > now;
}
