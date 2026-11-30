"""Watchlist Exclusions and provenance through `market.cli.main` (ADR-0007)."""

from datetime import date

from sqlalchemy import text

from hundred_acre.market.cli import main
from test_market_watchlist_rule import AS_OF, CLOCK, nightly, on_watchlist, seed_history, world


def excluded(engine) -> dict[str, date]:
    with engine.connect() as conn:
        rows = conn.execute(text(
            "SELECT p.ticker, e.excluded_on FROM watchlist_exclusions e JOIN ticker_periods p USING (security_id)"
        )).all()
    return {t: d for t, d in rows}


def cli(engine, lake, *argv, source=None) -> int:
    return main(list(argv), source=source, engine=engine, lake=lake, clock=lambda: CLOCK)


def rule_world(market_engine, lake, monkeypatch):
    s = world({"AAA": 300.0, "BBB": 200.0, "CCC": 100.0})
    seed_history(s, market_engine, lake)
    nightly(s, market_engine, lake, monkeypatch)  # top 2: AAA, BBB
    return s


def test_remove_records_an_exclusion_the_rule_does_not_override(market_engine, lake, monkeypatch):
    s = rule_world(market_engine, lake, monkeypatch)

    assert cli(market_engine, lake, "watchlist", "remove", "AAA", "--as-of", AS_OF.isoformat()) == 0
    assert set(on_watchlist(market_engine)) == {"BBB"}
    assert excluded(market_engine) == {"AAA": date(2026, 11, 14)}  # the injected clock's day, not the wall clock's

    nightly(s, market_engine, lake, monkeypatch)  # AAA still ranks first
    assert set(on_watchlist(market_engine)) == {"BBB"}


def test_hand_add_clears_the_exclusion_and_records_hand_provenance(market_engine, lake, monkeypatch):
    s = rule_world(market_engine, lake, monkeypatch)
    cli(market_engine, lake, "watchlist", "remove", "AAA", "--as-of", AS_OF.isoformat())

    assert cli(market_engine, lake, "watchlist", "add", "AAA", "--as-of", AS_OF.isoformat(), source=s) == 0

    assert excluded(market_engine) == {}
    assert on_watchlist(market_engine)["AAA"][0] == "hand"


def test_hand_add_of_a_watchlist_security_keeps_its_first_provenance(market_engine, lake, monkeypatch):
    s = rule_world(market_engine, lake, monkeypatch)

    cli(market_engine, lake, "watchlist", "add", "AAA", "--as-of", AS_OF.isoformat(), source=s)

    assert on_watchlist(market_engine)["AAA"] == ("rule", AS_OF, 1, 300.0)


def test_list_shows_provenance_and_a_separate_exclusions_section(market_engine, lake, monkeypatch, capsys):
    s = rule_world(market_engine, lake, monkeypatch)
    cli(market_engine, lake, "watchlist", "add", "CCC", "--as-of", AS_OF.isoformat(), source=s)
    cli(market_engine, lake, "watchlist", "remove", "BBB", "--as-of", AS_OF.isoformat())
    capsys.readouterr()

    assert cli(market_engine, lake, "watchlist", "list") == 0  # no source: database only

    lines = capsys.readouterr().out.splitlines()
    split = lines.index("Exclusions:")
    entries = [line.split("\t") for line in lines[:split]]
    assert [(e[0], *e[2:]) for e in entries] == [
        ("AAA", "rule", f"qualified {AS_OF}", "rank 1", "avg dollar volume 300.00"),
        ("CCC", "hand", f"added {date.today()}"),
    ]
    assert [line.split("\t")[0::2] for line in lines[split + 1:]] == [["BBB", "2026-11-14"]]
