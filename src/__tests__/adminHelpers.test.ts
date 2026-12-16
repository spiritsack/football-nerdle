import { describe, it, expect } from "vitest";
import {
  reshuffleSuggestions, reorderList, movePlayerBetweenDays, getDateRange,
  getSuggestionPoolIds, availableSuggestions, pickSuggestion,
} from "../pages/Admin/helpers";
import { REPEAT_COOLDOWN_DAYS } from "../api/dailyFallback";
import type { DayState } from "../pages/Admin/types";
import type { Player } from "../types";

function player(id: string): Player {
  return { id, name: `Player ${id}`, thumbnail: "", nationality: "Norway" };
}

function day(date: string, assigned: Player | null = null, suggestion: Player | null = null): DayState {
  return { date, assignedPlayer: assigned, suggestion };
}

const TODAY = "2026-06-10";

describe("reshuffleSuggestions", () => {
  it("leaves past days and assigned days untouched", () => {
    const past = day("2026-06-09", null, player("old"));
    const assigned = day("2026-06-10", player("a"), null);
    const open = day("2026-06-11");
    const result = reshuffleSuggestions([past, assigned, open], [player("x")], TODAY, () => 0);
    expect(result[0]).toBe(past);
    expect(result[1]).toBe(assigned);
    expect(result[2].suggestion?.id).toBe("x");
  });

  it("fills open days from the pool without repeats", () => {
    const days = [day("2026-06-10"), day("2026-06-11"), day("2026-06-12")];
    const pool = [player("a"), player("b"), player("c"), player("d")];
    const result = reshuffleSuggestions(days, pool, TODAY);
    const ids = result.map((d) => d.suggestion!.id);
    expect(new Set(ids).size).toBe(3);
    for (const id of ids) expect(pool.some((p) => p.id === id)).toBe(true);
  });

  it("sets suggestion to null when the pool runs out", () => {
    const days = [day("2026-06-10"), day("2026-06-11")];
    const result = reshuffleSuggestions(days, [player("only")], TODAY);
    expect(result[0].suggestion?.id).toBe("only");
    expect(result[1].suggestion).toBeNull();
  });

  it("is deterministic with an injected random source", () => {
    const days = [day("2026-06-10"), day("2026-06-11")];
    const pool = [player("a"), player("b"), player("c")];
    const r1 = reshuffleSuggestions(days, pool, TODAY, () => 0.5);
    const r2 = reshuffleSuggestions(days, pool, TODAY, () => 0.5);
    expect(r1.map((d) => d.suggestion?.id)).toEqual(r2.map((d) => d.suggestion?.id));
  });

  it("does not mutate the input arrays", () => {
    const days = [day("2026-06-10")];
    const pool = [player("a"), player("b")];
    const poolCopy = [...pool];
    reshuffleSuggestions(days, pool, TODAY);
    expect(days[0].suggestion).toBeNull();
    expect(pool).toEqual(poolCopy);
  });
});

