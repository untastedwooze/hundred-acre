import hashlib
from datetime import date, datetime, timezone
from decimal import Decimal

import pytest

from hundred_acre.market.fundamentals import (
    FakeFundamentalsSource,
    FundamentalsError,
    Quarter,
    SecFundamentalsSource,
    import_fundamentals,
    imported_quarters,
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


def test_failed_quarter_leaves_no_rows_keeps_earlier_ones_and_is_retried(lake):
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[filing()], values=[value()])
    source.add_quarter(Q2, filings=[filing("0000789019-24-000009", cik="789019")], values=[value("0000789019-24-000009", value="12x")])
    source.add_quarter(Q3, filings=[filing("0000000001-24-000001")], values=[])

    with pytest.raises(FundamentalsError, match="2024Q2") as failure:
        import_fundamentals(lake, source)

    assert failure.value.quarter == Quarter(2024, 2)
    assert [r.quarter for r in failure.value.imported] == [Q1]
    assert read_filings(lake)["adsh"].to_list() == ["0000320193-24-000001"]
    assert read_filed_values(lake).height == 1
    assert Q3 not in source.downloads

    source.add_quarter(Q2, filings=[filing("0000789019-24-000009", cik="789019")], values=[value("0000789019-24-000009")])
    imported = import_fundamentals(lake, source)

    assert [r.quarter for r in imported] == [Q2, Q3]
    assert read_filings(lake).height == 3 and read_filed_values(lake).height == 2


def test_quarters_before_2009q2_are_ignored(lake):
    source = FakeFundamentalsSource()
    source.add_quarter(Quarter(2009, 1), filings=[filing()], values=[value()])
    source.add_quarter(Quarter(2009, 2), filings=[filing("0000000002-09-000001")], values=[])

    assert [r.quarter for r in import_fundamentals(lake, source)] == [Quarter(2009, 2)]


def test_filings_keep_cik_padding_and_utc_acceptance(lake):
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[
        filing(accepted="2024-02-14 16:34:00.0", prevrpt="1", detail="0"),  # EST: UTC-5
        filing("0000000001-24-000002", accepted="2024-07-01 09:05:30.0", form="10-K/A", fp="Q2", fy=""),  # EDT: UTC-4
    ], values=[])

    import_fundamentals(lake, source)

    rows = read_filings(lake).sort("adsh").to_dicts()
    assert rows[1] == {
        "quarter": "2024Q1", "adsh": "0000320193-24-000001", "cik": "0000320193", "form": "10-K", "fiscal_year": 2023,
        "fiscal_period": "FY", "period_end": date(2023, 12, 31), "filing_date": date(2024, 2, 14),
        "accepted_at": datetime(2024, 2, 14, 21, 34, tzinfo=timezone.utc), "prevrpt": True, "detail": False,
    }
    assert rows[0]["accepted_at"] == datetime(2024, 7, 1, 13, 5, 30, tzinfo=timezone.utc)
    assert rows[0]["form"] == "10-K/A" and rows[0]["fiscal_year"] is None and rows[0]["detail"] is True


def test_reported_values_are_exact_decimals_with_qualifiers_and_custom_tags(lake):
    adsh = "0000320193-24-000001"
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[filing(adsh)], values=[
        value(adsh, value="1234567890123456789012.1234", qtrs="4", uom="USD"),
        value(adsh, tag="MyCustomTag", version=adsh, segments="Segment=Europe;", coreg="0000000007", qtrs="1", uom="shares", value="-0.0001"),
        value(adsh, tag="NoValue", value=""),
    ])

    import_fundamentals(lake, source)

    rows = {r["tag"]: r for r in read_filed_values(lake).to_dicts()}
    assert rows["Assets"]["value"] == Decimal("1234567890123456789012.1234")
    assert (rows["Assets"]["version"], rows["Assets"]["custom"], rows["Assets"]["qtrs"], rows["Assets"]["period_end"]) == (
        "us-gaap/2023", False, 4, date(2023, 12, 31))
    custom = rows["MyCustomTag"]
    assert (custom["custom"], custom["segments"], custom["coreg"], custom["uom"], custom["qtrs"], custom["value"]) == (
        True, "Segment=Europe;", "0000000007", "shares", 1, Decimal("-0.0001"))
    assert rows["NoValue"]["value"] is None and rows["Assets"]["segments"] == ""


