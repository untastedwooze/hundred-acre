import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError


def _insert(conn, sid, kind="split", key="K1", revision=1):
    conn.execute(
        text(
            "INSERT INTO corporate_action_revisions (kind, source_key, revision, security_id, action_date, split_from, split_to) "
            "VALUES (:k, :key, :r, :s, '2026-01-02', 1, 2)"
        ),
        {"k": kind, "key": key, "r": revision, "s": sid},
    )


@pytest.fixture
def sid(market_engine):
    with market_engine.begin() as conn:
        return conn.execute(text("INSERT INTO securities (verified) VALUES (true) RETURNING security_id")).scalar_one()


def test_a_duplicate_kind_source_key_revision_is_rejected(market_engine, sid):
    with market_engine.begin() as conn:
        _insert(conn, sid)
    with pytest.raises(IntegrityError):
        with market_engine.begin() as conn:
            _insert(conn, sid)


def test_revisions_differing_in_any_column_insert(market_engine, sid):
    with market_engine.begin() as conn:
        _insert(conn, sid)
        _insert(conn, sid, revision=2)
        _insert(conn, sid, key="K2")
        _insert(conn, sid, kind="dividend")


def test_migration_fails_naming_existing_duplicates_and_deletes_nothing(market_engine, market_db_url, sid):
    from hundred_acre.market.db import migrate

    with market_engine.begin() as conn:
        name = conn.execute(
            text("SELECT conname FROM pg_constraint WHERE conrelid = 'corporate_action_revisions'::regclass AND contype = 'u'")
        ).scalar_one()
        conn.execute(text(f'ALTER TABLE corporate_action_revisions DROP CONSTRAINT "{name}"'))
        conn.execute(text("UPDATE alembic_version SET version_num = '0036'"))
        _insert(conn, sid, key="DUP")
        _insert(conn, sid, key="DUP")
        _insert(conn, sid, key="OK")
    with pytest.raises(Exception, match=r"split.*DUP.*1"):
        migrate(market_db_url)
    with market_engine.begin() as conn:
        assert conn.execute(text("SELECT count(*) FROM corporate_action_revisions")).scalar_one() == 3
