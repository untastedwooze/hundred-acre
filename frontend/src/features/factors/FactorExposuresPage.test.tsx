import { fireEvent, render, screen, within } from "@testing-library/react";
import { AppProviders } from "@/kit/testing";
import { afterEach, expect, test, vi } from "vitest";
import App from "@/app/App";
import { useLocation, useNavigate } from "react-router-dom";
import FactorExposuresPage from "./FactorExposuresPage";

afterEach(() => vi.unstubAllGlobals());

const ok = (body: unknown) => ({ ok: true, json: async () => body });
const vintage = { vintage: "2026-11-01-abc", imported_at: "2026-11-01T00:00:00+00:00", through_date: "2026-10-15" };
const ATTRIBUTION = "Attribution text served by the API.";

function point(end: string, alpha: number, factors: string[]) {
  return {
    window_start: "2026-01-01", window_end: end, n_obs: 60, alpha, t_alpha: 1, r_squared: 0.9,
    betas: factors.map((f, i) => ({ factor: f, value: 1 + i, t: 2 })),
  };
}
const FF6 = ["Mkt-RF", "SMB", "HML", "RMW", "CMA", "UMD"];
function exposures(model: string, factors: string[]) {
  return {
    ticker: "AAA", model, vintage, attribution: ATTRIBUTION, empty_reason: null, message: null,
    series: [point("2026-08-31", 0.0001, factors), point("2026-09-30", 0.0003, factors)],
  };
}

