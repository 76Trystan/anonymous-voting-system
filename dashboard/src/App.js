import { useEffect, useState } from "react";
import "./App.css";
import { api } from "./api";
import Page from "./components/Page";
import AdminView from "./views/AdminView";
import HomeView from "./views/HomeView";
import VoterView from "./views/VoterView";

const STORAGE_KEY = "voting-session";
const POLL_INTERVAL_MS = 1000;

const loadStored = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
};

const App = () => {
  const stored = loadStored();
  const [view, setView] = useState(stored.view || "home");
  const [currentSessionKey, setCurrentSessionKey] = useState(stored.key || "");
  const [userId, setUserId] = useState(stored.userId || null);
  const [adminToken, setAdminToken] = useState(stored.adminToken || null);
  const [session, setSession] = useState(null);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const isAdmin = view === "admin";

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
  };

  // Runs a request with the busy flag set; returns true on success, shows the error otherwise
  const run = async (request) => {
    setBusy(true);
    try {
      await request();
      return true;
    } catch (err) {
      showError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  /* ========= Backend actions ========= */
  const createSession = (options) =>
    run(async () => {
      const { adminToken: token, ...sessionView } = await api("/create-session", {
        method: "POST",
        body: options,
      });
      setAdminToken(token);
      setCurrentSessionKey(sessionView.key);
      setSession(sessionView);
      setSessionEnded(false);
      setView("admin");
    });

  // Returns "code-required" the first time a members-only session is joined without a code
  const joinSession = async (key, code) => {
    setBusy(true);
    try {
      const data = await api("/join-session", { method: "POST", body: { key, code } });
      setUserId(data.userId);
      setCurrentSessionKey(key);
      setSession(data.session);
      setSessionEnded(false);
      setView("user");
      return "joined";
    } catch (err) {
      if (err.data?.codeRequired && !code) return "code-required";
      showError(err);
      return "failed";
    } finally {
      setBusy(false);
    }
  };

  const loadInviteCodes = async () => {
    try {
      const { codes } = await api("/invite-codes", {
        method: "POST",
        body: { key: currentSessionKey, adminToken },
      });
      return codes;
    } catch (err) {
      showError(err);
      return null;
    }
  };

  const adminAction = (path, body = {}) =>
    run(async () => {
      setSession(
        await api(path, { method: "POST", body: { key: currentSessionKey, adminToken, ...body } }),
      );
    });

  const submitVote = (selectedOptions) =>
    run(async () => {
      setSession(
        await api("/vote", {
          method: "POST",
          body: { key: currentSessionKey, userId, selectedOptions },
        }),
      );
      showSuccess("Vote submitted");
    });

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

  /* ========= Views ========= */
  if (view === "home") {
    return (
      <Page notice={notice}>
        <HomeView busy={busy} onCreateSession={createSession} onJoinSession={joinSession} />
      </Page>
    );
  }

  const badge = isAdmin ? "Admin" : "Voter";

  if (sessionEnded) {
    return (
      <Page badge={badge} notice={notice}>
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

  return (
    <Page badge={badge} notice={notice}>
      {isAdmin ? (
        <AdminView
          busy={busy}
          onAction={adminAction}
          onEndSession={endSession}
          onError={showError}
          onLoadCodes={loadInviteCodes}
          session={session}
          sessionKey={currentSessionKey}
        />
      ) : (
        <VoterView
          busy={busy}
          onLeave={leaveSession}
          onVote={submitVote}
          session={session}
          sessionKey={currentSessionKey}
        />
      )}
    </Page>
  );
};

export default App;
