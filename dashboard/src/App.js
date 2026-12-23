import { useEffect, useState } from "react";
import "./App.css";

const BACKEND_URL =
  process.env.REACT_APP_BACKEND_URL || "https://secure-voting-system-ybp8.onrender.com";
const STORAGE_KEY = "voting-session";
const POLL_INTERVAL_MS = 1000;

const loadStored = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
};

const api = async (path, { method = "GET", body, headers = {} } = {}) => {
  const res = await fetch(`${BACKEND_URL}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json", ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
};

// Quote every cell; prefix formula characters so spreadsheet apps don't execute option text
export const csvCell = (value) => {
  let text = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};

const downloadResultsCsv = (sessionKey, polls) => {
  const rows = [["Poll", "Question", "Status", "Option", "Votes", "Voters"]];
  polls.forEach((poll, i) => {
    poll.options.forEach((opt) => {
      rows.push([i + 1, poll.question, poll.status, opt, poll.votes?.[opt] || 0, poll.voterCount]);
    });
  });
  const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `voting-results-${sessionKey}-${new Date().toISOString().slice(0, 10)}.csv`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

/* ========= Tiny SVG icons (inline, no deps) ========= */
const IconCheck = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
    <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);
const IconLock = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
    <rect x="2" y="6" width="10" height="7" rx="2" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M4 6V4a3 3 0 016 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);
const IconUsers = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
    <circle cx="5" cy="4" r="2" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M1 12c0-2.2 1.8-4 4-4s4 1.8 4 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
    <circle cx="10.5" cy="4" r="1.5" stroke="currentColor" strokeWidth="1.5"/>
    <path d="M13 12c0-1.7-1.1-3.1-2.5-3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"/>
  </svg>
);
const IconVote = () => (
  <svg width="32" height="32" viewBox="0 0 32 32" fill="none">
    <rect x="6" y="4" width="20" height="24" rx="3" stroke="#6366f1" strokeWidth="2"/>
    <path d="M11 16l3 3 7-7" stroke="#6366f1" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
    <path d="M11 10h10M11 22h6" stroke="#6366f1" strokeWidth="1.5" strokeLinecap="round" opacity=".35"/>
  </svg>
);
const IconPlus = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
    <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
  </svg>
);
const IconTrash = () => (
  <svg width="13" height="13" viewBox="0 0 13 13" fill="none">
    <path d="M2 3.5h9M5 3.5V2.5a.5.5 0 01.5-.5h2a.5.5 0 01.5.5v1M5.5 6v3.5M7.5 6v3.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
    <path d="M3 3.5l.7 7a.5.5 0 00.5.5h4.6a.5.5 0 00.5-.5l.7-7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/>
  </svg>
);

/* ========= Layout wrapper ========= */
const Page = ({ badge, notice, children }) => (
  <div className="page">
    <header className="topbar">
      <span className="topbar-logo">Anonymous Voting</span>
      <span className="topbar-spacer" />
      {badge && <span className="topbar-badge">{badge}</span>}
    </header>
    {notice && (
      <div className={`notice notice-${notice.type}`} role="status">
        {notice.text}
      </div>
    )}
    <main className="main">{children}</main>
  </div>
);

/* ========= App ========= */
const App = () => {
  const stored = loadStored();
  const [view, setView] = useState(stored.view || "home");
  const [currentSessionKey, setCurrentSessionKey] = useState(stored.key || "");
  const [userId, setUserId] = useState(stored.userId || null);
  const [adminToken, setAdminToken] = useState(stored.adminToken || null);
  const [session, setSession] = useState(null);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [inputKey, setInputKey] = useState("");
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [maxVotes, setMaxVotes] = useState(1);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [selectedOptions, setSelectedOptions] = useState([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const isAdmin = view === "admin";
  const currentPollId = session?.currentPoll?.id;

  const showError = (err) => setNotice({ type: "error", text: err.message || String(err) });
  const showSuccess = (text) => setNotice({ type: "success", text });

  useEffect(() => {
    if (view === "home") sessionStorage.removeItem(STORAGE_KEY);
    else
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ view, key: currentSessionKey, userId, adminToken }),
      );
  }, [view, currentSessionKey, userId, adminToken]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    setSelectedOptions([]);
  }, [currentPollId]);

  /* ========= Session polling ========= */
  useEffect(() => {
    if (!currentSessionKey || sessionEnded) return;
    let cancelled = false;
    const headers = adminToken ? { "X-Admin-Token": adminToken } : { "X-User-Id": userId };

    const refresh = async () => {
      try {
        const data = await api(`/session/${currentSessionKey}`, { headers });
        if (!cancelled) setSession(data);
      } catch (err) {
        if (cancelled) return;
        if (err.status === 404) setSessionEnded(true);
        else console.error(err);
      }
    };

    refresh();
    const interval = setInterval(refresh, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [currentSessionKey, adminToken, userId, sessionEnded]);

  const resetToHome = () => {
    setView("home");
    setCurrentSessionKey("");
    setUserId(null);
    setAdminToken(null);
    setSession(null);
    setSessionEnded(false);
    setShowPollCreator(false);
    setSelectedOptions([]);
  };

  /* ========= Backend actions ========= */
  const createSession = async () => {
    setBusy(true);
    try {
      const data = await api("/create-session", { method: "POST" });
      const { adminToken: token, ...sessionView } = data;
      setAdminToken(token);
      setCurrentSessionKey(data.key);
      setSession(sessionView);
      setSessionEnded(false);
      setView("admin");
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const joinSession = async (e) => {
    e.preventDefault();
    if (inputKey.length !== 6) return;
    setBusy(true);
    try {
      const data = await api("/join-session", { method: "POST", body: { key: inputKey } });
      setUserId(data.userId);
      setCurrentSessionKey(inputKey);
      setSession(data.session);
      setSessionEnded(false);
      setInputKey("");
      setView("user");
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  const adminAction = async (path, body = {}) => {
    setBusy(true);
    try {
      const data = await api(path, {
        method: "POST",
        body: { key: currentSessionKey, adminToken, ...body },
      });
      setSession(data);
      return true;
    } catch (err) {
      showError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const createPoll = async () => {
    const options = pollOptions.map((o) => o.trim());
    if (!pollQuestion.trim() || options.some((o) => !o))
      return showError(new Error("Please fill in the question and every option"));
    const ok = await adminAction("/create-poll", { question: pollQuestion, options, maxVotes });
    if (ok) {
      setPollQuestion("");
      setPollOptions(["", ""]);
      setMaxVotes(1);
      setShowPollCreator(false);
    }
  };

  const lockSession = () => adminAction("/lock-session");
  const closePoll = () => adminAction("/close-poll");

  const endSession = async () => {
    if (
      !window.confirm(
        "End this session? All users will be disconnected and results will be deleted. Download the results first if you need a record.",
      )
    )
      return;
    try {
      await api("/end-session", {
        method: "POST",
        body: { key: currentSessionKey, adminToken },
      });
    } catch (err) {
      console.error(err);
    }
    resetToHome();
  };

  const leaveSession = () => {
    if (!window.confirm("Leave this session? You won't be able to rejoin once it's locked.")) return;
    resetToHome();
  };

  const submitVote = async () => {
    if (!selectedOptions.length) return;
    setBusy(true);
    try {
      const data = await api("/vote", {
        method: "POST",
        body: { key: currentSessionKey, userId, selectedOptions },
      });
      setSession(data);
      setSelectedOptions([]);
      showSuccess("Vote submitted");
    } catch (err) {
      showError(err);
    } finally {
      setBusy(false);
    }
  };

  /* ========= Poll option helpers ========= */
  const addPollOption = () => setPollOptions([...pollOptions, ""]);
  const removePollOption = (i) => {
    if (pollOptions.length <= 2) return;
    setPollOptions(pollOptions.filter((_, idx) => idx !== i));
    setMaxVotes((m) => Math.min(m, pollOptions.length - 1));
  };
  const updatePollOption = (i, val) =>
    setPollOptions(pollOptions.map((o, idx) => (idx === i ? val : o)));
  const updateMaxVotes = (val) =>
    setMaxVotes(Math.max(1, Math.min(Math.floor(Number(val)) || 1, pollOptions.length)));

  /* ========= VIEW: HOME ========= */
  if (view === "home") {
    return (
      <Page notice={notice}>
        <div className="card card-sm card-hero">
          <div className="hero-icon">
            <IconVote />
          </div>
          <h1 className="hero-title">Anonymous Voting</h1>
          <p className="hero-sub">
            Fast, private ballots for your team or organisation.
          </p>

          <button className="btn btn-primary btn-full" disabled={busy} onClick={createSession}>
            Create a new session
          </button>

          <div className="divider">or join existing</div>

          <form onSubmit={joinSession}>
            <div className="field mb-4">
              <label className="field-label" htmlFor="session-key-input">Session key</label>
              <input
                id="session-key-input"
                className="input input-key"
                autoComplete="off"
                inputMode="numeric"
                maxLength={6}
                onChange={(e) => setInputKey(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                value={inputKey}
              />
            </div>
            <button
              className="btn btn-ghost btn-full"
              disabled={busy || inputKey.length !== 6}
              type="submit"
            >
              Join session
            </button>
          </form>
        </div>
      </Page>
    );
  }

  /* ========= VIEW: SESSION ENDED ========= */
  if (sessionEnded) {
    return (
      <Page badge={isAdmin ? "Admin" : "Voter"} notice={notice}>
        <div className="card card-sm card-hero">
          <p className="waiting-title">Session ended</p>
          <p className="waiting-sub mb-4">This session has been closed or has expired.</p>
          <button className="btn btn-primary" onClick={resetToHome}>
            Back to home
          </button>
        </div>
      </Page>
    );
  }

  /* ========= VIEW: ADMIN ========= */
  if (isAdmin) {
    const s = session || { userCount: 0, votedCount: 0, currentPoll: null, locked: false, pollHistory: [] };
    const { userCount, votedCount, currentPoll } = s;
    const pollHistory = s.pollHistory || [];

    return (
      <Page badge="Admin" notice={notice}>
        <div className="card card-lg">
          {/* ========= Header ========= */}
          <div className="admin-header">
            <div className="admin-header-left">
              <p className="section-title">Session</p>
              <div className="session-key-block">
                <div>
                  <div className="session-key-label">Share this key</div>
                  <div className="session-key-value">{currentSessionKey}</div>
                  <div className="session-key-hint">Participants enter this to join</div>
                </div>
              </div>
            </div>
            <div className="admin-header-right">
              <div className="stats-row">
                <span className="stat-chip">
                  <span className="stat-chip-dot" />
                  <IconUsers />
                  {userCount} {userCount === 1 ? "participant" : "participants"}
                </span>
                {s.locked
                  ? <span className="badge badge-amber"><span className="badge-dot" /><IconLock /> Locked</span>
                  : <span className="badge badge-green"><span className="badge-dot" />Open</span>
                }
              </div>
              <div className="action-row mt-2">
                {!s.locked && (
                  <button className="btn btn-warning btn-sm" disabled={busy} onClick={lockSession}>
                    <IconLock /> Lock session
                  </button>
                )}
                <button className="btn btn-danger btn-sm" onClick={endSession}>
                  End session
                </button>
              </div>
            </div>
          </div>

          {/* ========= Active poll ========= */}
          <div className="card-section">
            <div className="flex items-center justify-between mb-4">
              <div>
                <p className="section-title">Active poll</p>
              </div>
              {!currentPoll && !showPollCreator && (
                <button className="btn btn-primary btn-sm" onClick={() => setShowPollCreator(true)}>
                  <IconPlus /> New poll
                </button>
              )}
            </div>

            {/* ========= Poll creator ========= */}
            {showPollCreator && !currentPoll && (
              <div className="poll-form">
                <div className="field">
                  <label className="field-label" htmlFor="poll-question">Question</label>
                  <input
                    id="poll-question"
                    className="input"
                    maxLength={200}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="e.g. Who should be elected treasurer?"
                    value={pollQuestion}
                  />
                </div>

                <div className="field">
                  <label className="field-label">Options</label>
                  {pollOptions.map((opt, i) => (
                    <div className="option-row mt-2" key={i}>
                      <span className="option-number">{i + 1}</span>
                      <input
                        aria-label={`Option ${i + 1}`}
                        className="input"
                        maxLength={100}
                        onChange={(e) => updatePollOption(i, e.target.value)}
                        placeholder={`Option ${i + 1}`}
                        value={opt}
                      />
                      {pollOptions.length > 2 && (
                        <button
                          className="btn btn-ghost btn-icon btn-sm"
                          onClick={() => removePollOption(i)}
                          title="Remove option"
                        >
                          <IconTrash />
                        </button>
                      )}
                    </div>
                  ))}
                  {pollOptions.length < 20 && (
                    <button className="btn btn-ghost btn-sm mt-3" onClick={addPollOption}>
                      <IconPlus /> Add option
                    </button>
                  )}
                </div>

                <div className="max-votes-row">
                  <label htmlFor="max-votes">Max selections per voter</label>
                  <input
                    id="max-votes"
                    className="input"
                    max={pollOptions.length}
                    min="1"
                    onChange={(e) => updateMaxVotes(e.target.value)}
                    type="number"
                    value={maxVotes}
                  />
                </div>

                <div className="action-row mt-2">
                  <button className="btn btn-primary" disabled={busy} onClick={createPoll}>
                    Launch poll
                  </button>
                  <button className="btn btn-ghost" onClick={() => setShowPollCreator(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* ========= No poll, no creator ========= */}
            {!currentPoll && !showPollCreator && (
              <div className="waiting-state">
                <p className="waiting-title">No active poll</p>
                <p className="waiting-sub">
                  {s.locked
                    ? "Create a poll above to start collecting votes."
                    : "Lock the session once everyone has joined, then create a poll."}
                </p>
              </div>
            )}

            {/* ========= Live results ========= */}
            {currentPoll && (
              <div className="poll-card">
                <div className="poll-card-header">
                  <span className="poll-question">{currentPoll.question}</span>
                  <span className="badge badge-green">
                    <span className="badge-dot" />Live · {votedCount} of {userCount} voted
                  </span>
                </div>
                <div className="poll-results">
                  {currentPoll.options.map((opt) => {
                    const count = currentPoll.votes?.[opt] || 0;
                    const pct = votedCount > 0 ? Math.round((count / votedCount) * 100) : 0;
                    return (
                      <div className="result-row" key={opt}>
                        <div className="result-meta">
                          <span className="result-label">{opt}</span>
                          <span className="result-count">{count} vote{count !== 1 ? "s" : ""} · {pct}%</span>
                        </div>
                        <div className="result-bar-bg">
                          <div className="result-bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="poll-card-footer">
                  <button className="btn btn-danger btn-sm" disabled={busy} onClick={closePoll}>
                    Close poll
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* ========= Poll history ========= */}
          {pollHistory.length > 0 && (
            <div className="card-section">
              <div className="flex items-center justify-between mb-4">
                <p className="section-title">Poll history</p>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() =>
                    downloadResultsCsv(currentSessionKey, [
                      ...pollHistory.map((p) => ({ ...p, status: "closed" })),
                      ...(currentPoll ? [{ ...currentPoll, voterCount: votedCount, status: "open" }] : []),
                    ])
                  }
                >
                  Download CSV
                </button>
              </div>
              <div className="history-list">
                {pollHistory.map((poll) => (
                  <div className="history-item" key={poll.id}>
                    <div className="history-q">{poll.question}</div>
                    <div className="history-tally">
                      {poll.options.map((opt) => (
                        <span key={opt} style={{ marginRight: "1rem" }}>
                          {opt}: <strong>{poll.votes?.[opt] || 0}</strong>
                        </span>
                      ))}
                      <span style={{ color: "var(--gray-400)" }}>
                        ({poll.voterCount} {poll.voterCount === 1 ? "voter" : "voters"})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Page>
    );
  }

  /* ========= VIEW: USER ========= */
  if (!session) {
    return (
      <Page badge="Voter" notice={notice}>
        <div className="card card-sm card-hero">
          <p className="waiting-title">
            <span className="spinner" />
            Connecting…
          </p>
        </div>
      </Page>
    );
  }

  const currentPoll = session.currentPoll;
  const userHasVoted = session.hasVoted;

  const toggleOption = (opt) => {
    if (selectedOptions.includes(opt))
      setSelectedOptions(selectedOptions.filter((o) => o !== opt));
    else if (currentPoll.maxVotes === 1)
      setSelectedOptions([opt]);
    else if (selectedOptions.length < currentPoll.maxVotes)
      setSelectedOptions([...selectedOptions, opt]);
  };

  return (
    <Page badge="Voter" notice={notice}>
      <div className="card card-sm">
        {/* ========= Status header ========= */}
        <div className="admin-header" style={{ flexDirection: "column", alignItems: "stretch", gap: "0.75rem" }}>
          <div className="flex items-center justify-between">
            <div>
              <p className="section-title">Your session</p>
              <p className="page-title" style={{ letterSpacing: "0.12em" }}>{currentSessionKey}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge badge-indigo"><span className="badge-dot" />Anonymous</span>
              <button className="btn btn-ghost btn-sm" onClick={leaveSession}>
                Leave
              </button>
            </div>
          </div>
        </div>

        {/* ========= Waiting states ========= */}
        {!session.locked && !currentPoll && (
          <div className="card-section">
            <div className="waiting-state">
              <p className="waiting-title">Waiting for session to lock</p>
              <p className="waiting-sub">The admin will lock the session before polling begins.</p>
            </div>
          </div>
        )}

        {session.locked && !currentPoll && (
          <div className="card-section">
            <div className="waiting-state">
              <p className="waiting-title">
                <span className="spinner" />
                Waiting for poll…
              </p>
              <p className="waiting-sub">A question will appear here shortly.</p>
            </div>
          </div>
        )}

        {/* ========= Active poll ========= */}
        {currentPoll && !userHasVoted && (
          <div className="card-section">
            <p className="section-title mb-2">Question</p>
            <p className="poll-question mb-4">{currentPoll.question}</p>

            {currentPoll.maxVotes > 1 && (
              <p className="text-xs text-gray mb-4">
                Select up to <strong>{currentPoll.maxVotes}</strong> options ({selectedOptions.length} selected)
              </p>
            )}

            <div className="vote-options">
              {currentPoll.options.map((opt) => {
                const isSelected = selectedOptions.includes(opt);
                return (
                  <label
                    className={`vote-option${isSelected ? " selected" : ""}`}
                    key={opt}
                  >
                    <input type="checkbox" checked={isSelected} onChange={() => toggleOption(opt)} />
                    <span className="vote-check">
                      {isSelected && (
                        <span className="vote-check-tick">
                          <IconCheck />
                        </span>
                      )}
                    </span>
                    <span className="vote-option-label">{opt}</span>
                  </label>
                );
              })}
            </div>

            <button
              className="btn btn-primary btn-full mt-6"
              disabled={busy || selectedOptions.length === 0}
              onClick={submitVote}
            >
              {busy ? "Submitting…" : "Submit vote"}
            </button>
          </div>
        )}

        {/* ========= Already voted ========= */}
        {currentPoll && userHasVoted && (
          <div className="card-section">
            <div className="voted-state">
              <div className="voted-icon">✓</div>
              <p className="waiting-title">Vote recorded</p>
              <p className="waiting-sub">Your vote has been submitted anonymously. Waiting for the next question.</p>
            </div>
          </div>
        )}
      </div>
    </Page>
  );
};

export default App;
