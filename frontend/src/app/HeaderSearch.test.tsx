import { fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { renderAt, stubApi } from "@/features/security/testing";
import App from "@/app/App";

afterEach(() => vi.unstubAllGlobals());

const hit = (id: number, ticker: string, name: string, extra: object = {}) => ({
  security_id: id, ticker, matched_ticker: null, name, type: "common_stock", active: true, provisional: false, ...extra,
});

const stub = (results: (q: string) => unknown[]) => stubApi({ search: results });

const searchCalls = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls.filter(([u]) => String(u).startsWith("/api/market/securities?"));

async function findOptions() {
  return within(await screen.findByRole("listbox")).findAllByRole("option");
}

function renderApp() {
  renderAt(<App />, "/");
  return screen.getByRole("combobox", { name: /search securities/i });
}
const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

test("typing shows results tagged with Ticker, name, type, inactive and unverified", async () => {
  stub(() => [
    hit(1, "AAPL", "Apple Inc."),
    hit(2, "AAOLD", "Old Co", { active: false }),
    hit(3, "AANEW", "New Co", { provisional: true, type: "etf" }),
  ]);
  const box = renderApp();
  type(box, "AA");
  const options = await findOptions();
  expect(options).toHaveLength(3);
  expect(options[0].textContent).toMatch(/AAPL.*Apple Inc\..*common stock/);
  expect(options[0].textContent).not.toMatch(/inactive|unverified/);
  expect(options[1].textContent).toMatch(/inactive/);
  expect(options[2].textContent).toMatch(/unverified/);
  expect(options[2].textContent).toMatch(/etf/);
});

test("a historical Ticker match also shows the current Ticker", async () => {
  stub(() => [hit(7, "META", "Meta", { matched_ticker: "FB" })]);
  const box = renderApp();
  type(box, "FB");
  const option = (await findOptions())[0];
  expect(option.textContent).toMatch(/FB/);
  expect(option.textContent).toMatch(/META/);
});

test("requests are debounced rather than sent per keystroke", async () => {
  const fetchMock = stub(() => [hit(1, "AAPL", "Apple")]);
  const box = renderApp();
  type(box, "A");
  type(box, "AA");
  type(box, "AAP");
  await findOptions();
  const calls = searchCalls(fetchMock);
  expect(calls).toHaveLength(1);
  expect(calls[0][0]).toBe("/api/market/securities?q=AAP");
});

test("arrow keys move the highlight and Enter opens the highlighted result", async () => {
  stub(() => [hit(1, "AAPL", "Apple"), hit(7, "AAMT", "Meta")]);
  const box = renderApp();
  type(box, "AA");
  const options = await findOptions();
  expect(options[0].getAttribute("aria-selected")).toBe("true");
  fireEvent.keyDown(box, { key: "ArrowDown" });
  expect(within(screen.getByRole("listbox")).getAllByRole("option")[1].getAttribute("aria-selected")).toBe("true");
  expect(box.getAttribute("aria-activedescendant")).toBe(options[1].id);
  fireEvent.keyDown(box, { key: "Enter" });
  expect(await screen.findByRole("heading", { name: /META/ })).toBeTruthy();
});

test("Enter with exactly one exact Ticker match opens that Security", async () => {
  stub(() => [hit(7, "META", "Meta"), hit(1, "METAL", "Metal Co")]);
  const box = renderApp();
  type(box, "meta");
  await findOptions();
  fireEvent.keyDown(box, { key: "ArrowDown" }); // highlight moves off the exact match
  fireEvent.keyDown(box, { key: "Enter" });
  expect(await screen.findByRole("heading", { name: /META/ })).toBeTruthy();
});

test("Enter before results arrive opens nothing, and works once they do", async () => {
  stub(() => [hit(7, "META", "Meta")]);
  const box = renderApp();
  type(box, "meta");
  fireEvent.keyDown(box, { key: "Enter" }); // the debounce has not fired: no results yet
  expect(screen.queryByRole("heading", { name: /META/ })).toBeNull();
  expect(screen.queryByRole("listbox")).toBeNull();
  await findOptions();
  fireEvent.keyDown(box, { key: "Enter" });
  expect(await screen.findByRole("heading", { name: /META/ })).toBeTruthy();
});

test("Enter while the text has moved on from the shown results opens nothing", async () => {
  stub((q) => (q === "me" ? [hit(1, "ME", "Me Co")] : [hit(7, "META", "Meta")]));
  const box = renderApp();
  type(box, "me");
  await findOptions();
  type(box, "met"); // results for "me" are stale until the new term settles
  fireEvent.keyDown(box, { key: "Enter" });
  expect(screen.queryByRole("option", { name: /Me Co/ })).toBeNull();
  expect(screen.queryByRole("heading", { name: /^ME$/ })).toBeNull();
});

test("shows a no-matches message", async () => {
  stub(() => []);
  const box = renderApp();
  type(box, "zzz");
  expect(await screen.findByText(/no matches/i)).toBeTruthy();
  expect(within(screen.getByRole("listbox")).queryByRole("option")).toBeNull();
});

test("combobox semantics: expanded state follows the listbox", async () => {
  stub(() => [hit(1, "AAPL", "Apple")]);
  const box = renderApp();
  expect(box.getAttribute("aria-expanded")).toBe("false");
  type(box, "AA");
  await screen.findByRole("listbox");
  expect(box.getAttribute("aria-expanded")).toBe("true");
  expect(box.getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
  fireEvent.keyDown(box, { key: "Escape" });
  expect(screen.queryByRole("listbox")).toBeNull();
});
