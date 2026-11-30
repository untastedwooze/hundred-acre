"""The Watchlist Rule remembers the N it last evaluated history with and the last trading day it evaluated (ADR-0007).

One row. Later nights rank only the days after `last_evaluated_day`; a larger configured N redoes the full lookback.

Revision ID: 0034
Revises: 0033
Create Date: 2026-11-30
"""

import sqlalchemy as sa
from alembic import op

revision = "0034"
down_revision = "0033"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "watchlist_rule_state",
        sa.Column("singleton", sa.Boolean, primary_key=True, server_default=sa.true()),
        sa.Column("top_n", sa.Integer, nullable=False),
        sa.Column("last_evaluated_day", sa.Date, nullable=False),
        sa.CheckConstraint("singleton", name="watchlist_rule_state_singleton"),
    )


def downgrade() -> None:
    op.drop_table("watchlist_rule_state")
