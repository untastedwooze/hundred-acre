import { screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { failure, renderAt, stubApi } from "./testing";
import App from "@/app/App";

afterEach(() => vi.unstubAllGlobals());

test("splits read as N-for-M, dividends show amount and type, newest first", async () => {
  stubApi({
    actions: [
      { kind: "dividend", date: "2026-11-05", cash_amount: 0.5, dividend_type: "CD" },
      { kind: "split", date: "2026-11-04", split_from: 1, split_to: 4 },
      { kind: "split", date: "2026-11-03", split_from: 10, split_to: 1 },
    ],
  });
  renderAt(<App />, "/securities/7");
  const table = await screen.findByRole("table", { name: /corporate actions/i });
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows).toHaveLength(3);
  expect(rows[0].textContent).toMatch(/Nov 5, 2026.*Dividend.*\$0\.50.*regular/);
  expect(rows[1].textContent).toMatch(/Nov 4, 2026.*Split.*4-for-1/);
  expect(rows[2].textContent).toMatch(/1-for-10/);
});

test("an unrecognised dividend type is shown as given", async () => {
  stubApi({ actions: [{ kind: "dividend", date: "2026-11-05", cash_amount: 0.5, dividend_type: "XX" }] });
  renderAt(<App />, "/securities/7");
  expect((await screen.findByRole("table", { name: /corporate actions/i })).textContent).toMatch(/\$0\.50 \(XX\)/);
});

test("two dividends of the same amount on one day are both listed", async () => {
  stubApi({
    actions: [
      { kind: "dividend", date: "2026-11-05", cash_amount: 0.5, dividend_type: "CD" },
      { kind: "dividend", date: "2026-11-05", cash_amount: 0.5, dividend_type: "SC" },
    ],
  });
  renderAt(<App />, "/securities/7");
  const table = await screen.findByRole("table", { name: /corporate actions/i });
  const rows = within(table).getAllByRole("row").slice(1);
  expect(rows).toHaveLength(2);
  expect(rows[0].textContent).toMatch(/regular/);
  expect(rows[1].textContent).toMatch(/special/);
});

test("a spinoff links to the other Security from either side", async () => {
  stubApi({
    actions: [
      { kind: "spinoff", date: "2026-11-04", other_security_id: 9, other_ticker: "KID", ratio: 0.25, role: "parent" },
      { kind: "spinoff", date: "2026-10-04", other_security_id: 3, other_ticker: "MOM", ratio: 0.5, role: "child" },
    ],
  });
  renderAt(<App />, "/securities/7");
  const kid = await screen.findByRole("link", { name: "KID" });
  expect(kid.getAttribute("href")).toBe("/securities/9");
  expect(screen.getByRole("link", { name: "MOM" }).getAttribute("href")).toBe("/securities/3");
  expect(kid.parentElement?.textContent).toMatch(/^Spun off KID/);
  expect(screen.getByRole("link", { name: "MOM" }).parentElement?.textContent).toMatch(/^Spun off from MOM/);
});

test("the Delisting appears as a row, with an assumed outcome marked and a conversion linked", async () => {
  stubApi({
    actions: [
      { kind: "delisting", date: "2026-11-03", outcome: "conversion", cash_per_share: null, target_security_id: 2, target_ticker: "NEW", ratio: 2, assumed: false },
      { kind: "delisting", date: "2026-11-02", outcome: "cash", cash_per_share: 94.5, target_security_id: null, target_ticker: null, ratio: null, assumed: true },
    ],
  });
  renderAt(<App />, "/securities/7");
  expect((await screen.findByRole("link", { name: "NEW" })).getAttribute("href")).toBe("/securities/2");
  expect(screen.getAllByText(/delisting/i).length).toBeGreaterThan(0);
  expect(screen.getByText(/\$94\.50.*assumed/i)).toBeTruthy();
});

test("a Security with none shows an empty state", async () => {
  stubApi({ actions: [] });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/no corporate actions/i)).toBeTruthy();
});

test("a failing request shows its own error and leaves the header up", async () => {
  stubApi({ actions: failure(500) });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/corporate actions unavailable/i)).toBeTruthy();
  expect(screen.getByRole("heading", { name: /META/ })).toBeTruthy();
});
