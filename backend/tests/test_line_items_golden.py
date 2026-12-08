"""Golden-Filing tests (#146): the real v1 Rule Version, built over the real stored rows of five hand-picked 10-Ks, compared with
values copied by hand from those 10-Ks' financial statements (SEC EDGAR). These are the only tests that read the real Rule
Version files (`line_items.rules.RULES_DIR`).

`fixtures/line_items_golden.json` holds, per Filing, its stored `sub` row and the stored `num` and `pre` rows whose tags are
candidates of some v1 rule (plus `CommonStockSharesOutstanding`), as they sit in the lake, written back in SEC's column format.
Rows with segments other than a ClassOfStock member, and co-registrant rows, are left out to keep the files small.

Expected values below are in the units each 10-K prints (millions, thousands), scaled to USD / shares. A Line Item that a Filing
does not report as v1 sees it is listed under `ABSENT`; those are the known gaps, so a rule change that fills one shows up here.
"""

import json
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

import pytest

from hundred_acre.market.fundamentals import FakeFundamentalsSource, Quarter, import_fundamentals
from hundred_acre.market.fundamentals.line_items import build_line_items, read_line_items
from hundred_acre.market.fundamentals.line_items.rules import RULES_DIR
from hundred_acre.market.trading_calendar import generate_calendar

FIXTURE = Path(__file__).parent / "fixtures" / "line_items_golden.json"
AS_OF = date(2024, 3, 15)  # a trading day after every Filing below was accepted
M, K = Decimal(10) ** 6, Decimal(10) ** 3

# issuer -> (CIK, accession number, period end, {line item: (value, tag)}, Line Items v1 does not get from this Filing)
GOLDEN = {
    # Apple 10-K for the year ended September 30, 2023 (statements in millions; shares in thousands on the balance sheet).
    "Apple": ("0000320193", "0000320193-23-000106", date(2023, 9, 30), {
        "total_assets": (352_583 * M, "Assets"),
        "total_liabilities": (290_437 * M, "Liabilities"),
        "stockholders_equity": (62_146 * M, "StockholdersEquity"),
        "common_equity": (62_146 * M, "StockholdersEquity"),
        "revenue": (383_285 * M, "RevenueFromContractWithCustomerExcludingAssessedTax"),
        "cost_of_goods_sold": (214_137 * M, "CostOfGoodsAndServicesSold"),
        "sga": (24_932 * M, "SellingGeneralAndAdministrativeExpense"),
        "shares_outstanding": (15_550_061 * K, "CommonStockSharesOutstanding"),
    }, {"preferred_stock", "deferred_taxes_and_itc", "interest_expense"}),  # interest expense is only in a note, not on the statement
    # JPMorgan Chase 10-K for 2023 (millions).
    "JPMorgan": ("0000019617", "0000019617-24-000225", date(2023, 12, 31), {
        "total_assets": (3_875_393 * M, "Assets"),
        "total_liabilities": (3_547_515 * M, "Liabilities"),
        "stockholders_equity": (327_878 * M, "StockholdersEquity"),
        "common_equity": (327_878 * M, "StockholdersEquity"),  # v1 common equity still includes preferred stock
        "preferred_stock": (27_404 * M, "PreferredStockIncludingAdditionalPaidInCapitalNetOfDiscount"),
        "revenue": (158_104 * M, "RevenuesNetOfInterestExpense"),  # total net revenue
        "interest_expense": (81_321 * M, "InterestExpense"),
    }, {"deferred_taxes_and_itc", "cost_of_goods_sold", "sga", "shares_outstanding"}),  # a bank: no COGS or SG&A lines, no shares outstanding on the balance sheet
    # Exxon Mobil 10-K for 2023 (millions; shares: 8,019 issued less 4,048 treasury).
    "Exxon": ("0000034088", "0000034088-24-000018", date(2023, 12, 31), {
        "total_assets": (376_317 * M, "Assets"),
        "total_liabilities": (163_779 * M, "Liabilities"),
        "stockholders_equity": (204_802 * M, "StockholdersEquity"),  # ExxonMobil share of equity
        "common_equity": (204_802 * M, "StockholdersEquity"),
        "deferred_taxes_and_itc": (24_452 * M, "DeferredIncomeTaxLiabilitiesNet"),
        "revenue": (344_582 * M, "Revenues"),  # total revenues
        "sga": (9_919 * M, "SellingGeneralAndAdministrativeExpense"),
        "interest_expense": (849 * M, "InterestExpense"),
        "shares_outstanding": (3_971 * M, "CommonStockSharesOutstanding"),
    }, {"preferred_stock", "cost_of_goods_sold"}),  # no COGS line: "crude oil and product purchases" is not a rule tag
    # Realty Income (a REIT) 10-K for 2023 (thousands).
    "RealtyIncome": ("0000726728", "0000726728-24-000047", date(2023, 12, 31), {
        "total_assets": (57_779_357 * K, "Assets"),
        "total_liabilities": (24_672_388 * K, "Liabilities"),
        "stockholders_equity": (32_941_467 * K, "StockholdersEquity"),
        "common_equity": (32_941_467 * K, "StockholdersEquity"),
        "revenue": (4_078_993 * K, "Revenues"),
        "interest_expense": (730_423 * K, "InterestExpense"),
        "shares_outstanding": (752_460 * K, "CommonStockSharesOutstanding"),
    }, {"preferred_stock", "deferred_taxes_and_itc", "cost_of_goods_sold", "sga"}),  # only "general and administrative" is reported
    # Alphabet (dual-class: Class A, B and C stock) 10-K for 2023 (millions; 12,460 million shares = 5,899 + 870 + 5,691).
    "Alphabet": ("0001652044", "0001652044-24-000022", date(2023, 12, 31), {
        "total_assets": (402_392 * M, "Assets"),
        "total_liabilities": (119_013 * M, "Liabilities"),
        "stockholders_equity": (283_379 * M, "StockholdersEquity"),
        "common_equity": (283_379 * M, "StockholdersEquity"),
        "deferred_taxes_and_itc": (485 * M, "DeferredIncomeTaxLiabilitiesNet"),  # non-current deferred income taxes (liability)
        "revenue": (307_394 * M, "RevenueFromContractWithCustomerExcludingAssessedTax"),
        "cost_of_goods_sold": (133_332 * M, "CostOfRevenue"),
        "shares_outstanding": (12_460 * M, "CommonStockSharesOutstanding"),
    }, {"preferred_stock", "sga"}),  # sales and marketing and general and administrative are separate lines
}


