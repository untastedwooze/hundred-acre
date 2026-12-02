"""Make duplicate Corporate Action revisions impossible (issue 125).

Migration 0023 already declared UNIQUE (kind, source_key, revision), so a normally migrated database has the
constraint. This migration guarantees it: if the constraint is missing it first checks for existing duplicates and, when
there are any, fails naming them (kind, source key, revision) without deleting anything, so the operator can clean up
and rerun. With the constraint already present it does nothing.

Revision ID: 0037
Revises: 0036
Create Date: 2026-12-02
"""

from alembic import op
from sqlalchemy import text

revision = "0037"
down_revision = "0036"
branch_labels = None
depends_on = None

TABLE = "corporate_action_revisions"
CONSTRAINT = "corporate_action_revisions_kind_source_key_revision_key"


def _has_unique_constraint(conn) -> bool:
    return bool(
        conn.execute(
            text(
                "SELECT 1 FROM pg_constraint c WHERE c.conrelid = CAST(:t AS regclass) AND c.contype = 'u' "
                "AND (SELECT array_agg(a.attname::text ORDER BY a.attname) FROM pg_attribute a "
                "WHERE a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)) = ARRAY['kind', 'revision', 'source_key']"
            ),
            {"t": TABLE},
        ).first()
    )


def upgrade() -> None:
    conn = op.get_bind()
    if _has_unique_constraint(conn):
        return
    dupes = conn.execute(
        text(
            f"SELECT kind, source_key, revision, count(*) FROM {TABLE} "
            "GROUP BY kind, source_key, revision HAVING count(*) > 1 ORDER BY kind, source_key, revision"
        )
    ).all()
    if dupes:
        listed = "; ".join(f"({k}, {s}, revision {r}) x{n}" for k, s, r, n in dupes)
        raise RuntimeError(
            f"cannot add the unique constraint on {TABLE}: duplicate (kind, source key, revision) rows exist: {listed}. "
            "Delete the extra rows and rerun the migration; nothing was deleted."
        )
    op.create_unique_constraint(CONSTRAINT, TABLE, ["kind", "source_key", "revision"])


def downgrade() -> None:  # 0023 owns the constraint; nothing to undo here
    pass
