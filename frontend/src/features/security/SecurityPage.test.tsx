import { render, screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import App from "@/app/App";
import { AppProviders } from "@/kit/testing";

afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const detail = {
  security_id: 7, ticker: "META", name: "Meta Platforms", type: "common_stock", issuer: "Meta Platforms Inc",
  active: true, provisional: false,
};

function stub(security: { status: number; body?: unknown }) {
  const fetchMock = vi.fn((url: string) => {
    if (url.includes("/daily-bars")) return Promise.resolve(json({ bars: [], gaps: [] }))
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
