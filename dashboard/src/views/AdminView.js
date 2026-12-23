import { useEffect, useState } from "react";
import { IconLock, IconPlus, IconTrash, IconUsers } from "../components/Icons";
import { downloadCodesCsv, downloadResultsCsv } from "../csv";
import { formatCode, formatKey } from "../sessionKey";

const EMPTY_SESSION = { userCount: 0, votedCount: 0, currentPoll: null, locked: false, pollHistory: [] };

const AdminView = ({ sessionKey, session, busy, onAction, onEndSession, onError, onLoadCodes }) => {
  const [printCodes, setPrintCodes] = useState(null);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [maxVotes, setMaxVotes] = useState(1);
  const [showPollCreator, setShowPollCreator] = useState(false);

  const s = session || EMPTY_SESSION;
  const { userCount, votedCount, currentPoll } = s;
  const pollHistory = s.pollHistory || [];
  const membersOnly = s.mode === "members";

  // Print once the code cards have rendered; print() blocks until the dialog closes
  useEffect(() => {
    if (!printCodes) return;
    window.print();
    setPrintCodes(null);
  }, [printCodes]);

  const downloadCodes = async () => {
    const codes = await onLoadCodes();
    if (codes) downloadCodesCsv(sessionKey, codes);
  };

  const printUnusedCodes = async () => {
    const codes = await onLoadCodes();
    if (!codes) return;
    const unused = codes.filter((c) => !c.used);
    if (!unused.length) return onError(new Error("Every member code has already been used"));
    setPrintCodes(unused);
  };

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

  const createPoll = async () => {
    const options = pollOptions.map((o) => o.trim());
    if (!pollQuestion.trim() || options.some((o) => !o))
      return onError(new Error("Please fill in the question and every option"));
    const ok = await onAction("/create-poll", { question: pollQuestion, options, maxVotes });
    if (ok) {
      setPollQuestion("");
      setPollOptions(["", ""]);
      setMaxVotes(1);
      setShowPollCreator(false);
    }
  };

  const downloadCsv = () =>
    downloadResultsCsv(sessionKey, [
      ...pollHistory.map((p) => ({ ...p, status: "closed" })),
      ...(currentPoll ? [{ ...currentPoll, voterCount: votedCount, status: "open" }] : []),
    ]);

  return (
    <div className="card card-lg">
      {/* ========= Header ========= */}
      <div className="admin-header">
        <div className="admin-header-left">
          <p className="section-title">Session</p>
          <div className="session-key-block">
            <div>
              <div className="session-key-label">Share this key</div>
              <div className="session-key-value">{formatKey(sessionKey)}</div>
              <div className="session-key-hint">
                {membersOnly
                  ? "Participants enter this and their member code"
                  : "Participants enter this to join"}
              </div>
            </div>
          </div>
        </div>
        <div className="admin-header-right">
          <div className="stats-row">
            <span className="stat-chip">
              <span className="stat-chip-dot" />
              <IconUsers />
              {membersOnly
                ? `${userCount} of ${s.codesTotal} members joined`
                : `${userCount} ${userCount === 1 ? "participant" : "participants"}`}
            </span>
            {s.locked
              ? <span className="badge badge-amber"><span className="badge-dot" /><IconLock /> Locked</span>
              : <span className="badge badge-green"><span className="badge-dot" />Open</span>
            }
          </div>
          <div className="action-row mt-2">
            {!s.locked && (
              <button className="btn btn-warning btn-sm" disabled={busy} onClick={() => onAction("/lock-session")}>
                <IconLock /> Lock session
              </button>
            )}
            <button className="btn btn-danger btn-sm" onClick={onEndSession}>
              End session
            </button>
          </div>
        </div>
      </div>

      {/* ========= Member codes ========= */}
      {membersOnly && (
        <div className="card-section">
          <div className="flex items-center justify-between gap-3" style={{ flexWrap: "wrap" }}>
            <div>
              <p className="section-title">Member codes</p>
              <p className="text-xs text-gray mt-1">
                {s.codesUsed} of {s.codesTotal} used. Give one code to each member as they arrive.
              </p>
            </div>
            <div className="action-row">
              <button className="btn btn-ghost btn-sm" onClick={downloadCodes}>
                Download codes
              </button>
              <button className="btn btn-ghost btn-sm" onClick={printUnusedCodes}>
                Print unused codes
              </button>
            </div>
          </div>
        </div>
      )}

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
              <button className="btn btn-danger btn-sm" disabled={busy} onClick={() => onAction("/close-poll")}>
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
            <button className="btn btn-ghost btn-sm" onClick={downloadCsv}>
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

      {/* ========= Print-only code cards ========= */}
      {printCodes && (
        <div className="print-codes">
          {printCodes.map(({ code }) => (
            <div className="print-code-card" key={code}>
              <div className="print-code-label">Session key</div>
              <div className="print-code-value">{formatKey(sessionKey)}</div>
              <div className="print-code-label">Your member code</div>
              <div className="print-code-value">{formatCode(code)}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default AdminView;
