"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { playRoulette } from "./roulette";
import Link from "next/link";
import {
  DEFAULT_MEMBERS,
  OUTCOMES,
  SLOTS,
  shuffleSlots,
  applyOutcome,
  POINT_QIRSH,
  isGameState,
  pickOutcome,
  removePoint,
  rotationFor,
  type GameState,
} from "@/lib/game";
import { monthEnd, timeRemaining } from "@/lib/month-end";

type IconName =
  | "wheel"
  | "users"
  | "clock"
  | "coin"
  | "arrow"
  | "close";
function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  const paths: Record<IconName, React.ReactNode> = {
    wheel: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="2" />
        <path d="M12 3v7m0 4v7M3 12h7m4 0h7M5.6 5.6l5 5m2.8 2.8 5 5m0-12.8-5 5m-2.8 2.8-5 5" />
      </>
    ),
    users: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-2a6 6 0 0 1 12 0v2m2-15a3 3 0 0 1 0 6m2 3a5 5 0 0 1 2 4v2" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    coin: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M15 8h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9m3-10v2m0 8v2" />
      </>
    ),
    arrow: <path d="M19 12H5m6-6-6 6 6 6" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}
const num = (n: number) => new Intl.NumberFormat("ar-JO").format(n);
const money = (points: number) => ((points * POINT_QIRSH) / 100).toFixed(2);
const date = (at: string) =>
  new Intl.DateTimeFormat("ar-JO", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Amman",
  }).format(new Date(at));
const INITIAL: GameState = { members: DEFAULT_MEMBERS, history: [], draws: [] };

