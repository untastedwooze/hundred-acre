from hundred_acre.market.cli import main
from hundred_acre.market.fundamentals import FakeFundamentalsSource, Quarter, import_fundamentals, read_filings
from test_fundamentals_import import Q1, Q2, filing, two_quarters, value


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
