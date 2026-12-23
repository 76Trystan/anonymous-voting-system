const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const app = require("../server");

let server;
let base;

before(async () => {
	server = app.listen(0);
	await new Promise((resolve) => server.once("listening", resolve));
	base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

const request = async (path, { body, headers = {} } = {}) => {
	const res = await fetch(`${base}${path}`, {
		method: body === undefined ? "GET" : "POST",
		headers: { "Content-Type": "application/json", ...headers },
		body: body === undefined ? undefined : JSON.stringify(body),
	});
	return { status: res.status, body: await res.json() };
};

const createSession = async () => (await request("/create-session", { body: {} })).body;
const join = async (key) => (await request("/join-session", { body: { key } })).body;
const admin = (path, s, extra = {}) =>
	request(path, { body: { key: s.key, adminToken: s.adminToken, ...extra } });
const startPoll = (s, extra = {}) =>
	admin("/create-poll", s, { question: "Q?", options: ["A", "B", "C"], maxVotes: 1, ...extra });

test("session keys are 8 unambiguous characters and accept dashed / lowercase input", async () => {
	const s = await createSession();
	assert.match(s.key, /^[A-HJ-NP-Z2-9]{8}$/);

	const dashed = `${s.key.slice(0, 4).toLowerCase()}-${s.key.slice(4)}`;
	const joined = await request("/join-session", { body: { key: dashed } });
	assert.equal(joined.status, 200);
	assert.equal(joined.body.session.key, s.key);
	assert.equal((await request(`/session/${dashed}`)).status, 200);

	assert.equal((await request("/join-session", { body: { key: "123456" } })).status, 400);
	assert.equal((await request("/join-session", { body: { key: "ABCD0OI1" } })).status, 400);
});

test("session responses never expose user IDs or the admin token", async () => {
	const s = await createSession();
	const { userId } = await join(s.key);

	for (const headers of [{}, { "X-Admin-Token": s.adminToken }, { "X-User-Id": userId }]) {
		const { body } = await request(`/session/${s.key}`, { headers });
		const text = JSON.stringify(body);
		assert.equal(body.userCount, 1);
		assert.ok(!text.includes(userId), "userId leaked");
		assert.ok(!text.includes(s.adminToken), "adminToken leaked");
		assert.equal(body.users, undefined);
	}
});

test("admin endpoints reject missing or wrong tokens", async () => {
	const s = await createSession();
	assert.equal((await request("/lock-session", { body: { key: s.key } })).status, 403);
	assert.equal(
		(await request("/lock-session", { body: { key: s.key, adminToken: "x".repeat(64) } })).status,
		403,
	);
	assert.equal((await request("/lock-session", { body: {} })).status, 400);
	assert.equal((await admin("/lock-session", s)).status, 200);
});

test("live tallies and history are admin-only", async () => {
	const s = await createSession();
	const { userId } = await join(s.key);
	await startPoll(s);
	await request("/vote", { body: { key: s.key, userId, selectedOptions: ["A"] } });

	const pub = (await request(`/session/${s.key}`)).body;
	assert.equal(pub.currentPoll.votes, undefined);
	assert.equal(pub.pollHistory, undefined);
	assert.equal(pub.votedCount, 1);

	const adm = (await request(`/session/${s.key}`, { headers: { "X-Admin-Token": s.adminToken } })).body;
	assert.equal(adm.currentPoll.votes.A, 1);
	assert.deepEqual(adm.pollHistory, []);
});

test("voting: one vote per user, valid options only, voter status reported", async () => {
	const s = await createSession();
	const { userId } = await join(s.key);
	await startPoll(s, { maxVotes: 2 });
	const vote = (selectedOptions, uid = userId) =>
		request("/vote", { body: { key: s.key, userId: uid, selectedOptions } });

	assert.equal((await vote(["A"], "f".repeat(32))).status, 403);
	assert.equal((await vote(["Z"])).status, 400);
	assert.equal((await vote(["A", "A"])).status, 400);
	assert.equal((await vote(["A", "B", "C"])).status, 400);
	assert.equal((await vote([])).status, 400);

	const ok = await vote(["A", "B"]);
	assert.equal(ok.status, 200);
	assert.equal(ok.body.hasVoted, true);
	assert.equal((await vote(["C"])).body.error, "Already voted");
});

test("poll validation", async () => {
	const s = await createSession();
	assert.equal((await startPoll(s, { options: ["Yes", " yes "] })).status, 400);
	assert.equal((await startPoll(s, { options: ["Only"] })).status, 400);
	assert.equal((await startPoll(s, { maxVotes: 4 })).status, 400);
	assert.equal((await startPoll(s, { question: "" })).status, 400);
	assert.equal((await startPoll(s)).status, 200);
	assert.equal((await startPoll(s)).status, 400, "should not replace an active poll");
});

test("prototype-like option names are counted correctly", async () => {
	const s = await createSession();
	const { userId } = await join(s.key);
	await startPoll(s, { options: ["__proto__", "constructor"], maxVotes: 2 });
	await request("/vote", {
		body: { key: s.key, userId, selectedOptions: ["__proto__", "constructor"] },
	});
	const closed = (await admin("/close-poll", s)).body;
	assert.equal(closed.pollHistory[0].votes.__proto__, 1);
	assert.equal(closed.pollHistory[0].votes.constructor, 1);
	assert.equal(closed.pollHistory[0].voterCount, 1);
});

test("locked sessions reject joins; ended sessions return 404", async () => {
	const s = await createSession();
	await admin("/lock-session", s);
	assert.equal((await request("/join-session", { body: { key: s.key } })).status, 403);
	assert.equal((await admin("/end-session", s)).status, 200);
	assert.equal((await request(`/session/${s.key}`)).status, 404);
});

test("malformed input returns JSON errors", async () => {
	const res = await fetch(`${base}/vote`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: "{bad",
	});
	assert.equal(res.status, 400);
	assert.deepEqual(await res.json(), { error: "Bad request" });
	assert.equal((await request("/nope")).status, 404);
	assert.equal((await request("/session/abc")).status, 404);
});

test("members-only sessions validate the member count", async () => {
	for (const body of [
		{ mode: "members" },
		{ mode: "members", memberCount: 0 },
		{ mode: "members", memberCount: 1001 },
		{ mode: "members", memberCount: "5" },
		{ mode: "secret" },
	]) {
		assert.equal((await request("/create-session", { body })).status, 400, JSON.stringify(body));
	}
});

test("members-only sessions need a valid code, and each code is one voter", async () => {
	const s = (await request("/create-session", { body: { mode: "members", memberCount: 3 } })).body;
	assert.equal(s.mode, "members");
	assert.equal(s.codesTotal, 3);
	assert.equal(s.codesUsed, 0);

	const noCode = await request("/join-session", { body: { key: s.key } });
	assert.equal(noCode.status, 401);
	assert.equal(noCode.body.codeRequired, true);
	assert.equal((await request("/join-session", { body: { key: s.key, code: "ZZZZZZ" } })).status, 401);

	const { codes } = (await admin("/invite-codes", s)).body;
	assert.equal(codes.length, 3);
	assert.equal(new Set(codes.map((c) => c.code)).size, 3);
	codes.forEach((c) => assert.match(c.code, /^[A-HJ-NP-Z2-9]{6}$/));

	const code = codes[0].code;
	const first = await request("/join-session", { body: { key: s.key, code: `${code.slice(0, 3).toLowerCase()}-${code.slice(3)}` } });
	assert.equal(first.status, 200);

	await startPoll(s);
	await request("/vote", { body: { key: s.key, userId: first.body.userId, selectedOptions: ["A"] } });

	// Same code again (e.g. a second device) is the same voter, not a new vote
	const again = await request("/join-session", { body: { key: s.key, code } });
	assert.equal(again.body.userId, first.body.userId);
	assert.equal(again.body.session.hasVoted, true);
	assert.equal(again.body.session.userCount, 1);

	// Rejoining with your code still works after lock; new codes don't
	await admin("/lock-session", s);
	assert.equal((await request("/join-session", { body: { key: s.key, code } })).status, 200);
	assert.equal((await request("/join-session", { body: { key: s.key, code: codes[1].code } })).status, 403);

	const status = (await admin("/invite-codes", s)).body.codes;
	assert.deepEqual(status.map((c) => c.used), [true, false, false]);
	const adm = (await request(`/session/${s.key}`, { headers: { "X-Admin-Token": s.adminToken } })).body;
	assert.equal(adm.codesUsed, 1);
	assert.equal((await request(`/session/${s.key}`)).body.codesTotal, undefined);
});

test("member codes are admin-only and only exist in members-only sessions", async () => {
	const members = (await request("/create-session", { body: { mode: "members", memberCount: 2 } })).body;
	assert.equal((await request("/invite-codes", { body: { key: members.key } })).status, 403);
	const open = await createSession();
	assert.equal(open.mode, "open");
	assert.equal((await admin("/invite-codes", open)).status, 400);
	assert.equal((await request("/join-session", { body: { key: open.key } })).status, 200);
});

// Runs last: it exhausts the failed-lookup limit for this IP
test("failed key lookups are rate limited", async () => {
	let status;
	for (let i = 0; i < 310 && status !== 429; i++) {
		status = (await request("/session/ZZZZZZZZ")).status;
	}
	assert.equal(status, 429);
});
