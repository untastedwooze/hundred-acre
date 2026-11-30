"""The Watchlist records how each Security was added (hand or rule) and, for rule entries, why (ADR-0007).

`added_at` (existing) is when it was added. Rows that predate provenance become `hand`.

Revision ID: 0033
Revises: 0032
Create Date: 2026-11-29
"""

import sqlalchemy as sa
from alembic import op

revision = "0033"
down_revision = "0032"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("watchlist", sa.Column("added_by", sa.Text, nullable=False, server_default="hand"))
    op.create_check_constraint("watchlist_added_by", "watchlist", "added_by IN ('hand', 'rule')")
    op.add_column("watchlist", sa.Column("qualified_on", sa.Date))  # rule entries: the trading day it qualified
    op.add_column("watchlist", sa.Column("liquidity_rank", sa.Integer))  # ... its Liquidity Rank that day
    op.add_column("watchlist", sa.Column("avg_dollar_volume", sa.Double))  # ... and its 20-day average dollar volume


def downgrade() -> None:
    op.drop_column("watchlist", "avg_dollar_volume")
    op.drop_column("watchlist", "liquidity_rank")
    op.drop_column("watchlist", "qualified_on")
    op.drop_constraint("watchlist_added_by", "watchlist")
    op.drop_column("watchlist", "added_by")
