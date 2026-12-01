import { render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "@/app/App";
import { AppProviders } from "@/kit/testing";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const detail = {
  security_id: 7, ticker: "META", name: "Meta Platforms", type: "common_stock", issuer: "Meta Platforms Inc",
  active: true, provisional: false,
  ticker_history: [{ ticker: "FB", start: "2012-05-18" }, { ticker: "META", start: "2022-06-09" }], delisting: null,
};
const delisting = { day: "2026-11-03", outcome: "cash", cash_per_share: 94.5, target_security_id: null, target_ticker: null, ratio: null, assumed: false };

function stub(security: { status: number; body?: unknown }) {
  const fetchMock = vi.fn((url: string) => {
    if (url.includes("/daily-bars")) return Promise.resolve(json({ bars: [], gaps: [] }))
    if (url.endsWith("/corporate-actions")) return Promise.resolve(json([]));
    if (url.startsWith("/api/market/securities/"))
      return Promise.resolve(security.status === 200 ? json(security.body) : { ok: false, status: security.status, json: async () => ({}) });
    if (url.startsWith("/api/spend/surfaces/"))
      return Promise.resolve(json({ github_available: true, surface: "security", feature: { issue: 116, title: "Security page", state: "open", dollars: "3.5" } }));
    return Promise.resolve(json({ dollars: "1", unpriced_messages: 0 }));
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const renderAt = (path: string) => render(<AppProviders initialEntries={[path]}><App /></AppProviders>);

test("the header shows the Security's Ticker, name, type, Issuer and status", async () => {
  const fetchMock = stub({ status: 200, body: detail });
  renderAt("/securities/7");
  expect(await screen.findByRole("heading", { name: /META/ })).toBeTruthy();
  expect(screen.getByText(/Meta Platforms$/)).toBeTruthy();
  expect(screen.getByText(/common stock/i)).toBeTruthy();
  expect(screen.getByText(/Meta Platforms Inc/)).toBeTruthy();
  expect(screen.getByText(/active/i)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/market/securities/7");
});

test("an inactive Security is labelled Delisted", async () => {
  stub({ status: 200, body: { ...detail, active: false } });
  renderAt("/securities/7");
  expect(await screen.findByText(/delisted/i)).toBeTruthy();
});

test("links to the Security's Factor Exposures by its current Ticker", async () => {
  stub({ status: 200, body: detail });
  renderAt("/securities/7");
  const link = within(await screen.findByRole("heading", { name: /META/ }).then((h) => h.parentElement!)).getByRole("link", { name: /factor exposures/i });
  expect(link.getAttribute("href")).toBe("/factors?ticker=META");
});

test("an unknown id is a plain not-found page", async () => {
  stub({ status: 404 });
  renderAt("/securities/999");
  expect(await screen.findByRole("heading", { name: /not found/i })).toBeTruthy();
});

test("a failing request shows an error rather than a blank page", async () => {
  stub({ status: 500 });
  renderAt("/securities/7");
  expect(await screen.findByText(/unavailable/i)).toBeTruthy();
});

test("carries the SpendBadge for the security surface", async () => {
  const fetchMock = stub({ status: 200, body: detail });
  renderAt("/securities/7");
  expect(await screen.findByText(/built for/i)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/spend/surfaces/security");
});

test("the header shows the Ticker History with dates", async () => {
  stub({ status: 200, body: detail });
  renderAt("/securities/7");
  expect(await screen.findByText(/Ticker History/)).toBeTruthy();
  expect(screen.getByText(/FB/, { selector: "li *, li" })).toBeTruthy();
  expect(screen.getByText(/2012-05-18/)).toBeTruthy();
  expect(screen.getByText(/2022-06-09/)).toBeTruthy();
});

test("a Delisted Security shows its Delisting day and cash outcome", async () => {
  stub({ status: 200, body: { ...detail, active: false, delisting } });
  renderAt("/securities/7");
  expect(await screen.findByText(/Delisted 2026-11-03/)).toBeTruthy();
  expect(screen.getByText(/94\.5 per share/)).toBeTruthy();
  expect(screen.queryByText(/assumed/i)).toBeNull();
});

test("an assumed Delisting outcome is marked assumed", async () => {
  stub({ status: 200, body: { ...detail, active: false, delisting: { ...delisting, assumed: true } } });
  renderAt("/securities/7");
  expect(await screen.findByText(/assumed/i)).toBeTruthy();
});

test("a conversion outcome links to the target Security's page", async () => {
  stub({ status: 200, body: { ...detail, active: false, delisting: { ...delisting, outcome: "conversion", cash_per_share: null, target_security_id: 9, target_ticker: "XOM", ratio: 2.3234 } } });
  renderAt("/securities/7");
  const link = await screen.findByRole("link", { name: "XOM" });
  expect(link.getAttribute("href")).toBe("/securities/9");
  expect(screen.getByText(/2\.3234/)).toBeTruthy();
});

test("a worthless outcome says so", async () => {
  stub({ status: 200, body: { ...detail, active: false, delisting: { ...delisting, outcome: "worthless", cash_per_share: null } } });
  renderAt("/securities/7");
  expect(await screen.findByText(/worthless/i)).toBeTruthy();
});

test("a Provisional Security shows the unverified banner", async () => {
  stub({ status: 200, body: { ...detail, provisional: true } });
  renderAt("/securities/7");
  expect(await screen.findByRole("note")).toBeTruthy();
  expect(screen.getByText(/not yet been matched to a Reference Record/)).toBeTruthy();
});
