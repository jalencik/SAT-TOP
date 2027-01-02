import "server-only";
import { getCurrentUserId } from "@/lib/current-user";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { makeCode, readCode, togetherDays } from "@/lib/rope-math";

// THE ROPE TEAM (the owner's pick, Jan 2 2027): two friends on the 30-day climb
// together. Tables and why they look the way they do:
// supabase/migrations/20270102180000_a_rope_team_of_two.sql.
//
// HOW THIS READS ANOTHER STUDENT, and only this much (CLAUDE.md #3). Every read
// starts from the signed-in student's own row (user_id = me). Only when that
// row puts them on a team does it read the other member of THAT team, and of
// them only: the first word of their name, their streak and whether today is
// done, through dashboard_stats (scalars only). Nothing else of the partner is
// read or returned.
//
// IF THE 30-DAY PAGE SAYS ROPE TEAMS ARE NOT READY, the migration above has not
// been run yet. The climb itself does not depend on it: a failed read hides
// the rope team and the rest of the page works.

export type RopeClimber = { name: string; streakDays: number; practicedToday: boolean };

export type RopeTeam =
  | { state: "none" }
  | { state: "waiting"; code: string }
  | { state: "full"; code: string; me: RopeClimber; partner: RopeClimber; together: number }
  | { state: "unavailable" };

type StatsRow = { streak_days: number | string; practiced_today: boolean };

async function climberOf(userId: string, fallbackName: string): Promise<RopeClimber> {
  const supabase = createServerSupabaseClient();
  const [stats, profile] = await Promise.all([
    supabase.rpc("dashboard_stats", { p_user_id: userId }).single<StatsRow>(),
    supabase.from("profiles").select("name").eq("id", userId).maybeSingle<{ name: string | null }>(),
  ]);
  if (stats.error) throw new Error(stats.error.message);
  const first = profile.data?.name?.trim().split(/\s+/)[0];
  return {
    name: first || fallbackName,
    streakDays: Number(stats.data.streak_days ?? 0),
    practicedToday: stats.data.practiced_today === true,
  };
}

export async function getRopeTeam(names: { me: string; partner: string }): Promise<RopeTeam> {
  try {
    const me = await getCurrentUserId();
    const supabase = createServerSupabaseClient();
    const { data: mine, error } = await supabase
      .from("rope_members")
      .select("team_id, rope_teams(code)")
      .eq("user_id", me)
      .maybeSingle<{ team_id: string; rope_teams: { code: string } | null }>();
    if (error) return { state: "unavailable" };
    if (!mine) return { state: "none" };
    const code = mine.rope_teams?.code ?? "";

    const { data: others, error: othersError } = await supabase
      .from("rope_members")
      .select("user_id")
      .eq("team_id", mine.team_id)
      .neq("user_id", me)
      .limit(1);
    if (othersError) return { state: "unavailable" };
    const partnerId = others?.[0]?.user_id;
    if (!partnerId) return { state: "waiting", code };

    const [meClimber, partner] = await Promise.all([climberOf(me, names.me), climberOf(partnerId, names.partner)]);
    return { state: "full", code, me: { ...meClimber, name: names.me }, partner, together: togetherDays(meClimber, partner) };
  } catch {
    return { state: "unavailable" };
  }
}

export type RopeResult = { ok: true } | { ok: false; reason: "no-code" | "not-found" | "full" | "already" | "error" };

export async function createRopeTeam(): Promise<RopeResult> {
  const me = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data: mine } = await supabase.from("rope_members").select("team_id").eq("user_id", me).maybeSingle();
  if (mine) return { ok: false, reason: "already" };

  for (let tries = 0; tries < 5; tries++) {
    const { data: team, error } = await supabase
      .from("rope_teams")
      .insert({ code: makeCode(), created_by: me })
      .select("id")
      .single<{ id: string }>();
    if (error) {
      if (error.code === "23505") continue; // the code was taken: draw another
      return { ok: false, reason: "error" };
    }
    const { error: joinError } = await supabase.from("rope_members").insert({ user_id: me, team_id: team.id, slot: 1 });
    if (joinError) {
      await supabase.from("rope_teams").delete().eq("id", team.id).eq("created_by", me);
      return { ok: false, reason: joinError.code === "23505" ? "already" : "error" };
    }
    return { ok: true };
  }
  return { ok: false, reason: "error" };
}

export async function joinRopeTeam(typed: string): Promise<RopeResult> {
  const code = readCode(typed);
  if (!code) return { ok: false, reason: "no-code" };
  const me = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data: mine } = await supabase.from("rope_members").select("team_id").eq("user_id", me).maybeSingle();
  if (mine) return { ok: false, reason: "already" };

  const { data: team } = await supabase.from("rope_teams").select("id").eq("code", code).maybeSingle<{ id: string }>();
  if (!team) return { ok: false, reason: "not-found" };
  // Slot 2 is free only once: the unique (team_id, slot) turns a second joiner away.
  const { error } = await supabase.from("rope_members").insert({ user_id: me, team_id: team.id, slot: 2 });
  if (error) return { ok: false, reason: error.code === "23505" ? "full" : "error" };
  return { ok: true };
}

// Leaving unties the rope for both: the team goes, and its other member is free
// to make or join another.
export async function leaveRopeTeam(): Promise<RopeResult> {
  const me = await getCurrentUserId();
  const supabase = createServerSupabaseClient();
  const { data: mine } = await supabase.from("rope_members").select("team_id").eq("user_id", me).maybeSingle<{ team_id: string }>();
  if (!mine) return { ok: true };
  const { error } = await supabase.from("rope_teams").delete().eq("id", mine.team_id);
  return error ? { ok: false, reason: "error" } : { ok: true };
}