function MonthCountdown() {
  const [clock, setClock] = useState<{
    deadline: number;
    label: string;
    now: number;
  } | null>(null);
  useEffect(() => {
    const target = monthEnd(new Date());
    const tick = () => setClock({ ...target, now: Date.now() });
    const first = setTimeout(tick, 0);
    const interval = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, []);
  const remaining = clock ? timeRemaining(clock.deadline, clock.now) : null;
  return (
    <section
      className="month-countdown"
      aria-label="العد التنازلي للمّة نهاية الشهر"
    >
      <div className="countdown-copy">
        <span className="countdown-icon">
          <Icon name="clock" size={25} />
        </span>
        <div>
          <h2>
            {remaining?.finished
              ? "حان موعد اللمّة الحلوة!"
              : "ناطرين لمّة آخر الشهر"}
          </h2>
          <p>
            {clock
              ? `نهاية ${clock.label} · بتوقيت عمّان`
              : "نهاية الشهر · بتوقيت عمّان"}
          </p>
        </div>
      </div>
      <div
        className="countdown-units"
        role="timer"
        aria-label="الوقت المتبقي حتى نهاية الشهر"
      >
        {(
          [
            ["days", "يوم"],
            ["hours", "ساعة"],
            ["minutes", "دقيقة"],
            ["seconds", "ثانية"],
          ] as const
        ).map(([key, label]) => (
          <div className="countdown-unit" key={key}>
            <strong>
              {remaining ? num(remaining[key]).padStart(2, "٠") : "—"}
            </strong>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function Page() {
  const [game, setGame] = useState<GameState>(INITIAL);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<
    "loading" | "saved" | "saving" | "error" | "offline"
  >("loading");
  const [spinning, setSpinning] = useState(false);
  const [slots, setSlots] = useState(SLOTS);
  const audio = useRef<AudioContext | null>(null);
  const [rotation, setRotation] = useState(0);
  const [duration, setDuration] = useState(4600);
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<"play" | "history">("play");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [celebrating, setCelebrating] = useState(false);
  const celebrationTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [retry, setRetry] = useState(0);
  const editDialog = useRef<HTMLDialogElement>(null);
  const resetDialog = useRef<HTMLDialogElement>(null);
  const spinTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const spinLock = useRef(false);
  const lastSaved = useRef("");
  const currentSnapshot = useRef("");
  const queue = useRef(Promise.resolve());
  useEffect(() => {
    currentSnapshot.current = JSON.stringify(game);
  }, [game]);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/state", { cache: "no-store" });
      if (!response.ok) throw new Error("load");
      const data = await response.json();
      const state = { ...data, draws: data.draws ?? [] };
      if (!isGameState(state)) throw new Error("invalid state");
      lastSaved.current = JSON.stringify(state);
      setGame(state);
      const layout = shuffleSlots();
      setSlots(layout);
      const index = layout.findIndex((outcome) => outcome.id === state.draws[0]?.outcome);
      setDuration(0);
      setRotation(rotationFor(Math.max(index, 0), 0) % 360);
      setReady(true);
      setStatus("saved");
    } catch {
      setStatus("offline");
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      clearTimeout(timer);
      void audio.current?.close();
      audio.current = null;
      if (spinTimer.current) clearTimeout(spinTimer.current);
      if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    };
  }, [load]);

  useEffect(() => {
    if (!ready) return;
    const snapshot = JSON.stringify(game);
    if (snapshot === lastSaved.current) return;
    const timer = setTimeout(() => {
      setStatus("saving");
      queue.current = queue.current.then(async () => {
        // Superseded snapshots can be skipped; requests always run in order.
        if (snapshot !== currentSnapshot.current) return;
        // A request can have committed even if its response is lost. Until it
        // succeeds, an undo back to the previous state must still be saved.
        lastSaved.current = "";
        try {
          const response = await fetch("/api/state", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: snapshot,
          });
          if (!response.ok) throw new Error("save");
          lastSaved.current = snapshot;
          if (snapshot === currentSnapshot.current) setStatus("saved");
        } catch {
          setStatus("error");
        }
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [game, ready, retry]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (
        ready &&
        (currentSnapshot.current !== lastSaved.current || spinLock.current)
      )
        event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [ready]);

  function spin() {
    if (!ready || !selectedPlayer || spinLock.current) return;
    spinLock.current = true;
    const player = selectedPlayer;
    const index = pickOutcome();
    const outcome = slots[index];
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 120
      : 4600;
    if (celebrationTimer.current) clearTimeout(celebrationTimer.current);
    setCelebrating(false);
    try {
      audio.current ??= new AudioContext();
      playRoulette(audio.current, ms);
    } catch {
      // Audio may be unavailable in embedded browsers.
    }
    setDuration(ms);
    setSpinning(true);
    setRotation((previous) => rotationFor(index, previous));
    setNotice("");
    spinTimer.current = setTimeout(() => {
      const draw = {
        id: `${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(2)).join("-")}`,
        at: new Date().toISOString(),
      };
      setGame((previous) => applyOutcome(previous, player.id, outcome, draw));
      setSpinning(false);
      spinLock.current = false;
      if (outcome.id === "minus-one" || outcome.id === "forgiven") {
        setCelebrating(true);
        celebrationTimer.current = setTimeout(() => setCelebrating(false), 3000);
      }
    }, ms);
  }

  function saveNames(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setGame((previous) => ({
      ...previous,
      members: previous.members.map((m) => ({
        ...m,
        name: String(form.get(`name-${m.id}`)).trim(),
      })),
    }));
    editDialog.current?.close();
    setNotice("تم تحديث أسماء اللاعبين");
  }

  const total = game.members.reduce((sum, m) => sum + m.points, 0);
  const ranked = [...game.members].sort(
    (a, b) => b.points - a.points || a.id - b.id,
  );
  const selectedPlayer = game.members.find((member) => member.id === selectedId);
  const lastDraw = game.draws[0];
  const winner = OUTCOMES.find((outcome) => outcome.id === lastDraw?.outcome);
  const playerName = (id: number) => game.members.find((member) => member.id === id)?.name;
  const changeLabel = (delta: number) =>
    delta === 0 ? "الرصيد كما هو" : delta < 0 ? "انخصمت نقطة" :
      delta === 1 ? "انضافت نقطة" : delta === 2 ? "انضافت نقطتين" : `انضافت ${delta} نقاط`;
  const statusText = {
    loading: "جارٍ تحميل الجلسة",
    saved: "كل التغييرات محفوظة",
    saving: "جارٍ حفظ التغييرات",
    error: "تعذّر الحفظ، أعد المحاولة",
    offline: "تعذّر تحميل الجلسة",
  }[status];

  return (
    <div className="sweet-app">
      <aside className="sidebar">
        <Link className="brand" href="/" aria-label="عجلة النقاط، الرئيسية">
          <span className="brand-mark">
            <Icon name="wheel" size={29} />
          </span>
          <span>
            عجلة النقاط
          </span>
        </Link>
        <div className="nav-label">مساحة الفريق</div>
        <nav aria-label="القائمة الرئيسية">
          <button
            className={tab === "play" ? "nav-item active" : "nav-item"}
            onClick={() => setTab("play")}
          >
            <Icon name="wheel" /> ساحة اللعب
          </button>
          <button
            className={tab === "history" ? "nav-item active" : "nav-item"}
            onClick={() => setTab("history")}
          >
            <Icon name="clock" /> سجل اللفّات{" "}
            <span>{num(game.draws.length)}</span>
          </button>
          <button
            className="nav-item"
            disabled={!ready || spinning}
            onClick={() => editDialog.current?.showModal()}
          >
            <Icon name="users" /> إدارة اللاعبين
          </button>
        </nav>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            مساحة الفريق <span>/</span>{" "}
            <b>{tab === "play" ? "ساحة اللعب" : "سجل اللفّات"}</b>
          </div>
          <div className={`save-status ${status}`} role="status">
            <span />
            {statusText}
            {(status === "offline" || status === "error") && (
              <button
                onClick={() =>
                  status === "offline" ? void load() : setRetry((v) => v + 1)
                }
              >
                إعادة المحاولة
              </button>
            )}
          </div>
        </header>
        <section className="intro">
          <div>
            <h1>{tab === "play" ? "عجلة النقاط" : "سجل اللفّات"}</h1>
            {tab === "play" && <p>اختار اللاعب، وبعدين لفّ العجلة لتحديث نقاطه.</p>}
          </div>
          <span className="session-tag">
            <Icon name="users" size={17} /> {num(game.members.length)} لاعبين ·
            لمّة واحدة
          </span>
        </section>

        <MonthCountdown />

        {tab === "play" ? (
          <>
            <section className="stats" aria-label="ملخص النقاط">
              <article>
                <span className="stat-icon green">
                  <Icon name="coin" />
                </span>
                <div>
                  <p>قيمة النقطة ثابتة</p>
                  <strong>
                    {num(5)} <small>قروش</small>
                  </strong>
                </div>
                <span className="stat-foot">بكل مرة، لكل لاعب</span>
              </article>
              <article>
                <span className="stat-icon caramel">
                  <Icon name="users" />
                </span>
                <div>
                  <p>مجموع نقاط الفريق</p>
                  <strong>
                    {num(total)} <small>نقطة</small>
                  </strong>
                </div>
                <span className="stat-foot">كل نقطة بتفرق</span>
              </article>
              <article>
                <span className="stat-icon rose">
                  <Icon name="coin" />
                </span>
                <div>
                  <p>إجمالي قيمة النقاط</p>
                  <strong dir="rtl">
                    <bdi>{money(total)}</bdi> <small>دينار أردني</small>
                  </strong>
                </div>
                <span className="stat-foot">٢٠ نقطة = ١ دينار</span>
              </article>
            </section>

            <div className="play-grid">
              <section className="panel players-panel">
                <div className="panel-heading">
                  <div>
                    <h2>
                      نقاط اللاعبين{" "}
                      <span className="count-badge">
                        {num(game.members.length)}
                      </span>
                    </h2>
                  </div>
                  <button
                    className="text-button"
                    disabled={!ready || spinning}
                    onClick={() => editDialog.current?.showModal()}
                  >
                    تعديل الأسماء
                  </button>
                </div>
                <div className="players-table-head">
                  <span>اللاعب</span>
                  <span>النقاط / القيمة</span>
                  <span>الإجراءات</span>
                </div>
                <div className="player-list">
                  {ranked.map((member, index) => (
                    <article className="player-row" key={member.id}>
                      <span className={`avatar avatar-${member.id}`}>
                        {member.name.slice(0, 1)}
                        <small>{num(index + 1)}</small>
                      </span>
                      <div className="player-name">
                        <h3>{member.name}</h3>
                        <span>
                          {member.points > 0 &&
                          member.points === ranked[0].points
                            ? "أعلى النقاط"
                            : "من أهل اللمّة"}
                        </span>
                      </div>
                      <div className="player-score">
                        <strong>
                          {num(member.points)} <small>نقطة</small>
                        </strong>
                        <span>
                          <bdi>{money(member.points)}</bdi> د.أ
                        </span>
                      </div>
                      <div className="player-actions">
                        <button
                          className="select-player"
                          aria-label={`اختار ${member.name}`}
                          aria-pressed={selectedId === member.id}
                          disabled={!ready || spinning}
                          onClick={() => setSelectedId(member.id)}
                        >
                          {selectedId === member.id ? "مختار" : "اختار"}
                        </button>
                        <button
                          type="button"
                          className="subtract-point"
                          aria-label={`خصم نقطة من ${member.name}`}
                          disabled={!ready || spinning || member.points === 0}
                          onClick={() => {
                            if (spinLock.current) return;
                            setGame((previous) => removePoint(previous, member.id));
                          }}
                        >
                          <bdi>−1</bdi>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              </section>

              <section className="panel wheel-panel" id="wheel">
                <div className="panel-heading">
                  <h2>لفّ العجلة</h2>
                </div>
                <div className={`wheel-stage ${spinning ? "is-spinning" : ""}`}>
                  <div className="ball-track" aria-hidden="true" style={{ animationDuration: `${duration}ms` }}><span /></div>
                  <div
                    className="wheel-disc"
                    style={{
                      transform: `rotate(${rotation}deg)`,
                      transitionDuration: `${duration}ms`,
                    }}
                  >
                    <svg
                      viewBox="0 0 440 440"
                      role="img"
                      aria-label={`عجلة النقاط: ${OUTCOMES.map(o => o.label).join("، ")}`}
                    >
                      <circle cx="220" cy="220" r="216" fill="#e7d6b8" />
                      <circle cx="220" cy="220" r="207" fill="#553b30" />
                      {slots.map((outcome, i) => {
                        const slice = 360 / slots.length;
                        const angle = i * slice;
                        const end = angle + slice;
                        const point = (a: number, r: number) => [
                          220 + r * Math.sin((a * Math.PI) / 180),
                          220 - r * Math.cos((a * Math.PI) / 180),
                        ];
                        const a = point(angle, 199),
                          b = point(end, 199),
                          label = point(angle + slice / 2, 121);
                        return (
                          <g key={i}>
                            <path
                              d={`M220 220 L${a[0]} ${a[1]} A199 199 0 0 1 ${b[0]} ${b[1]} Z`}
                              fill={outcome.id === "forgiven" ? "#11654d" : i % 2 ? "#a42c39" : "#21232b"}
                              stroke="#dab477"
                              strokeWidth="1"
                            />
                            <text
                              x={label[0]}
                              y={label[1]}
                              transform={`rotate(${angle + slice / 2 - 90}, ${label[0]}, ${label[1]})`}
                              fill="#fff6df"
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fontSize={outcome.id === "retry" ? 15 : 24}
                              direction={outcome.delta === 0 ? "rtl" : "ltr"}
                              fontWeight="600"
                            >
                              {outcome.id === "retry" ? "عيد اللفّة" : outcome.label}
                            </text>
                            <circle
                              cx={point(angle + slice / 2, 212)[0]}
                              cy={point(angle + slice / 2, 212)[1]}
                              r="2.7"
                              fill="#9d7852"
                            />
                          </g>
                        );
                      })}
                      <circle cx="220" cy="220" r="172" fill="none" stroke="#e5bd7b" strokeWidth="3" />
                      <circle cx="220" cy="220" r="64" fill="#38251e" stroke="#e5bd7b" strokeWidth="5" />
                    </svg>
                  </div>
                  <div className="wheel-hub">
                    <Icon name="wheel" size={30} />
                  </div>
                  <span className="wheel-spark spark-one">✧</span>
                  <span className="wheel-spark spark-two">✳</span>
                </div>
                <button
                  className="spin-button"
                  onClick={spin}
                  disabled={!ready || spinning || !selectedPlayer}
                >
                  <Icon name="wheel" />
                  {spinning ? "العجلة عم تدور…" : "لفّ العجلة"}
                  <Icon name="arrow" size={19} />
                </button>
                <p className="wheel-caption">
                  {selectedPlayer ? <>اللاعب المختار <bdi>{selectedPlayer.name}</bdi></> : "اختار لاعب لتلفّ العجلة."}
                </p>
                <div
                  className={`draw-result ${winner && !spinning ? "has-result" : ""}`}
                  aria-live="polite"
                >
                  {winner && !spinning ? (
                    <div>
                      <small><bdi>{playerName(lastDraw.memberId)}</bdi> · {changeLabel(lastDraw.delta)}</small>
                      <strong><bdi>{winner.label}</bdi></strong>
                    </div>
                  ) : (
                    <div><strong>{spinning ? "ثواني وبنعرف النتيجة" : "النتيجة رح تظهر هون"}</strong></div>
                  )}
                </div>
              </section>
            </div>
          </>
        ) : (
          <section className="panel history-panel" aria-label="سجل اللفّات">
            {game.draws.length === 0 ? (
              <div className="empty-state">
                <h3>لسّه ما في لفّات</h3>
                <button className="primary-button" onClick={() => setTab("play")}>ارجع لساحة اللعب</button>
              </div>
            ) : (
              <div className="draw-history">
                {game.draws.map((draw) => (
                  <article key={draw.id}>
                    <div>
                      <small><bdi>{playerName(draw.memberId)}</bdi> · {changeLabel(draw.delta)}</small>
                      <h3><bdi>{OUTCOMES.find((outcome) => outcome.id === draw.outcome)?.label}</bdi></h3>
                      <time dateTime={draw.at}>{date(draw.at)}</time>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        <div className="notice" role="status" aria-live="polite">
          {notice}
        </div>
        <footer className="page-footer">
          <div>
            <button
              disabled={!ready || spinning}
              onClick={() => resetDialog.current?.showModal()}
            >
              بدء جلسة جديدة
            </button>
          </div>
        </footer>
      </main>

      {celebrating && (
        <div className="wheel-celebration" aria-hidden="true">
          <span className="firework firework-left">🎆</span>
          <span className="firework firework-right">🎇</span>
          {Array.from({ length: 18 }, (_, i) => (
            <span
              className="falling-flower"
              key={i}
              style={{ left: `${(i * 37) % 97}%`, animationDelay: `${(i % 6) * 0.1}s` }}
            >
              {["🌹", "🌸", "🎉"][i % 3]}
            </span>
          ))}
        </div>
      )}

      <dialog ref={editDialog} className="sweet-dialog">
        <form onSubmit={saveNames}>
          <div className="dialog-heading">
            <h2>أهل اللمّة</h2>
            <button
              type="button"
              className="icon-button"
              onClick={() => editDialog.current?.close()}
              aria-label="إغلاق"
            >
              <Icon name="close" />
            </button>
          </div>
          <p>عدّلوا الأسماء، وخَلّوا لكل لاعب مكانه.</p>
          <div className="name-fields">
            {game.members.map((member) => (
              <label key={`${member.id}-${member.name}`}>
                اللاعب {num(member.id)}
                <input
                  name={`name-${member.id}`}
                  defaultValue={member.name}
                  maxLength={20}
                  required
                  pattern=".*\S.*"
                  autoComplete="off"
                />
              </label>
            ))}
          </div>
          <button type="submit" className="primary-button">
            حفظ الأسماء
          </button>
        </form>
      </dialog>
      <dialog ref={resetDialog} className="sweet-dialog">
        <div className="dialog-heading">
          <h2>نبدأ لمّة جديدة؟</h2>
          <button
            className="icon-button"
            onClick={() => resetDialog.current?.close()}
            aria-label="إغلاق"
          >
            <Icon name="close" />
          </button>
        </div>
        <p>
          رح تتصفّر نقاط جميع اللاعبين وينحذف سجل اختيارات العجلة. أسماء اللاعبين
          بتظل محفوظة. هالخطوة ما إلها تراجع.
        </p>
        <div className="dialog-actions">
          <button
            className="danger-button"
            onClick={() => {
              if (spinLock.current) return;
              setGame((previous) => ({
                members: previous.members.map((m) => ({ ...m, points: 0 })),
                history: [],
                draws: [],
              }));
              setSelectedId(null);
              setCelebrating(false);
              setRotation(rotationFor(0, 0) % 360);
              resetDialog.current?.close();
              setNotice("بدأت جلسة جديدة.");
            }}
          >
            نعم، ابدأ جلسة جديدة
          </button>
          <button
            className="secondary-button"
            onClick={() => resetDialog.current?.close()}
          >
            نكمّل جلستنا
          </button>
        </div>
      </dialog>
    </div>
  );
}