@pytest.fixture(scope="module")
def golden_filings():
    return json.loads(FIXTURE.read_text())


@pytest.fixture
def built(lake, market_engine, golden_filings):
    generate_calendar(market_engine, date(2023, 10, 1), date(2024, 4, 30))
    source = FakeFundamentalsSource()
    by_quarter = {}
    for f in golden_filings:
        by_quarter.setdefault(f["quarter"], []).append(f)
    for quarter, filings in by_quarter.items():
        source.add_quarter(Quarter.parse(quarter), filings=[f["sub"] for f in filings],
                           values=[n for f in filings for n in f["num"]], presentation=[p for f in filings for p in f["pre"]])
    import_fundamentals(lake, source)
    build_line_items(lake, RULES_DIR)
    return lake, market_engine


@pytest.mark.parametrize("issuer", GOLDEN)
def test_real_v1_gives_the_values_printed_in_the_10k(built, issuer):
    lake, engine = built
    cik, adsh, period_end, expected, _ = GOLDEN[issuer]

    out = read_line_items(lake, engine, [cik], list(_all_line_items()), AS_OF, "v1")
    own = out.filter((out["adsh"] == adsh) & (out["period_end"] == period_end))

    assert {r["line_item"]: (r["value"], r["tag"]) for r in own.iter_rows(named=True)} == expected


@pytest.mark.parametrize("issuer", GOLDEN)
def test_each_golden_filing_reports_only_what_the_10k_prints_as_its_own_period(built, issuer):
    lake, engine = built
    cik, adsh, period_end, expected, absent = GOLDEN[issuer]

    out = read_line_items(lake, engine, [cik], sorted(absent), AS_OF, "v1")

    assert out.filter((out["adsh"] == adsh) & (out["period_end"] == period_end)).height == 0


def test_v1_covers_all_eleven_line_items():
    from hundred_acre.market.fundamentals.line_items.rules import load_rule_versions

    v1 = next(v for v in load_rule_versions(RULES_DIR) if v.name == "v1")

    assert {r.name for r in v1.rules} == _all_line_items()


def _all_line_items():
    return {"total_assets", "total_liabilities", "stockholders_equity", "common_equity", "preferred_stock",
            "deferred_taxes_and_itc", "revenue", "cost_of_goods_sold", "sga", "interest_expense", "shares_outstanding"}
