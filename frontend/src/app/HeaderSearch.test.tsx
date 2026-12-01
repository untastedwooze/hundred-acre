import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "@/app/App";
import { AppProviders } from "@/kit/testing";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const hit = (id: number, ticker: string, name: string, extra: object = {}) => ({
  security_id: id, ticker, matched_ticker: null, name, type: "common_stock", active: true, provisional: false, ...extra,
});

function stub(results: (q: string) => unknown[]) {
  const fetchMock = vi.fn((url: string) => {
    if (url.startsWith("/api/market/securities?"))
      return Promise.resolve(json(results(new URL(url, "http://x").searchParams.get("q") ?? "")));
    if (url.includes("/daily-bars")) return Promise.resolve(json({ bars: [], gaps: [] }));
    if (url.endsWith("/corporate-actions")) return Promise.resolve(json([]));
    if (url.startsWith("/api/market/securities/"))
      return Promise.resolve(json({ security_id: 7, ticker: "META", name: "Meta", type: "common_stock", issuer: null, active: true, provisional: false, ticker_history: [], delisting: null }));
    return Promise.resolve(json({ dollars: "1", unpriced_messages: 0 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const searchCalls = (fetchMock: ReturnType<typeof stub>) =>
  fetchMock.mock.calls.filter(([u]) => String(u).startsWith("/api/market/securities?"));

async function findOptions() {
  return within(await screen.findByRole("listbox")).findAllByRole("option");
}

function renderApp() {
  render(<AppProviders><App /></AppProviders>);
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
