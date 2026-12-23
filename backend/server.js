const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const rateLimit = require("express-rate-limit");

const app = express();
const PORT = process.env.PORT || 5000;

const ALLOWED_ORIGINS = (
	process.env.FRONTEND_ORIGINS ||
	"https://secure-voting-system-1.onrender.com,http://localhost:3000"
)
	.split(",")
	.map((o) => o.trim())
	.filter(Boolean);

const MAX_SESSIONS = 500;
const MAX_USERS_PER_SESSION = 1000;
const SESSION_IDLE_TTL_MS = 12 * 60 * 60 * 1000;
const SWEEP_INTERVAL_MS = 10 * 60 * 1000;

// Render sits behind one proxy hop; needed so rate limits see the real client IP
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use((_req, res, next) => {
	res.set("X-Content-Type-Options", "nosniff");
	next();
});

app.use(
	cors({
		origin: (origin, callback) => {
			// Requests without an Origin header (curl, same-origin) are allowed
			callback(null, !origin || ALLOWED_ORIGINS.includes(origin));
		},
	}),
);

app.use(express.json({ limit: "10kb" }));

const createSessionLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 20,
	standardHeaders: "draft-7",
	legacyHeaders: false,
	message: { error: "Too many sessions created, try again later" },
});

// Only failed lookups count, so normal polling from a shared campus IP is never throttled,
// but guessing session keys is.
const failedLookupLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 300,
	skipSuccessfulRequests: true,
	standardHeaders: "draft-7",
	legacyHeaders: false,
	message: { error: "Too many failed attempts, try again later" },
});

const sessions = new Map();

const generateUserId = () => crypto.randomBytes(16).toString("hex");
const generateAdminToken = () => crypto.randomBytes(32).toString("hex");
// No 0/O or 1/I so keys can be read aloud and typed without confusion
const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const KEY_LENGTH = 8;
const CODE_LENGTH = 6;

const randomString = (length) =>
	Array.from(
		{ length },
		() => KEY_ALPHABET[crypto.randomInt(KEY_ALPHABET.length)],
	).join("");

const generateSessionKey = () => {
	let key;
	do {
		key = randomString(KEY_LENGTH);
	} while (sessions.has(key));
	return key;
};

const generateInviteCodes = (count) => {
	const codes = new Map();
	while (codes.size < count) codes.set(randomString(CODE_LENGTH), null);
	return codes;
};

// Accepts "abcd-efgh", "ABCD EFGH" etc.; returns the canonical value or null
const parseCode = (value, length) => {
	if (typeof value !== "string") return null;
	const canonical = value.toUpperCase().replace(/[\s-]/g, "");
	return canonical.length === length && /^[A-HJ-NP-Z2-9]+$/.test(canonical)
		? canonical
		: null;
};
const parseSessionKey = (key) => parseCode(key, KEY_LENGTH);
const parseInviteCode = (code) => parseCode(code, CODE_LENGTH);

const safeEqual = (a, b) => {
	if (typeof a !== "string" || typeof b !== "string") return false;
	const bufA = Buffer.from(a);
	const bufB = Buffer.from(b);
	return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
};

const getSession = (rawKey) => {
	const key = parseSessionKey(rawKey);
	if (!key) return null;
	const session = sessions.get(key);
	if (session) session.lastActivity = Date.now();
	return session || null;
};

// Voters only see what they need to vote; tallies and history are admin-only,
// and user IDs are never sent to anyone (they are the voting credential).
const viewFor = (session, { isAdmin = false, userId = null } = {}) => {
	const poll = session.currentPoll;
	const view = {
		key: session.key,
		mode: session.mode,
		locked: session.locked,
		userCount: Object.keys(session.users).length,
		votedCount: poll ? poll.voterCount : 0,
		currentPoll: poll
			? {
					id: poll.id,
					question: poll.question,
					options: poll.options,
					maxVotes: poll.maxVotes,
				}
			: null,
	};
	if (isAdmin) {
		if (poll) view.currentPoll.votes = poll.votes;
		view.pollHistory = session.pollHistory;
		if (session.inviteCodes) {
			view.codesTotal = session.inviteCodes.size;
			view.codesUsed = Object.keys(session.users).length;
		}
	}
	if (userId && session.users[userId]) {
		view.hasVoted = session.users[userId].voted;
	}
	return view;
};