def test_missing_required_column_fails_naming_the_quarter_but_missing_optional_does_not(lake):
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[filing()], values=[value()], omit_num=("segments",))
    source.add_quarter(Q2, filings=[filing("0000000001-24-000002")], values=[], omit_sub=("accepted",))

    with pytest.raises(FundamentalsError, match=r"2024Q2.*accepted") as failure:
        import_fundamentals(lake, source)

    assert [r.quarter for r in failure.value.imported] == [Q1]
    assert read_filed_values(lake)["segments"].to_list() == [""]


def test_extra_columns_in_newer_sets_are_ignored(lake):
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[filing()], values=[value()], extra_num=("brand_new",))

    assert len(import_fundamentals(lake, source)) == 1


def test_every_filer_is_kept_whether_or_not_an_issuer(lake):
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[filing(cik="1"), filing("0000000001-24-000002", cik="1318605")], values=[])

    import_fundamentals(lake, source)

    assert sorted(read_filings(lake)["cik"]) == ["0000000001", "0001318605"]


def test_imported_quarter_record_holds_hash_size_counts_and_time(lake):
    source = two_quarters()

    imported = import_fundamentals(lake, source)

    payload = source.zips[Q1]
    first = imported[0]
    assert (first.sha256, first.size_bytes, first.filings, first.reported_values) == (
        hashlib.sha256(payload).hexdigest(), len(payload), 2, 2)
    assert (datetime.now(timezone.utc) - first.imported_at).total_seconds() < 120
    assert imported_quarters(lake) == imported


def test_unpublished_quarter_is_absent_not_an_error(lake):
    source = two_quarters()
    source.unpublished.add(Q2)

    assert [r.quarter for r in import_fundamentals(lake, source)] == [Q1]
    assert Q2 not in source.downloads


def test_sec_source_sends_user_agent_lists_published_quarters_and_requires_configuration(monkeypatch):
    seen = []
    page = b'<a href="/files/dera/data/financial-statement-data-sets/2024q2.zip">x</a><a href="/files/dera/data/financial-statement-data-sets/2009q2.zip">y</a>'

    def http_get(url, user_agent):
        seen.append((url, user_agent))
        return page if "data-sets/2" not in url else b"zip-bytes"

    source = SecFundamentalsSource(user_agent="Jane Doe jane@example.com", http_get=http_get)
    assert source.published_quarters() == [Quarter(2009, 2), Quarter(2024, 2)]
    assert source.fetch(Quarter(2024, 2)) == b"zip-bytes"
    assert {ua for _, ua in seen} == {"Jane Doe jane@example.com"}
    assert seen[-1][0].endswith("/financial-statement-data-sets/2024q2.zip")

    monkeypatch.delenv("SEC_USER_AGENT", raising=False)
    with pytest.raises(FundamentalsError, match="SEC_USER_AGENT"):
        SecFundamentalsSource()
    monkeypatch.setenv("SEC_USER_AGENT", "Jane Doe jane@example.com")
    assert SecFundamentalsSource().user_agent == "Jane Doe jane@example.com"


def test_download_failure_names_the_quarter(lake):
    def http_get(url, user_agent):
        if url.endswith("2024q1.zip"):
            raise OSError("boom")
        return b'financial-statement-data-sets/2024q1.zip'

    with pytest.raises(FundamentalsError, match="2024Q1"):
        import_fundamentals(lake, SecFundamentalsSource(user_agent="a b@c.d", http_get=http_get))
