from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from hundred_acre.market.fundamentals import (
    FakeFundamentalsSource,
    FundamentalsError,
    Quarter,
    import_fundamentals,
    read_filed_values,
    read_filings,
)

Q1, Q2, Q3 = Quarter(2024, 1), Quarter(2024, 2), Quarter(2024, 3)


def filing(adsh="0000320193-24-000001", cik="320193", **kw):
    return {"adsh": adsh, "cik": cik, "form": "10-K", "period": "20231231", "fy": "2023", "fp": "FY",
            "filed": "20240214", "accepted": "2024-02-14 16:34:00.0", "prevrpt": "0", "detail": "1", **kw}


def value(adsh="0000320193-24-000001", tag="Assets", **kw):
    return {"adsh": adsh, "tag": tag, "version": "us-gaap/2023", "ddate": "20231231", "qtrs": "0", "uom": "USD",
            "segments": "", "coreg": "", "value": "1000.0000", **kw}


def two_quarters():
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[filing(), filing("0000320193-24-000002", form="10-Q")], values=[value(), value(tag="Liabilities")])
    source.add_quarter(Q2, filings=[filing("0000789019-24-000009", cik="789019")], values=[value("0000789019-24-000009")])
    return source


def test_import_stores_every_quarter_and_rerun_downloads_nothing(lake):
    source = two_quarters()

    imported = import_fundamentals(lake, source)

    assert [(r.quarter, r.filings, r.reported_values) for r in imported] == [(Q1, 2, 2), (Q2, 1, 1)]
    assert read_filings(lake).height == 3 and read_filed_values(lake).height == 3
    assert source.downloads == [Q1, Q2]

    assert import_fundamentals(lake, source) == []
    assert source.downloads == [Q1, Q2]
    assert read_filings(lake).height == 3
