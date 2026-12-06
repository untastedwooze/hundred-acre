from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from hundred_acre.market.fundamentals import FakeFundamentalsSource, Quarter, import_fundamentals, read_reported_values
from hundred_acre.market.trading_calendar import generate_calendar

Q = Quarter(2026, 4)


@pytest.fixture(autouse=True)
def calendar(market_engine):
    generate_calendar(market_engine, date(2026, 11, 1), date(2026, 12, 31))


def filing(adsh, accepted, cik="320193", form="10-K", **kw):
    return {"adsh": adsh, "cik": cik, "form": form, "period": "20251231", "fy": "2025", "fp": "FY",
            "filed": accepted[:10].replace("-", ""), "accepted": accepted, "prevrpt": "0", "detail": "1", **kw}


def value(adsh, v="100", tag="Assets", **kw):
    return {"adsh": adsh, "tag": tag, "version": "us-gaap/2025", "ddate": "20251231", "qtrs": "0", "uom": "USD",
            "segments": "", "coreg": "", "value": v, **kw}


def load(lake, filings, values):
    source = FakeFundamentalsSource()
    source.add_quarter(Q, filings=filings, values=values)
    import_fundamentals(lake, source)


def read(lake, engine, day, tags=("Assets",), ciks=("320193",)):
    return read_reported_values(lake, engine, list(ciks), list(tags), day)


def values_on(lake, engine, day, **kw):
    return read(lake, engine, day, **kw)["value"].to_list()


def test_amendment_replaces_original_only_once_known(lake, market_engine):
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-30 10:00:00", form="10-K/A")],
         [value("A-1", "100"), value("A-2", "110")])

    assert values_on(lake, market_engine, date(2026, 11, 30)) == [Decimal("100")]
    after = read(lake, market_engine, date(2026, 12, 1))
    assert after.height == 1
    row = after.row(0, named=True)
    assert row["value"] == Decimal("110")
    assert (row["adsh"], row["form"], row["fiscal_year"], row["fiscal_period"], row["filing_date"]) == (
        "A-2", "10-K/A", 2025, "FY", date(2026, 11, 30))
    assert row["accepted_at"] == datetime(2026, 11, 30, 15, 0, tzinfo=timezone.utc)


def test_restated_comparative_in_next_years_filing(lake, market_engine):
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-12-08 10:00:00", fy="2026", form="10-Q")],
         [value("A-1", "100"), value("A-2", "90")])

    assert values_on(lake, market_engine, date(2026, 12, 8)) == [Decimal("100")]
    assert values_on(lake, market_engine, date(2026, 12, 9)) == [Decimal("90")]


@pytest.mark.parametrize("accepted, known_day", [
    ("2026-11-20 09:29:00", date(2026, 11, 20)),  # a minute before the open
    ("2026-11-20 09:30:00", date(2026, 11, 23)),  # at the open: not before it
    ("2026-11-20 09:31:00", date(2026, 11, 23)),  # a minute after, across the weekend
    ("2026-11-20 18:00:00", date(2026, 11, 23)),  # after hours Friday
    ("2026-11-25 17:00:00", date(2026, 11, 27)),  # after hours before Thanksgiving: next trading day is the half day
    ("2026-11-27 09:29:00", date(2026, 11, 27)),  # half day opens at 09:30 too
    ("2026-11-27 09:31:00", date(2026, 11, 30)),
])
def test_open_boundary(lake, market_engine, accepted, known_day):
    load(lake, [filing("A-1", accepted)], [value("A-1")])

    days = [date(2026, 11, 20), date(2026, 11, 23), date(2026, 11, 25), date(2026, 11, 27), date(2026, 11, 30)]
    known = [d for d in days if read(lake, market_engine, d).height]
    assert known == [d for d in days if d >= known_day]


def test_keys_stay_separate(lake, market_engine):
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-24 10:00:00", form="10-K/A", cik="999")],
         [
             value("A-1", "1"), value("A-1", "2", qtrs="4"), value("A-1", "3", uom="EUR"),
             value("A-1", "4", segments="Product=Phone;"), value("A-1", "5", coreg="0000000123"),
             value("A-1", "6", tag="Custom1", version="A-1"),
             value("A-2", "7"),
         ])

    out = read(lake, market_engine, date(2026, 11, 25), tags=["Assets", "Custom1"], ciks=["320193", "999"])

    assert sorted(out["value"].to_list()) == [Decimal(n) for n in range(1, 8)]


def test_same_tag_across_taxonomy_years_is_one_key(lake, market_engine):
    load(lake, [filing("A-1", "2026-11-23 10:00:00"), filing("A-2", "2026-11-24 10:00:00", form="10-K/A")],
         [value("A-1", "1"), value("A-2", "2", version="us-gaap/2026")])

    assert values_on(lake, market_engine, date(2026, 11, 25)) == [Decimal("2")]


def test_ties_break_by_accession_number(lake, market_engine):
    load(lake, [filing("A-2", "2026-11-23 10:00:00"), filing("A-1", "2026-11-23 10:00:00")],
         [value("A-2", "2"), value("A-1", "1")])

    assert values_on(lake, market_engine, date(2026, 11, 24)) == [Decimal("2")]


def test_unknown_cik_tag_or_early_day_return_no_rows(lake, market_engine):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])

    assert read(lake, market_engine, date(2026, 11, 24), ciks=["1"]).height == 0
    assert read(lake, market_engine, date(2026, 11, 24), tags=["Nope"]).height == 0
    assert read(lake, market_engine, date(2026, 11, 23)).height == 0
    assert read(lake, market_engine, date(2026, 11, 24), ciks=[], tags=[]).height == 0


def test_no_rows_with_nothing_imported(lake, market_engine):
    assert read(lake, market_engine, date(2026, 11, 24)).height == 0


def test_as_of_must_be_a_trading_day(lake, market_engine):
    load(lake, [filing("A-1", "2026-11-23 10:00:00")], [value("A-1")])

    with pytest.raises(ValueError, match="trading day"):
        read(lake, market_engine, date(2026, 11, 28))
