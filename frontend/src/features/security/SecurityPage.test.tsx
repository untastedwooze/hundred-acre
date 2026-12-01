import { screen, within } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { cashDelisting, failure, renderAt, securityDetail, stubApi } from "./testing";
import App from "@/app/App";

afterEach(() => vi.unstubAllGlobals());

const detail = {
  ...securityDetail,
  issuer: "Meta Platforms Inc",
  ticker_history: [{ ticker: "FB", start: "2012-05-18" }, { ticker: "META", start: "2022-06-09" }],
};
const delisted = (delisting: object) => ({ ...detail, active: false, delisting: { ...cashDelisting, ...delisting } });

test("the header shows the Security's Ticker, name, type, Issuer and status", async () => {
  const fetchMock = stubApi({ detail });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByRole("heading", { name: /META/ })).toBeTruthy();
  expect(screen.getByText(/Meta Platforms$/)).toBeTruthy();
  expect(screen.getByText(/common stock/i)).toBeTruthy();
  expect(screen.getByText(/Meta Platforms Inc/)).toBeTruthy();
  expect(screen.getByText(/active/i)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/market/securities/7");
});

test("a Security that stopped trading with no Delisting recorded is Inactive, not Delisted", async () => {
  stubApi({ detail: { ...detail, active: false } });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/inactive/i)).toBeTruthy();
  expect(screen.queryByText(/delisted/i)).toBeNull();
});

test("a recorded Delisting makes the Security Delisted even if the API calls it active", async () => {
  stubApi({ detail: { ...detail, active: true, delisting: cashDelisting } });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/Delisted 2026-11-03/)).toBeTruthy();
  expect(screen.getByText(/Meta Platforms Inc · Delisted/)).toBeTruthy();
  expect(screen.queryByText(/· Active/)).toBeNull();
});

test("links to the Security's Factor Exposures by its current Ticker", async () => {
  stubApi({ detail });
  renderAt(<App />, "/securities/7");
  const link = within(await screen.findByRole("heading", { name: /META/ }).then((h) => h.parentElement!)).getByRole("link", { name: /factor exposures/i });
  expect(link.getAttribute("href")).toBe("/factors?ticker=META");
});

test("an unknown id is a plain not-found page", async () => {
  stubApi({ detail: failure(404) });
  renderAt(<App />, "/securities/999");
  expect(await screen.findByRole("heading", { name: /not found/i })).toBeTruthy();
});

test("a failing request shows an error rather than a blank page", async () => {
  stubApi({ detail: failure(500) });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/unavailable/i)).toBeTruthy();
});

test("carries the SpendBadge for the security surface", async () => {
  const fetchMock = stubApi({ detail });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/built for/i)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/spend/surfaces/security");
});

test("the header shows the Ticker History with dates", async () => {
  stubApi({ detail });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/Ticker History/)).toBeTruthy();
  expect(screen.getByText(/FB/, { selector: "li *, li" })).toBeTruthy();
  expect(screen.getByText(/2012-05-18/)).toBeTruthy();
  expect(screen.getByText(/2022-06-09/)).toBeTruthy();
});

test("a Delisted Security shows its Delisting day and cash outcome as money", async () => {
  stubApi({ detail: delisted({}) });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/Delisted 2026-11-03/)).toBeTruthy();
  expect(screen.getByText(/\$94\.50 per share/)).toBeTruthy();
  expect(screen.queryByText(/assumed/i)).toBeNull();
});

test("an assumed Delisting outcome is marked assumed", async () => {
  stubApi({ detail: delisted({ assumed: true }) });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/assumed/i)).toBeTruthy();
});

test("a conversion outcome links to the target Security's page", async () => {
  stubApi({ detail: delisted({ outcome: "conversion", cash_per_share: null, target_security_id: 9, target_ticker: "XOM", ratio: 2.3234 }) });
  renderAt(<App />, "/securities/7");
  const link = await screen.findByRole("link", { name: "XOM" });
  expect(link.getAttribute("href")).toBe("/securities/9");
  expect(screen.getByText(/2\.3234/)).toBeTruthy();
});

test("a worthless outcome says so", async () => {
  stubApi({ detail: delisted({ outcome: "worthless", cash_per_share: null }) });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByText(/worthless/i)).toBeTruthy();
});

test("a Provisional Security shows the unverified banner", async () => {
  stubApi({ detail: { ...detail, provisional: true } });
  renderAt(<App />, "/securities/7");
  expect(await screen.findByRole("note")).toBeTruthy();
  expect(screen.getByText(/not yet been matched to a Reference Record/)).toBeTruthy();
});
