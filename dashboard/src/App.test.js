import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App, { csvCell } from "./App";

beforeEach(() => sessionStorage.clear());

test("renders the home screen", () => {
  render(<App />);
  expect(screen.getByRole("button", { name: /create a new session/i })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /join session/i })).toBeDisabled();
});

test("session key input only accepts 6 digits", () => {
  render(<App />);
  const input = screen.getByLabelText(/session key/i);
  userEvent.type(input, "12ab34567");
  expect(input).toHaveValue("123456");
  expect(screen.getByRole("button", { name: /join session/i })).toBeEnabled();
});

test("csv cells are quoted and neutralise spreadsheet formulas", () => {
  expect(csvCell('Say "hi"')).toBe('"Say ""hi"""');
  expect(csvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
  expect(csvCell("-1")).toBe('"\'-1"');
  expect(csvCell(3)).toBe('"3"');
});
