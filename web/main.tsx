import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Bell,
  Box,
  Calendar,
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
import "./style.css";

const users = ["Jordan Lee", "Riley Chen"];
const shortcuts = [
  { label: "Monday brief", icon: Calendar },
  { label: "Pick a lot", icon: Box },
  { label: "Supplier calls", icon: Phone },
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
  const [question, setQuestion] = useState("Monday brief");
  const [draft, setDraft] = useState("");
  const [card, setCard] = useState<Card>();
  const [loading, setLoading] = useState(false);
  const [menu, setMenu] = useState(false),
    [people, setPeople] = useState(false);
  const [log, setLog] = useState(false);
  const reset = useRef<HTMLDialogElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const session = useRef(crypto.randomUUID());
  const seq = useRef(0);
  async function ask(input: Input, label: string, as = user) {
    const id = ++seq.current;
    setLoading(true);
    setMenu(false);
    setPeople(false);
    setQuestion(label);
    setCard(undefined);
    const isLog =
      "action" in input
        ? input.action.includes(":") || input.action === "log"
        : /^(?:\/sam )?(?:log|shift log|handoff|shift)$/i.test(input.text);
    setLog(isLog);
    scroller.current?.scrollTo({ top: 0 });
    try {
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
          body: "Check that the local server is running, then retry.",
          rows: [],
          buttons: [{ label: "Retry brief", value: "brief" }],
        });
    } finally {
      if (id === seq.current) setLoading(false);
    }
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
            className={log ? "" : "selected"}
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
            <button key={label} onClick={() => run(query ?? label)}>
              <Icon />
              {label}
            </button>
          ))}
        </nav>
        <div className="art">
          <img src="/warehouse.png" alt="" />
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
            Slack preview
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
          <div className="date">
            <span>Friday, December 11, 2026</span>
          </div>
          <div className="message">
            <Avatar user={user} />
            <div>
              <div className="sender">
                {user}
                <time>8:30 AM</time>
              </div>
              <div className="question">
                <b>/sam</b> {question}
              </div>
            </div>
          </div>
          <div className="message">
            <span className="avatar sam">
              <Package />
            </span>
            <div className="answer">
              <div className="sender">
                Sam<span className="app">APP</span>
                <time>8:30 AM</time>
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