describe("reorderList", () => {
  const list = ["a", "b", "c", "d"];

  it("moves an item down the list", () => {
    expect(reorderList(list, 0, 2)).toEqual(["b", "c", "a", "d"]);
  });

  it("moves an item up the list", () => {
    expect(reorderList(list, 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("returns the input unchanged for no-op or out-of-range moves", () => {
    expect(reorderList(list, 1, 1)).toBe(list);
    expect(reorderList(list, -1, 2)).toBe(list);
    expect(reorderList(list, 0, 4)).toBe(list);
  });

  it("does not mutate the input", () => {
    reorderList(list, 0, 3);
    expect(list).toEqual(["a", "b", "c", "d"]);
  });
});

describe("movePlayerBetweenDays", () => {
  it("swaps two assigned players and emits two upserts", () => {
    const days = [
      day("2026-06-11", player("a")),
      day("2026-06-12", player("b")),
    ];
    const result = movePlayerBetweenDays(days, "2026-06-11", "2026-06-12", TODAY);
    expect(result).not.toBeNull();
    expect(result!.days[0].assignedPlayer?.id).toBe("b");
    expect(result!.days[1].assignedPlayer?.id).toBe("a");
    expect(result!.ops).toEqual([
      { type: "upsert", date: "2026-06-12", playerId: "a" },
      { type: "upsert", date: "2026-06-11", playerId: "b" },
    ]);
  });

  it("moves an assigned player to an open day and backfills the source with the target's suggestion", () => {
    const days = [
      day("2026-06-11", player("a")),
      day("2026-06-12", null, player("s")),
    ];
    const result = movePlayerBetweenDays(days, "2026-06-11", "2026-06-12", TODAY);
    expect(result!.days[0].assignedPlayer).toBeNull();
    expect(result!.days[0].suggestion?.id).toBe("s");
    expect(result!.days[1].assignedPlayer?.id).toBe("a");
    expect(result!.days[1].suggestion).toBeNull();
    expect(result!.ops).toEqual([
      { type: "upsert", date: "2026-06-12", playerId: "a" },
      { type: "delete", date: "2026-06-11" },
    ]);
  });

  it("swaps suggestions locally with no DB writes", () => {
    const days = [
      day("2026-06-11", null, player("s1")),
      day("2026-06-12", null, player("s2")),
    ];
    const result = movePlayerBetweenDays(days, "2026-06-11", "2026-06-12", TODAY);
    expect(result!.days[0].suggestion?.id).toBe("s2");
    expect(result!.days[1].suggestion?.id).toBe("s1");
    expect(result!.ops).toEqual([]);
  });

  it("rejects dropping a suggestion onto an assigned day", () => {
    const days = [
      day("2026-06-11", null, player("s")),
      day("2026-06-12", player("a")),
    ];
    expect(movePlayerBetweenDays(days, "2026-06-11", "2026-06-12", TODAY)).toBeNull();
  });

  it("rejects moves involving today or past days", () => {
    const days = [
      day("2026-06-09", player("past")),
      day("2026-06-10", player("today")),
      day("2026-06-11", player("future")),
    ];
    expect(movePlayerBetweenDays(days, "2026-06-09", "2026-06-11", TODAY)).toBeNull();
    expect(movePlayerBetweenDays(days, "2026-06-10", "2026-06-11", TODAY)).toBeNull();
    expect(movePlayerBetweenDays(days, "2026-06-11", "2026-06-10", TODAY)).toBeNull();
  });

  it("rejects same-day drops, unknown dates, and empty source days", () => {
    const days = [day("2026-06-11", player("a")), day("2026-06-12")];
    expect(movePlayerBetweenDays(days, "2026-06-11", "2026-06-11", TODAY)).toBeNull();
    expect(movePlayerBetweenDays(days, "2026-06-11", "2026-06-20", TODAY)).toBeNull();
    expect(movePlayerBetweenDays(days, "2026-06-12", "2026-06-11", TODAY)).toBeNull();
  });

  it("does not mutate the input days", () => {
    const days = [day("2026-06-11", player("a")), day("2026-06-12", player("b"))];
    movePlayerBetweenDays(days, "2026-06-11", "2026-06-12", TODAY);
    expect(days[0].assignedPlayer?.id).toBe("a");
    expect(days[1].assignedPlayer?.id).toBe("b");
  });
});

describe("getDateRange", () => {
  it("getDateRange lists local days around now", () => {
    expect(getDateRange(2, 3, new Date(2026, 9, 22, 0, 30))).toEqual([
      "2026-10-20",
      "2026-10-21",
      "2026-10-22",
      "2026-10-23",
      "2026-10-24",
    ]);
  });

  it("does not skip or repeat a day across the EU DST change", () => {
    expect(getDateRange(1, 3, new Date(2026, 9, 25, 1, 30))).toEqual([
      "2026-10-24",
      "2026-10-25",
      "2026-10-26",
      "2026-10-27",
    ]);
  });

  it("crosses month and year boundaries", () => {
    expect(getDateRange(1, 2, new Date(2026, 11, 31, 12))).toEqual(["2026-12-30", "2026-12-31", "2027-01-01"]);
    expect(getDateRange(1, 1, new Date(2026, 2, 1, 0, 30))).toEqual(["2026-02-28", "2026-03-01"]);
  });

  it("returns an empty list for an empty range", () => {
    expect(getDateRange(0, 0, new Date(2026, 9, 22, 0, 30))).toEqual([]);
  });
});

describe("getSuggestionPoolIds", () => {
  const rows = (ids: string[]) =>
    ids.map((player_id, i) => ({ date: `2026-01-${String(i + 1).padStart(2, "0")}`, player_id }));

  it("offers the unused seeds while any are left", () => {
    expect(getSuggestionPoolIds(["s1", "s2", "s3"], rows(["s2"]))).toEqual({ ids: ["s1", "s3"], repeats: false });
  });

  it("offers earlier daily players, minus the cooldown days, once every seed is used", () => {
    // 25 days: the oldest 5 players are outside the 20-day cooldown; "x" is an admin-picked non-seed
    const history = ["x", "s1", "s2", "s3", "s4", ...Array.from({ length: 20 }, (_, i) => `r${i}`)];
    const seeds = ["s1", "s2", "s3", "s4", ...Array.from({ length: 20 }, (_, i) => `r${i}`)];
    const { ids, repeats } = getSuggestionPoolIds(seeds, rows(history), () => 0);
    expect(repeats).toBe(true);
    expect([...ids].sort()).toEqual(["s1", "s2", "s3", "s4", "x"]);
    expect(REPEAT_COOLDOWN_DAYS).toBe(20);
  });
});

describe("availableSuggestions", () => {
  it("drops pool players already assigned to a day", () => {
    const pool = [player("a"), player("b"), player("c")];
    const days = [day("2026-06-10", player("b")), day("2026-06-11", null, player("c"))];
    expect(availableSuggestions(pool, days).map((p) => p.id)).toEqual(["a", "c"]);
  });
});

describe("pickSuggestion", () => {
  it("picks a player not excluded", () => {
    const pool = [player("a"), player("b"), player("c")];
    expect(pickSuggestion(pool, new Set(["a", "b"]))?.id).toBe("c");
  });

  it("returns null when every player is excluded", () => {
    expect(pickSuggestion([player("a")], new Set(["a"]))).toBeNull();
  });
});
