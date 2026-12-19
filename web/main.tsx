import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  Box,
  Calendar,
  ChartColumn,
  ChevronDown,
  CircleHelp,
  Database,
  Droplet,
  Droplets,
  Eye,
  FlaskConical,
  Hash,
  History,
  Info,
  Lock,
  Menu,
  Package,
  Phone,
  RotateCcw,
  SendHorizontal,
  X,
  Check,
} from "lucide-react";
import type { Card, Input } from "../src/sam.ts";
import type { Button } from "../src/shift.ts";
import type { Scenario, startExample } from "./offline.ts";
import "./style.css";

const offline = import.meta.env.MODE === "offline";
const samIcon = import.meta.env.VITE_SAM_ICON || "/parcel.svg";
const warehouseArt = import.meta.env.VITE_WAREHOUSE_ART || "/warehouse.png";
const users = ["Jordan Lee", "Riley Chen"];
const examples = [
  [
    "handoff",
    "Handoff drill",
    "Jordan has no ETA. As Riley, take over the overdue inspection, record Passed, then refresh Shift handoff.",
  ],
  [
    "normal",
    "Normal replies",
    "Cocoa Ridge has no ETA. Review the fastest backup.",
  ],
  [
    "silent",
    "Golden Oven silent",
    "Cocoa Ridge has no ETA. Golden Oven missed all 16 callbacks.",
  ],
  [
    "partial",
    "20 promised",
    "Cocoa Ridge promised 20 packs. None have arrived yet.",
  ],
  [
    "hold",
    "Lot on hold",
    "Jordan expects 50 packs. Riley flagged the gingerbread lot.",
  ],
] as const;
const shortcuts = [
  { label: "Monday brief", icon: Calendar },
  { label: "Shift handoff", icon: History },
  { label: "Shift dashboard", icon: ChartColumn },
  { label: "Pick a lot", icon: Box },
  { label: "Supplier calls", icon: Phone },
  { label: "Follow-up", icon: History },
  { label: "Humidity", icon: Droplet },
  { label: "Dispatch alerts", icon: Bell, query: "alerts" },
  { label: "What if…", icon: FlaskConical, query: "What if 20 packs arrive?" },
];
const prompts = [
  { label: "+20 packs", icon: Package },
  { label: "Who should I call?", icon: Phone },
  { label: "Which lot ships Monday?", icon: Box },
];
const icons = {
  call: Phone,
  lot: Box,
  humidity: Droplets,
  info: Info,
  log: History,
  plan: FlaskConical,
};
function Avatar({ user }: { user: string }) {
  return (
    <span className={"avatar " + (user === users[0] ? "" : "second")}>
      {user
        .split(" ")
        .map((n) => n[0])
        .join("")}
    </span>
  );
}
function Reply({
  card,
  onAction,
}: {
  card: Card;
  onAction: (b: Button) => void;
}) {
  const p = card.progress;
  const percent = p && p.orders ? Math.round((p.ready / p.orders) * 100) : 0;
  function button(b: Button) {
    return (
      <button className="action" key={b.value} onClick={() => onAction(b)}>
        {b.label}
      </button>
    );
  }
  return (
    <article>
      <h2>{card.title}</h2>
      {p && (
        <div className="progress">
          <div>
            <span>
              {p.ready} of {p.orders} orders ready
            </span>
            <strong>{p.blocked} blocked</strong>
          </div>
          <div className="track">
            <div style={{ width: percent + "%" }}>
              {percent >= 12 && percent + "%"}
            </div>
          </div>
        </div>
      )}
      {card.body && <p>{card.body}</p>}
      {card.rows.map((row, i) => {
        const Icon = icons[row.icon];
        return (
          <div className="row" key={i}>
            <Icon className={row.icon} aria-hidden />
            <div>
              <strong>{row.title}</strong>
              <div className="detail">{row.detail}</div>
            </div>
            {row.button && button(row.button)}
          </div>
        );
      })}
      {card.buttons && (
        <div className="actions">{card.buttons.map(button)}</div>
      )}
      {card.footer && (
        <footer>
          <Database />
          {card.footer}
        </footer>
      )}
    </article>
  );
}
function App() {
  const [user, setUser] = useState(users[0]);
  const myRole = useRef(users[0]);
  const [question, setQuestion] = useState("Monday brief");
  const [draft, setDraft] = useState("");
  const [card, setCard] = useState<Card & { previewAt?: number }>();
  const when = new Date(card?.previewAt ?? "2026-12-11T13:30:00Z");
  const time = when.toLocaleTimeString("en-US", {
    timeZone: "America/New_York",
    hour: "numeric",
    minute: "2-digit",
  });
  const date = when.toLocaleDateString("en-US", {
    timeZone: "America/New_York",
    dateStyle: "full",
  });
  const [loading, setLoading] = useState(false);
  const [menu, setMenu] = useState(false),
    [people, setPeople] = useState(false);
  const log = card?.title === "Shift log";
  const dashboard = card?.title === "Monday · Ready from usable stock";
  const reset = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const session = useRef(crypto.randomUUID());
  const [example, setExample] = useState<Scenario | null>(null);
  const trial = useRef<Promise<
    Awaited<ReturnType<typeof startExample>>
  > | null>(null);
  const seq = useRef(0);
  async function ask(input: Input, label: string, as = user) {
    const id = ++seq.current;
    setLoading(true);
    setMenu(false);
    setPeople(false);
    setQuestion(label);
    setCard(undefined);
    scroller.current?.scrollTo({ top: 0 });
    try {
      if (trial.current) {
        const shift = await trial.current;
        const reply = await shift.run(as, input);
        if (id === seq.current) setCard(reply);
        return;
      }
      if (offline) {
        const { answer } = await import("./offline.ts");
        const reply = await answer(session.current, as, input);
        if (id === seq.current) setCard(reply);
        return;
      }
      const res = await fetch("/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session: session.current, user: as, input }),
      });
      if (!res.ok) throw Error();
      const reply: Card = await res.json();
      if (id === seq.current) setCard(reply);
    } catch {
      if (id === seq.current)
        setCard({
          title: "Preview unavailable",
          body: offline
            ? "Reload to start a new replay."
            : "Check that the local server is running, then retry.",
          rows: [],
          buttons: [{ label: "Retry brief", value: "brief" }],
        });
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }
  function tryExample(key: Scenario | null) {
    if (!trial.current) myRole.current = user;
    const role = key === "handoff" ? users[1] : myRole.current;
    setUser(role);
    trial.current = key
      ? import("./offline.ts").then((m) => m.startExample(key))
      : null;
    setExample(key);
    setDraft("");
    const label =
      key === "handoff"
        ? "Shift handoff"
        : key === "hold"
          ? "Shift dashboard"
          : key
            ? "Follow-up"
            : "Monday brief";
    void ask({ text: label }, label, role);
  }
  function run(text: string) {
    const q = text.trim().replace(/^\/sam\b\s*/i, "") || "Monday brief";
    void ask({ text: q }, q);
  }
  useEffect(() => {
    run("Monday brief");
  }, []);
  useEffect(() => {
    function close(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setMenu(false);
        setPeople(false);
      }
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, []);
  return (
    <div className="shell">
      {menu && (
        <button
          className="scrim"
          aria-label="Close navigation"
          onClick={() => setMenu(false)}
        />
      )}
      <aside className={menu ? "open" : ""}>
        <div className="brand">
          <span>
            <Box />
          </span>
          CrunchCo
          <button
            className="mobile"
            aria-label="Close menu"
            onClick={() => setMenu(false)}
          >
            <X />
          </button>
        </div>
        <nav>
          <h3>Workspace</h3>
          <button
            className={log || dashboard ? "" : "selected"}
            onClick={() => run("Monday brief")}
          >
            <Hash />
            warehouse-ops
          </button>
          <button
            className={log ? "selected" : ""}
            onClick={() => run("Shift log")}
          >
            <History />
            Shift log
          </button>
          <h3>Ask Sam</h3>
          {shortcuts.map(({ icon: Icon, label, query }) => (
            <button
              key={label}
              className={
                dashboard && label === "Shift dashboard" ? "selected" : ""
              }
              onClick={() => run(query ?? label)}
            >
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <div className="art">
          <img src={warehouseArt} alt="" />
        </div>
        <div className="profile">
          {people && (
            <div className="switcher">
              <small>Preview as</small>
              {users.map((name) => (
                <button
                  key={name}
                  onClick={() => {
                    setUser(name);
                    setDraft("");
                    void ask({ text: "log" }, "Shift log", name);
                  }}
                >
                  <Avatar user={name} />
                  {name}
                  {user === name && <Check />}
                </button>
              ))}
            </div>
          )}
          <button
            className="person"
            aria-expanded={people}
            onClick={() => setPeople(!people)}
          >
            <Avatar user={user} />
            {user}
            <ChevronDown />
          </button>
        </div>
      </aside>
      <main onClick={() => setPeople(false)}>
        <header>
          <button
            className="mobile"
            aria-label="Open navigation"
            onClick={() => setMenu(true)}
          >
            <Menu />
          </button>
          <h1>
            <Hash />
            warehouse-ops
          </h1>
          <span className="preview">
            <Eye />
            {example ? "Simulation" : offline ? "SCO replay" : "Slack preview"}
          </span>
          <button
            aria-label="Command help"
            title="Command help"
            onClick={() => run("help")}
          >
            <CircleHelp />
          </button>
          <button
            aria-label="Reset preview"
            title="Reset preview"
            onClick={() => reset.current?.showModal()}
          >
            <RotateCcw />
          </button>
        </header>
        <div className="feed" ref={scroller}>
          <section className="examples" aria-label="Simulated scenarios">
            <div className="example-options">
              <span>
                <FlaskConical /> Simulate
              </span>
              {examples.map(([key, label]) => (
                <button
                  key={key}
                  aria-pressed={example === key}
                  onClick={() => tryExample(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            {example && (
              <div className="example-note">
                <span>
                  Starting conditions ·{" "}
                  {examples.find(([key]) => key === example)?.[2]}
                </span>
                <button onClick={() => tryExample(null)}>
                  Back to my shift
                </button>
              </div>
            )}
          </section>
          <div className="date">
            <span>{date}</span>
          </div>
          <div className="message">
            <Avatar user={user} />
            <div>
              <div className="sender">
                {user}
                <time>{time}</time>
              </div>
              <div className="question">
                <b>/sam</b> {question}
              </div>
            </div>
          </div>
          <div className="message">
            <img className="avatar sam" src={samIcon} alt="" />
            <div className="answer">
              <div className="sender">
                Sam<span className="app">APP</span>
                <time>{time}</time>
                <small>
                  <Lock />
                  Only visible to you
                </small>
              </div>
              <div aria-live="polite" aria-busy={loading}>
                {loading && <p>Checking the shift…</p>}
                {card && (
                  <Reply
                    card={card}
                    onAction={(b) => ask({ action: b.value }, b.label)}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="composer">
          <div className="prompts">
            {prompts.map(({ label, icon: Icon }) => (
              <button key={label} onClick={() => run(label)}>
                <Icon />
                {label}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              run(draft);
              setDraft("");
            }}
          >
            <label htmlFor="command">/sam</label>
            <input
              id="command"
              placeholder="Ask about warehouse operations"
              autoComplete="off"
              maxLength={250}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <button type="submit" aria-label="Send command">
              <SendHorizontal />
            </button>
          </form>
        </div>
      </main>
      <dialog ref={reset}>
        <h2>Reset this preview?</h2>
        <p>
          Start a fresh shift for both demo users. The Slack workspace and SCO
          stay unchanged.
        </p>
        <div className="actions">
          <button className="action" onClick={() => reset.current?.close()}>
            Cancel
          </button>
          <button
            className="action"
            onClick={() => {
              reset.current?.close();
              session.current = crypto.randomUUID();
              trial.current = null;
              setExample(null);
              setUser(users[0]);
              setDraft("");
              void ask({ text: "brief" }, "Monday brief", users[0]);
            }}
          >
            Start fresh
          </button>
        </div>
      </dialog>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
