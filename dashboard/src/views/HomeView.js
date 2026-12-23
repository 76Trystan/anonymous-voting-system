import { useState } from "react";
import { IconVote } from "../components/Icons";
import { CODE_LENGTH, KEY_LENGTH, cleanCode, cleanKey, formatCode, formatKey } from "../sessionKey";

const MAX_MEMBERS = 1000;

const HomeView = ({ busy, onCreateSession, onJoinSession }) => {
  const [membersOnly, setMembersOnly] = useState(false);
  const [memberCount, setMemberCount] = useState("");
  const [inputKey, setInputKey] = useState("");
  const [inputCode, setInputCode] = useState("");
  const [needsCode, setNeedsCode] = useState(false);

  const memberCountNum = Number(memberCount);
  const memberCountValid =
    Number.isInteger(memberCountNum) && memberCountNum >= 1 && memberCountNum <= MAX_MEMBERS;
  const canJoin = inputKey.length === KEY_LENGTH && (!needsCode || inputCode.length === CODE_LENGTH);

  const handleCreate = () =>
    onCreateSession(membersOnly ? { mode: "members", memberCount: memberCountNum } : { mode: "open" });

  const handleJoin = async (e) => {
    e.preventDefault();
    if (!canJoin) return;
    const result = await onJoinSession(inputKey, needsCode ? inputCode : undefined);
    if (result === "code-required") setNeedsCode(true);
  };

  const updateKey = (value) => {
    setInputKey(cleanKey(value));
    setNeedsCode(false);
    setInputCode("");
  };

  return (
    <div className="card card-sm card-hero">
      <div className="hero-icon">
        <IconVote />
      </div>
      <h1 className="hero-title">Anonymous Voting</h1>
      <p className="hero-sub">
        Fast, private ballots for your team or organisation.
      </p>

      <label className="check-row mb-4">
        <input
          checked={membersOnly}
          onChange={(e) => setMembersOnly(e.target.checked)}
          type="checkbox"
        />
        <span>
          Members only
          <span className="check-row-hint">Each person gets their own code to join with</span>
        </span>
      </label>

      {membersOnly && (
        <div className="field mb-4">
          <label className="field-label" htmlFor="member-count">Number of members</label>
          <input
            id="member-count"
            className="input"
            inputMode="numeric"
            max={MAX_MEMBERS}
            min="1"
            onChange={(e) => setMemberCount(e.target.value)}
            placeholder="e.g. 40"
            type="number"
            value={memberCount}
          />
        </div>
      )}

      <button
        className="btn btn-primary btn-full"
        disabled={busy || (membersOnly && !memberCountValid)}
        onClick={handleCreate}
      >
        Create a new session
      </button>

      <div className="divider">or join existing</div>

      <form onSubmit={handleJoin}>
        <div className="field mb-4">
          <label className="field-label" htmlFor="session-key-input">Session key</label>
          <input
            id="session-key-input"
            className="input input-key"
            autoComplete="off"
            autoCapitalize="characters"
            autoCorrect="off"
            onChange={(e) => updateKey(e.target.value)}
            placeholder="ABCD-EFGH"
            spellCheck={false}
            value={formatKey(inputKey)}
          />
        </div>

        {needsCode && (
          <div className="field mb-4">
            <label className="field-label" htmlFor="member-code-input">Member code</label>
            <input
              id="member-code-input"
              className="input input-key"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              autoFocus
              onChange={(e) => setInputCode(cleanCode(e.target.value))}
              placeholder="ABC-DEF"
              spellCheck={false}
              value={formatCode(inputCode)}
            />
            <p className="text-xs text-gray mt-1">This session is members only. Enter the code you were given.</p>
          </div>
        )}

        <button className="btn btn-ghost btn-full" disabled={busy || !canJoin} type="submit">
          Join session
        </button>
      </form>
    </div>
  );
};

export default HomeView;
