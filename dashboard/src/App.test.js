import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "./App";
import { csvCell } from "./csv";

const jsonResponse = (body, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

const poll = { id: 1, question: "Pick one", options: ["Red", "Blue"], maxVotes: 1 };

beforeEach(() => {
  sessionStorage.clear();
  global.fetch = jest.fn();
});

test("renders the home screen", () => {
  render(<App />);
  expect(screen.getByRole("button", { name: /create a new session/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /join session/i })).toBeDisabled();
});

test("session key input normalises to ABCD-EFGH", () => {
  render(<App />);
  const input = screen.getByLabelText(/session key/i);
  userEvent.type(input, "ab0c d-2ef9hk");
  expect(input).toHaveValue("ABCD-2EF9");
  userEvent.clear(input);
  userEvent.paste(input, " wxyz-2345 ");
  expect(input).toHaveValue("WXYZ-2345");
  expect(screen.getByRole("button", { name: /join session/i })).toBeEnabled();
});

test("admin can create a session and sees the key", async () => {
  const view = { key: "ABCD2345", locked: false, userCount: 0, votedCount: 0, currentPoll: null, pollHistory: [] };
  global.fetch.mockImplementation((url) =>
    url.endsWith("/create-session") ? jsonResponse({ ...view, adminToken: "tok" }) : jsonResponse(view),
  );

  render(<App />);
  userEvent.click(screen.getByRole("button", { name: /create a new session/i }));

  expect(await screen.findByText("ABCD-2345")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /lock session/i })).toBeInTheDocument();
  await waitFor(() =>
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining("/session/ABCD2345"),
      expect.objectContaining({ headers: { "X-Admin-Token": "tok" } }),
    ),
  );
});

test("voter can select an option and submit a vote", async () => {
  sessionStorage.setItem("voting-session", JSON.stringify({ view: "user", key: "ABCD2345", userId: "u1" }));
  const view = { key: "ABCD2345", locked: true, userCount: 1, votedCount: 0, currentPoll: poll, hasVoted: false };
  global.fetch.mockImplementation((url) =>
    url.endsWith("/vote") ? jsonResponse({ ...view, votedCount: 1, hasVoted: true }) : jsonResponse(view),
  );

  render(<App />);
  userEvent.click(await screen.findByText("Blue"));
  userEvent.click(screen.getByRole("button", { name: /submit vote/i }));

  expect(await screen.findByText(/vote recorded/i)).toBeInTheDocument();
  const voteCall = global.fetch.mock.calls.find(([url]) => url.endsWith("/vote"));
  expect(JSON.parse(voteCall[1].body)).toEqual({ key: "ABCD2345", userId: "u1", selectedOptions: ["Blue"] });
});

test("shows session ended when the session no longer exists", async () => {
  sessionStorage.setItem("voting-session", JSON.stringify({ view: "user", key: "ABCD2345", userId: "u1" }));
  global.fetch.mockImplementation(() => jsonResponse({ error: "Session not found" }, 404));

  render(<App />);
  expect(await screen.findByText(/session ended/i)).toBeInTheDocument();
});

test("admin can create a members-only session and sees the code panel", async () => {
  const view = {
    key: "ABCD2345", mode: "members", locked: false, userCount: 0, votedCount: 0,
    currentPoll: null, pollHistory: [], codesTotal: 40, codesUsed: 0,
  };
  global.fetch.mockImplementation((url) =>
    url.endsWith("/create-session") ? jsonResponse({ ...view, adminToken: "tok" }) : jsonResponse(view),
  );

  render(<App />);
  const create = screen.getByRole("button", { name: /create a new session/i });
  userEvent.click(screen.getByLabelText(/members only/i));
  expect(create).toBeDisabled();
  userEvent.type(screen.getByLabelText(/number of members/i), "40");
  userEvent.click(create);

  expect(await screen.findByText(/0 of 40 used/i)).toBeInTheDocument();
  expect(screen.getByText(/0 of 40 members joined/i)).toBeInTheDocument();
  const createCall = global.fetch.mock.calls.find(([url]) => url.endsWith("/create-session"));
  expect(JSON.parse(createCall[1].body)).toEqual({ mode: "members", memberCount: 40 });
});

test("joining a members-only session asks for a member code", async () => {
  const view = { key: "ABCD2345", mode: "members", locked: false, userCount: 1, votedCount: 0, currentPoll: null, hasVoted: false };
  global.fetch.mockImplementation((url, opts) => {
    if (url.endsWith("/join-session")) {
      const { code } = JSON.parse(opts.body);
      return code === "XYZ234"
        ? jsonResponse({ session: view, userId: "u1" })
        : jsonResponse({ error: "This session needs a member code", codeRequired: true }, 401);
    }
    return jsonResponse(view);
  });

  render(<App />);
  userEvent.type(screen.getByLabelText(/session key/i), "ABCD2345");
  userEvent.click(screen.getByRole("button", { name: /join session/i }));

  const codeInput = await screen.findByLabelText(/member code/i);
  expect(screen.getByRole("button", { name: /join session/i })).toBeDisabled();
  userEvent.type(codeInput, "xyz-234");
  expect(codeInput).toHaveValue("XYZ-234");
  userEvent.click(screen.getByRole("button", { name: /join session/i }));

  expect(await screen.findByText(/waiting for session to lock/i)).toBeInTheDocument();
});

test("csv cells are quoted and neutralise spreadsheet formulas", () => {
  expect(csvCell('Say "hi"')).toBe('"Say ""hi"""');
  expect(csvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
  expect(csvCell("-1")).toBe('"\'-1"');
  expect(csvCell(3)).toBe('"3"');
});
