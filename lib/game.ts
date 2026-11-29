export const POINT_QIRSH = 5;
export const MAX_POINTS = 100000;
export type Member = { id: number; name: string; points: number };
export type Entry = { memberId: number; tier: "silver" | "bronze" | "gold" };
export type Draw = { id: string; memberId: number; outcome: Outcome["id"]; delta: number; at: string };
export type GameState = { members: Member[]; history: Entry[]; draws: Draw[] };
export function removePoint(state: GameState, memberId: number): GameState {
  if (!state.members.some((m) => m.id === memberId && m.points > 0))
    return state;
  let index = state.history.length - 1;
  while (index >= 0 && state.history[index].memberId !== memberId) index--;
  if (index < 0) return state;
  return {
    ...state,
    members: state.members.map((m) =>
      m.id === memberId ? { ...m, points: m.points - 1 } : m,
    ),
    history: state.history.filter((_, i) => i !== index),
  };
}
export const DEFAULT_MEMBERS: Member[] = [
  "نائل",
  "Borini",
  "نايف",
  "خلايلة",
  "زياد",
  "مجدي",
].map((name, i) => ({ id: i + 1, name, points: 0 }));
export const OUTCOMES = [
  { id: "plus-one", label: "+1", delta: 1, color: "#355749", text: "#fff4df", weight: 40, boriniWeight: 8 },
  { id: "minus-one", label: "−1", delta: -1, color: "#963f51", text: "#fff4df", weight: 5, boriniWeight: 37.5 },
  { id: "forgiven", label: "مسامح", delta: 0, color: "#eadcc5", text: "#574238", weight: 5, boriniWeight: 37.5 },
  { id: "plus-two", label: "+2", delta: 2, color: "#316867", text: "#fff4df", weight: 30, boriniWeight: 8 },
  { id: "retry", label: "حاول مرة أخرى", delta: 0, color: "#efce92", text: "#574238", weight: 20, boriniWeight: 9 },
] as const;

type Outcome = (typeof OUTCOMES)[number];

export function isGameState(value: unknown): value is GameState {
  if (!value || typeof value !== "object") return false;
  const s = value as GameState;
  if (
    !Array.isArray(s.members) ||
    s.members.length !== 6 ||
    !Array.isArray(s.history) ||
    s.history.length >= 600000
  )
    return false;
  const seen = new Set<number>();
  for (const m of s.members) {
    if (
      !m ||
      !Number.isInteger(m.id) ||
      m.id < 1 ||
      m.id > 6 ||
      seen.has(m.id) ||
      typeof m.name !== "string" ||
      !m.name.trim() ||
      m.name.length > 20 ||
      !Number.isInteger(m.points) ||
      m.points < 0 ||
      m.points > MAX_POINTS
    )
      return false;
    seen.add(m.id);
  }
  const counts = new Map<number, number>();
  for (const h of s.history) {
    if (
      !h ||
      !seen.has(h.memberId) ||
      !["silver", "bronze", "gold"].includes(h.tier)
    )
      return false;
    counts.set(h.memberId, (counts.get(h.memberId) || 0) + 1);
  }
  if (s.members.some((m) => (counts.get(m.id) || 0) !== m.points)) return false;
  return (
    Array.isArray(s.draws) &&
    s.draws.length <= 100 &&
    s.draws.every(
      (d) =>
        d &&
        typeof d.id === "string" &&
        d.id.length <= 64 &&
        seen.has(d.memberId) &&
        OUTCOMES.some(({ id, delta }) =>
          id === d.outcome && (d.delta === delta || d.delta === 0 ||
            (delta === 2 && d.delta === 1)),
        ) &&
        typeof d.at === "string" &&
        Number.isFinite(Date.parse(d.at)),
    )
  );
}

export function pickOutcome(name: string, roll = Math.random() * 100): number {
  const key = name.trim().toLowerCase() === "borini" ? "boriniWeight" : "weight";
  let threshold = 0;
  return OUTCOMES.findIndex((outcome) => {
    threshold += outcome[key];
    return roll < threshold;
  });
}

export function applyOutcome(
  state: GameState,
  memberId: number,
  outcome: Outcome,
  draw: Pick<Draw, "id" | "at">,
): GameState {
  const member = state.members.find((m) => m.id === memberId);
  if (!member) return state;

  let next = state;
  let delta = 0;
  if (outcome.delta === -1) {
    next = removePoint(state, memberId);
    if (next !== state) delta = -1;
  } else if (outcome.delta > 0) {
    delta = Math.min(outcome.delta, MAX_POINTS - member.points, 599999 - state.history.length);
    if (delta > 0) {
      next = {
        ...state,
        members: state.members.map((m) =>
          m.id === memberId ? { ...m, points: m.points + delta } : m,
        ),
        history: [
          ...state.history,
          ...Array.from({ length: delta }, (): Entry => ({ memberId, tier: "silver" })),
        ],
      };
    }
  }

  return {
    ...next,
    draws: [{ ...draw, memberId, outcome: outcome.id, delta }, ...state.draws].slice(0, 100),
  };
}

export function rotationFor(index: number, current: number): number {
  const slice = 360 / OUTCOMES.length;
  const target = (360 - (index + 0.5) * slice) % 360;
  return current + 360 * 6 + ((target - (current % 360) + 360) % 360);
}
