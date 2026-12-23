import { useEffect, useState } from "react";
import { IconCheck } from "../components/Icons";
import { formatKey } from "../sessionKey";

const VoterView = ({ sessionKey, session, busy, onVote, onLeave }) => {
  const [selectedOptions, setSelectedOptions] = useState([]);
  const currentPoll = session?.currentPoll;

  useEffect(() => {
    setSelectedOptions([]);
  }, [currentPoll?.id]);

  if (!session) {
    return (
      <div className="card card-sm card-hero">
        <p className="waiting-title">
          <span className="spinner" />
          Connecting…
        </p>
      </div>
    );
  }

  const toggleOption = (opt) => {
    if (selectedOptions.includes(opt))
      setSelectedOptions(selectedOptions.filter((o) => o !== opt));
    else if (currentPoll.maxVotes === 1)
      setSelectedOptions([opt]);
    else if (selectedOptions.length < currentPoll.maxVotes)
      setSelectedOptions([...selectedOptions, opt]);
  };

  const submitVote = async () => {
    if (!selectedOptions.length) return;
    if (await onVote(selectedOptions)) setSelectedOptions([]);
  };

  return (
    <div className="card card-sm">
      {/* ========= Status header ========= */}
      <div className="admin-header" style={{ flexDirection: "column", alignItems: "stretch", gap: "0.75rem" }}>
        <div className="flex items-center justify-between">
          <div>
            <p className="section-title">Your session</p>
            <p className="page-title" style={{ letterSpacing: "0.12em" }}>{formatKey(sessionKey)}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="badge badge-indigo"><span className="badge-dot" />Anonymous</span>
            <button className="btn btn-ghost btn-sm" onClick={onLeave}>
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
      {currentPoll && !session.hasVoted && (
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
      {currentPoll && session.hasVoted && (
        <div className="card-section">
          <div className="voted-state">
            <div className="voted-icon">✓</div>
            <p className="waiting-title">Vote recorded</p>
            <p className="waiting-sub">Your vote has been submitted anonymously. Waiting for the next question.</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default VoterView;
