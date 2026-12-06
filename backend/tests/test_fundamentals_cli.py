from hundred_acre.market.cli import main
from hundred_acre.market.fundamentals import (
    FakeFundamentalsSource, Quarter, import_fundamentals, imported_quarters, read_filings,
)
from test_fundamentals_import import Q1, Q2, Q3, filing, two_quarters, value


def run(argv, engine, lake, **kw):
    return main(argv, engine=engine, lake=lake, **kw)


def test_import_reports_each_quarter_then_nothing_to_do_without_massive(market_engine, lake, capsys):
    source = two_quarters()

    assert run(["fundamentals", "import"], market_engine, lake, fundamentals_source=source) == 0
    out = capsys.readouterr().out
    assert "2024Q1: 2 filings, 2 reported values" in out and "2024Q2: 1 filings, 1 reported values" in out
    assert read_filings(lake).height == 3

    assert run(["fundamentals", "import"], market_engine, lake, fundamentals_source=source) == 0
    assert "nothing to import" in capsys.readouterr().out


def test_failed_quarter_exits_nonzero_naming_it_and_keeps_earlier_quarters(market_engine, lake, capsys):
    source = FakeFundamentalsSource()
    source.add_quarter(Q1, filings=[filing()], values=[value()])
    source.add_quarter(Q2, filings=[filing("0000000001-24-000002")], values=[value("0000000001-24-000002", value="x")])

    assert run(["fundamentals", "import"], market_engine, lake, fundamentals_source=source) == 1

    captured = capsys.readouterr()
    assert "2024Q1: 1 filings" in captured.out and "2024Q2" in captured.err
    assert read_filings(lake).height == 1


def test_import_without_user_agent_exits_with_a_clear_error(market_engine, lake, capsys, monkeypatch):
    monkeypatch.delenv("SEC_USER_AGENT", raising=False)

    assert run(["fundamentals", "import"], market_engine, lake) == 1
    assert "SEC_USER_AGENT" in capsys.readouterr().err


OCT_1_2024 = 1_727_740_800
AUG_1_2024 = 1_722_470_400


def test_status_lists_imported_metadata_and_published_quarters_still_missing(market_engine, lake, capsys):
    source = two_quarters()
    source.add_quarter(Q3, filings=[filing("0000000001-24-000003")], values=[value("0000000001-24-000003")])
    import_fundamentals(lake, FakeFundamentalsSource(zips={Q1: source.zips[Q1]}))
    recorded = imported_quarters(lake)[0]

    assert run(["fundamentals", "status"], market_engine, lake, fundamentals_source=source, clock=lambda: OCT_1_2024) == 0

    out = capsys.readouterr().out
    assert f"2024Q1: sha256 {recorded.sha256}, {recorded.size_bytes} bytes, 2 filings, 2 reported values, 0 tag definitions, 0 presentation lines, imported " in out
    assert "not imported yet: 2024Q2, 2024Q3" in out
    assert "not yet published" not in out
    assert source.downloads == []


def test_status_shows_the_latest_quarter_as_not_yet_published_and_exits_zero(market_engine, lake, capsys):
    source = two_quarters()
    import_fundamentals(lake, source)

    # 2024-08-01: Q2 has ended and SEC has published it, so nothing is awaited.
    assert run(["fundamentals", "status"], market_engine, lake, fundamentals_source=source, clock=lambda: AUG_1_2024) == 0
    assert "not yet published" not in capsys.readouterr().out

    # 2024-10-01: Q3 has ended but SEC has not published it.
    assert run(["fundamentals", "status"], market_engine, lake, fundamentals_source=source, clock=lambda: OCT_1_2024) == 0
    out = capsys.readouterr().out
    assert "2024Q3: not yet published" in out
    assert "not imported yet" not in out


def test_status_without_user_agent_exits_with_a_clear_error(market_engine, lake, capsys, monkeypatch):
    monkeypatch.delenv("SEC_USER_AGENT", raising=False)

    assert run(["fundamentals", "status"], market_engine, lake) == 1
    assert "SEC_USER_AGENT" in capsys.readouterr().err
