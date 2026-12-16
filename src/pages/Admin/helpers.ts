import type { Player } from "../../types";
import type { DayState, ScheduleOp } from "./types";
import { formatLocalDate } from "../../utils/dates";
import { REPEAT_COOLDOWN_DAYS, orderRepeatCandidateIds } from "../../api/dailyFallback";

/**
 * Local `YYYY-MM-DD` days from `daysBack` days before `now` up to (not including)
 * `daysAhead` days after it. Each day is built with the local Date constructor,
 * so no time of day is carried over and DST changes never skip or repeat a day.
 */
export function getDateRange(daysBack: number, daysAhead: number, now: Date = new Date()): string[] {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const dates: string[] = [];
  for (let i = -daysBack; i < daysAhead; i++) {
    dates.push(formatLocalDate(new Date(y, m, d + i)));
  }
  return dates;
}

/**
 * Move an item within a list from one index to another (pure).
 * Returns the input list unchanged for no-op or out-of-range moves.
 */
export function reorderList<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return list;
  }
  const result = [...list];
  const [moved] = result.splice(from, 1);
  result.splice(to, 0, moved);
  return result;
}

/**
 * Compute the new day states and the DB writes needed when a player is
 * dragged from one day onto another. Returns null when the move is not
 * allowed: past days and today are locked (matching the Clear-button rules),
 * and a suggestion cannot displace an assigned player.
 *
 * - assigned → assigned day: swap both schedule rows
 * - assigned → open day: move the row; the target's suggestion backfills the source day
 * - suggestion → open day: swap suggestions locally, no writes
 */
export function movePlayerBetweenDays(
  days: DayState[],
  sourceDate: string,
  targetDate: string,
  today: string,
): { days: DayState[]; ops: ScheduleOp[] } | null {
  if (sourceDate === targetDate) return null;
  if (sourceDate <= today || targetDate <= today) return null;
  const source = days.find((d) => d.date === sourceDate);
  const target = days.find((d) => d.date === targetDate);
  if (!source || !target) return null;

  if (source.assignedPlayer) {
    if (target.assignedPlayer) {
      return {
        days: days.map((d) => {
          if (d.date === sourceDate) return { ...d, assignedPlayer: target.assignedPlayer };
          if (d.date === targetDate) return { ...d, assignedPlayer: source.assignedPlayer };
          return d;
        }),
        ops: [
          { type: "upsert", date: targetDate, playerId: source.assignedPlayer.id },
          { type: "upsert", date: sourceDate, playerId: target.assignedPlayer.id },
        ],
      };
    }
    return {
      days: days.map((d) => {
        if (d.date === sourceDate) return { ...d, assignedPlayer: null, suggestion: target.suggestion };
        if (d.date === targetDate) return { ...d, assignedPlayer: source.assignedPlayer, suggestion: null };
        return d;
      }),
      ops: [
        { type: "upsert", date: targetDate, playerId: source.assignedPlayer.id },
        { type: "delete", date: sourceDate },
      ],
    };
  }

  if (!source.suggestion || target.assignedPlayer) return null;
  return {
    days: days.map((d) => {
      if (d.date === sourceDate) return { ...d, suggestion: target.suggestion };
      if (d.date === targetDate) return { ...d, suggestion: source.suggestion };
      return d;
    }),
    ops: [],
  };
}

/**
 * Re-roll the suggestions for all open (unassigned, non-past) days from the
 * given pool of unused players. Assigned and past days are left untouched.
 * `random` is injectable for deterministic tests.
 */
export function reshuffleSuggestions(
  days: DayState[],
  pool: Player[],
  today: string,
  random: () => number = Math.random,
): DayState[] {
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }

  let idx = 0;
  return days.map((day) => {
    if (day.date < today || day.assignedPlayer) return day;
    return { ...day, suggestion: shuffled[idx++] ?? null };
  });
}

/**
 * Player ids the schedule may suggest for open days. While any seed is unused,
 * that is the unused seeds. Once every seed has been used, it is the same
 * repeat candidates the daily auto-pick uses: earlier daily players, minus the
 * players of the most recent days (`orderRepeatCandidateIds`).
 */
export function getSuggestionPoolIds(
  seedIds: string[],
  rows: { date: string; player_id: string }[],
  random: () => number = Math.random,
): { ids: string[]; repeats: boolean } {
  const usedIds = new Set(rows.map((r) => r.player_id));
  const unusedSeeds = seedIds.filter((id) => !usedIds.has(id));
  if (unusedSeeds.length > 0) return { ids: unusedSeeds, repeats: false };
  return { ids: orderRepeatCandidateIds(rows, REPEAT_COOLDOWN_DAYS, random), repeats: true };
}

/** Pool players not yet assigned to any listed day (an approved player leaves the pool). */
export function availableSuggestions(pool: Player[], days: DayState[]): Player[] {
  const assigned = new Set(days.flatMap((d) => (d.assignedPlayer ? [d.assignedPlayer.id] : [])));
  return pool.filter((p) => !assigned.has(p.id));
}

/** A random pool player whose id is not in `exclude`, or null if none is left. */
export function pickSuggestion(
  pool: Player[],
  exclude: Set<string>,
  random: () => number = Math.random,
): Player | null {
  const left = pool.filter((p) => !exclude.has(p.id));
  return left.length > 0 ? left[Math.floor(random() * left.length)] : null;
}