const requireAdmin = (req, res, next) => {
	const { key, adminToken } = req.body || {};
	if (!parseSessionKey(key))
		return res.status(400).json({ error: "Invalid session key" });
	const session = getSession(key);
	if (!session) return res.status(404).json({ error: "Session not found" });
	if (!safeEqual(adminToken, session.adminToken))
		return res.status(403).json({ error: "Unauthorized" });
	req.votingSession = session;
	next();
};

app.post("/create-session", createSessionLimiter, (req, res) => {
	if (sessions.size >= MAX_SESSIONS)
		return res
			.status(503)
			.json({ error: "Server is at capacity, try again later" });

	const { mode = "open", memberCount } = req.body || {};
	if (mode !== "open" && mode !== "members")
		return res.status(400).json({ error: "Invalid session mode" });
	if (
		mode === "members" &&
		(!Number.isInteger(memberCount) ||
			memberCount < 1 ||
			memberCount > MAX_USERS_PER_SESSION)
	) {
		return res.status(400).json({
			error: `Member count must be between 1 and ${MAX_USERS_PER_SESSION}`,
		});
	}

	const key = generateSessionKey();
	const adminToken = generateAdminToken();
	const session = {
		key,
		mode,
		// Member code -> userId of whoever joined with it (null until used)
		inviteCodes: mode === "members" ? generateInviteCodes(memberCount) : null,
		locked: false,
		users: Object.create(null),
		currentPoll: null,
		pollHistory: [],
		nextPollId: 1,
		adminToken,
		lastActivity: Date.now(),
	};
	sessions.set(key, session);
	// The admin token is only ever returned here
	res.json({ ...viewFor(session, { isAdmin: true }), adminToken });
});

app.post("/join-session", failedLookupLimiter, (req, res) => {
	const { key, code } = req.body || {};
	if (!parseSessionKey(key))
		return res.status(400).json({ error: "Invalid session key" });
	const session = getSession(key);
	if (!session) return res.status(404).json({ error: "Session not found" });

	let inviteCode = null;
	if (session.inviteCodes) {
		inviteCode = parseInviteCode(code);
		if (!inviteCode || !session.inviteCodes.has(inviteCode)) {
			return res.status(401).json({
				error: code ? "Invalid member code" : "This session needs a member code",
				codeRequired: true,
			});
		}
		// Re-entering a used code rejoins as the same voter (e.g. after closing the tab),
		// so one code can never become two votes
		const existingUserId = session.inviteCodes.get(inviteCode);
		if (existingUserId) {
			return res.json({
				session: viewFor(session, { userId: existingUserId }),
				userId: existingUserId,
			});
		}
	}

	if (session.locked) return res.status(403).json({ error: "Session locked" });
	if (Object.keys(session.users).length >= MAX_USERS_PER_SESSION)
		return res.status(403).json({ error: "Session is full" });

	const userId = generateUserId();
	session.users[userId] = { voted: false };
	if (inviteCode) session.inviteCodes.set(inviteCode, userId);
	res.json({ session: viewFor(session, { userId }), userId });
});

app.post("/invite-codes", requireAdmin, (req, res) => {
	const { inviteCodes } = req.votingSession;
	if (!inviteCodes)
		return res.status(400).json({ error: "This session doesn't use member codes" });
	res.json({
		codes: [...inviteCodes].map(([code, userId]) => ({ code, used: Boolean(userId) })),
	});
});

app.post("/lock-session", requireAdmin, (req, res) => {
	req.votingSession.locked = true;
	res.json(viewFor(req.votingSession, { isAdmin: true }));
});