function stub(responder: (url: string) => unknown) {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve(
      url.startsWith("/api/market/factors/exposures")
        ? ok(responder(url))
        : url.startsWith("/api/spend/surfaces/")
          ? ok({ github_available: true, surface: "factor-exposures", feature: { issue: 39, title: "Factor Exposures", state: "open", dollars: "12.5" } })
          : ok({ dollars: "1", unpriced_messages: 0 }),
    ),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const renderPage = () => render(<AppProviders><FactorExposuresPage /></AppProviders>);

function search(ticker: string) {
  fireEvent.change(screen.getByLabelText(/ticker/i), { target: { value: ticker } });
  fireEvent.click(screen.getByRole("button", { name: /show/i }));
}

test("charts each coefficient, alpha and R-squared for the chosen Ticker", async () => {
  const fetchMock = stub(() => exposures("ff6", FF6));
  renderPage();
  search("AAA");
  for (const f of [...FF6, "Alpha", "R²"]) {
    expect(await screen.findByRole("img", { name: new RegExp(`^${f} over time`) })).toBeTruthy();
  }
  expect(fetchMock).toHaveBeenCalledWith("/api/market/factors/exposures?ticker=AAA&model=ff6");
});

test("shows the vintage, through-date and French attribution", async () => {
  stub(() => exposures("ff6", FF6));
  renderPage();
  search("AAA");
  expect(await screen.findByText(ATTRIBUTION)).toBeTruthy();
  expect(await screen.findByText(/vintage 2026-11-01-abc, through 2026-10-15/i)).toBeTruthy();
});

test("the model switch changes the series shown", async () => {
  const fetchMock = stub((url) => (url.includes("model=capm") ? exposures("capm", ["Mkt-RF"]) : exposures("ff6", FF6)));
  renderPage();
  search("AAA");
  await screen.findByRole("img", { name: /^UMD over time/ });
  fireEvent.click(screen.getByRole("radio", { name: "CAPM" }));
  await vi.waitFor(() => expect(screen.queryByRole("img", { name: /^UMD over time/ })).toBeNull());
  expect(await screen.findByRole("img", { name: /^Mkt-RF over time/ })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/market/factors/exposures?ticker=AAA&model=capm");
});

test("explains why there are no exposures", async () => {
  stub(() => ({
    ticker: "NEW", model: "ff6", vintage, attribution: ATTRIBUTION, series: [],
    empty_reason: "no_exposures", message: "No FF6 exposures for NEW: too little history.",
  }));
  renderPage();
  search("NEW");
  expect(await screen.findByText(/too little history/)).toBeTruthy();
  expect(screen.queryByRole("img")).toBeNull();
});

test("hovering a rolling chart shows a tooltip with that window's values", async () => {
  stub(() => exposures("ff6", FF6));
  renderPage();
  search("AAA");
  const alpha = await screen.findByRole("img", { name: /^Alpha over time/ });
  fireEvent.mouseMove(alpha.parentElement!, { clientX: 1000, clientY: 10 });
  expect(within(alpha.parentElement!).getByRole("tooltip").textContent).toContain("0.03%");
});

test("the rolling charts are linked: hovering one shows the crosshair on the others", async () => {
  stub(() => exposures("ff6", FF6));
  renderPage();
  search("AAA");
  const alpha = await screen.findByRole("img", { name: /^Alpha over time/ });
  const rsq = await screen.findByRole("img", { name: /^R² over time/ });
  fireEvent.mouseMove(alpha.parentElement!, { clientX: 1000, clientY: 10 });
  expect(rsq.parentElement!.querySelector("[data-crosshair]")).not.toBeNull();
});

test("a coefficient chart's tooltip uses plain numbers", async () => {
  stub(() => exposures("ff6", FF6));
  renderPage();
  search("AAA");
  const smb = await screen.findByRole("img", { name: /^SMB over time/ });
  fireEvent.mouseMove(smb.parentElement!, { clientX: 1000, clientY: 10 });
  expect(within(smb.parentElement!).getByRole("tooltip").textContent).toContain("SMB: 2.00");
});

test("says so when the request fails", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
  renderPage();
  search("AAA");
  expect(await screen.findByText(/could not load factor exposures/i)).toBeTruthy();
});

test("shows the Spend badge for the factor-exposures surface", async () => {
  const fetchMock = stub(() => exposures("ff6", FF6));
  renderPage();
  expect(await screen.findByRole("link", { name: /built for \$12\.50/i })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/spend/surfaces/factor-exposures");
});

test("shows the latest window's exposures as a diverging chart", async () => {
  stub(() => exposures("ff6", FF6));
  renderPage();
  search("AAA");
  const chart = await screen.findByRole("img", { name: /latest factor exposures/i });
  expect(chart.querySelectorAll("[data-bar]")).toHaveLength(6);
  expect(screen.getByText(/window ending 2026-09-30/i)).toBeTruthy();
  expect(screen.getByText("+6.00")).toBeTruthy(); // UMD beta of the latest window
});

test("the latest exposures follow the model switch", async () => {
  stub((url) => (url.includes("model=capm") ? exposures("capm", ["Mkt-RF"]) : exposures("ff6", FF6)));
  renderPage();
  search("AAA");
  const chart = await screen.findByRole("img", { name: /latest factor exposures/i });
  expect(chart.querySelectorAll("[data-bar]")).toHaveLength(6);
  fireEvent.click(screen.getByRole("radio", { name: "CAPM" }));
  await vi.waitFor(() =>
    expect(screen.getByRole("img", { name: /latest factor exposures/i }).querySelectorAll("[data-bar]")).toHaveLength(1),
  );
});

test("no latest exposures chart when there are no exposures", async () => {
  stub(() => ({ ticker: "NEW", model: "ff6", vintage, attribution: ATTRIBUTION, series: [], empty_reason: "no_exposures", message: "None." }));
  renderPage();
  search("NEW");
  await screen.findByText("None.");
  expect(screen.queryByRole("img", { name: /latest factor exposures/i })).toBeNull();
});

function LocationProbe() {
  return <span data-testid="search">{useLocation().search}</span>;
}

test("/factors?ticker=AAA loads AAA's exposures on arrival", async () => {
  const fetchMock = stub(() => exposures("ff6", FF6));
  render(<AppProviders initialEntries={["/factors?ticker=AAA"]}><App /></AppProviders>);
  expect(await screen.findByRole("img", { name: /^UMD over time/ })).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/market/factors/exposures?ticker=AAA&model=ff6");
});

test("entering a different Ticker updates the ticker query parameter", async () => {
  const fetchMock = stub(() => exposures("ff6", FF6));
  render(<AppProviders initialEntries={["/factors?ticker=AAA"]}><App /><LocationProbe /></AppProviders>);
  await screen.findByRole("img", { name: /^UMD over time/ });
  search("bbb");
  await vi.waitFor(() => expect(screen.getByTestId("search").textContent).toBe("?ticker=BBB"));
  expect(fetchMock).toHaveBeenCalledWith("/api/market/factors/exposures?ticker=BBB&model=ff6");
});

function BackButton() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>back</button>;
}

test("the Ticker input follows the ticker parameter when history moves back", async () => {
  const fetchMock = stub(() => exposures("ff6", FF6));
  render(<AppProviders initialEntries={["/factors?ticker=AAA"]}><App /><BackButton /></AppProviders>);
  await screen.findByRole("img", { name: /^UMD over time/ });
  search("bbb");
  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/market/factors/exposures?ticker=BBB&model=ff6"));
  fireEvent.click(screen.getByRole("button", { name: "back" }));
  await vi.waitFor(() => expect((screen.getByLabelText(/ticker/i) as HTMLInputElement).value).toBe("AAA"));
});

test("/factors with no parameter makes no exposures request", async () => {
  const fetchMock = stub(() => exposures("ff6", FF6));
  render(<AppProviders initialEntries={["/factors"]}><App /></AppProviders>);
  await screen.findByRole("heading", { name: "Factor Exposures" });
  expect(fetchMock.mock.calls.some(([u]) => String(u).startsWith("/api/market/factors/exposures"))).toBe(false);
});

test("is routed at /factors and linked from the Header", async () => {
  stub(() => exposures("ff6", FF6));
  render(<AppProviders initialEntries={["/factors"]}><App /></AppProviders>);
  expect(await screen.findByRole("heading", { name: /factor exposures/i })).toBeTruthy();
  expect(screen.getByRole("link", { name: /factor exposures/i, description: "" }).getAttribute("href")).toBe("/factors");
});
