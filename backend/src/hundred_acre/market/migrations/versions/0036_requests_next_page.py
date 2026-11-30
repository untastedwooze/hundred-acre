"""Requests keep the whole continuation of a paged query (`next_page`, the relative path and query of Massive's
`next_url`), not just its cursor (issue 86).

Massive can move the continuation into the path: a dense intraday range comes back with `next_url` starting the range
at the next Bar's ms timestamp. Resending only the cursor on the original path re-fetched page 1 forever. An unfinished
Request still holding a bare cursor can't be resumed safely (its stored pages may be duplicates of page 1), so it is
failed; asking for the same query again starts a fresh Request from page 1.

Revision ID: 0036
Revises: 0035
Create Date: 2026-11-30
"""

from alembic import op

revision = "0036"
down_revision = "0035"
branch_labels = None
depends_on = None

FAILED_NOTE = "failed by migration 0036 (issue 86): it was paging with a bare cursor, which can re-fetch page 1 forever"


def _fail_unfinished_paged(column: str) -> None:
    op.execute(
        "UPDATE requests SET state = 'failed', last_error = '" + FAILED_NOTE + "', "
        "finished_at = extract(epoch from now()) "
        f"WHERE state IN ('queued', 'in_progress', 'abandoned') AND {column} IS NOT NULL"
    )


def upgrade() -> None:
    _fail_unfinished_paged("next_cursor")
    op.alter_column("requests", "next_cursor", new_column_name="next_page")


def downgrade() -> None:  # a stored next_page is no cursor either way round
    _fail_unfinished_paged("next_page")
    op.alter_column("requests", "next_page", new_column_name="next_cursor")