app.post("/create-poll", requireAdmin, (req, res) => {
	const session = req.votingSession;
	const { question, options, maxVotes } = req.body;

	if (session.currentPoll)
		return res
			.status(400)
			.json({ error: "Close the current poll before starting a new one" });

	if (
		typeof question !== "string" ||
		!question.trim() ||
		question.length > 200
	) {
		return res.status(400).json({ error: "Invalid question (max 200 chars)" });
	}
	if (!Array.isArray(options) || options.length < 2 || options.length > 20) {
		return res
			.status(400)
			.json({ error: "Options must be an array of 2 to 20 items" });
	}
	if (
		options.some(
			(opt) => typeof opt !== "string" || !opt.trim() || opt.length > 100,
		)
	) {
		return res
			.status(400)
			.json({ error: "Each option must be a non-empty string (max 100 chars)" });
	}

	const trimmedOptions = options.map((opt) => opt.trim());
	const normalised = new Set(trimmedOptions.map((opt) => opt.toLowerCase()));
	if (normalised.size !== trimmedOptions.length) {
		return res.status(400).json({ error: "Options must be unique" });
	}

	const maxVotesNum = Number(maxVotes);
	if (
		!Number.isInteger(maxVotesNum) ||
		maxVotesNum < 1 ||
		maxVotesNum > trimmedOptions.length
	) {
		return res.status(400).json({ error: "Invalid maxVotes value" });
	}

	// Null-prototype so option names like "__proto__" or "constructor" count correctly
	const votes = Object.create(null);
	trimmedOptions.forEach((opt) => {
		votes[opt] = 0;
	});

	Object.values(session.users).forEach((user) => {
		user.voted = false;
	});
	session.currentPoll = {
		id: session.nextPollId++,
		question: question.trim(),
		options: trimmedOptions,
		maxVotes: maxVotesNum,
		votes,
		voterCount: 0,
	};
	res.json(viewFor(session, { isAdmin: true }));
});

app.post("/vote", (req, res) => {
	const { key, userId, selectedOptions } = req.body || {};

	if (!parseSessionKey(key))
		return res.status(400).json({ error: "Invalid session key" });
	const session = getSession(key);
	if (!session) return res.status(404).json({ error: "Session not found" });

	const poll = session.currentPoll;
	if (!poll) return res.status(400).json({ error: "No active poll" });

	if (typeof userId !== "string" || !session.users[userId])
		return res.status(403).json({ error: "Invalid user" });

	const user = session.users[userId];
	if (user.voted) return res.status(400).json({ error: "Already voted" });

	if (
		!Array.isArray(selectedOptions) ||
		selectedOptions.length === 0 ||
		selectedOptions.length > poll.maxVotes
	) {
		return res.status(400).json({ error: "Invalid number of selections" });
	}

	const validOptions = new Set(poll.options);
	if (
		selectedOptions.some(
			(opt) => typeof opt !== "string" || !validOptions.has(opt),
		)
	) {
		return res.status(400).json({ error: "Invalid option selected" });
	}

	if (new Set(selectedOptions).size !== selectedOptions.length)
		return res.status(400).json({ error: "Duplicate options in selection" });

	// Only the tally and a voted flag are kept: choices are never linked to a user
	selectedOptions.forEach((opt) => {
		poll.votes[opt] += 1;
	});
	poll.voterCount += 1;
	user.voted = true;
	res.json(viewFor(session, { userId }));
});

app.post("/close-poll", requireAdmin, (req, res) => {
	const session = req.votingSession;
	if (!session.currentPoll)
		return res.status(400).json({ error: "No active poll" });
	session.pollHistory.push(session.currentPoll);
	session.currentPoll = null;
	res.json(viewFor(session, { isAdmin: true }));
});

app.post("/end-session", requireAdmin, (req, res) => {
	sessions.delete(req.votingSession.key);
	res.json({ success: true });
});

app.get("/session/:key", failedLookupLimiter, (req, res) => {
	const session = getSession(req.params.key);
	if (!session) return res.status(404).json({ error: "Session not found" });
	const isAdmin = safeEqual(req.get("X-Admin-Token"), session.adminToken);
	res.json(viewFor(session, { isAdmin, userId: req.get("X-User-Id") }));
});

app.use((_req, res) => {
	res.status(404).json({ error: "Not found" });
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
	const status = err.status || err.statusCode || 500;
	if (status >= 500) console.error(err);
	res.status(status).json({
		error: status >= 500 ? "Internal server error" : "Bad request",
	});
});

setInterval(() => {
	const cutoff = Date.now() - SESSION_IDLE_TTL_MS;
	for (const [key, session] of sessions) {
		if (session.lastActivity < cutoff) sessions.delete(key);
	}
}, SWEEP_INTERVAL_MS).unref();

if (require.main === module) {
	app.listen(PORT, () => {
		console.log(`Server running on port ${PORT}`);
	});
}

module.exports = app;
