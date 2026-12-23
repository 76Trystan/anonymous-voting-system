import { useState } from "react";
import { IconVote } from "../components/Icons";

const HomeView = ({ busy, onCreateSession, onJoinSession }) => {
  const [inputKey, setInputKey] = useState("");

  const handleJoin = async (e) => {
    e.preventDefault();
    if (inputKey.length !== 6) return;
    if (await onJoinSession(inputKey)) setInputKey("");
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

      <button className="btn btn-primary btn-full" disabled={busy} onClick={onCreateSession}>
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
  );
};

export default HomeView;
