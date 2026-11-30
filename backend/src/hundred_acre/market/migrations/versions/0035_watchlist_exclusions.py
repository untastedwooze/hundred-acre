"""Watchlist Exclusions: Securities removed from the Watchlist by hand, which the Watchlist Rule never adds back (ADR-0007).

Revision ID: 0035
Revises: 0033
Create Date: 2026-11-30
"""

import sqlalchemy as sa
from alembic import op

revision = "0035"
down_revision = "0034"  # 0034 (rule state, ticket #83) is concurrent; point this at it when the branches merge
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "watchlist_exclusions",
        sa.Column("security_id", sa.Integer, sa.ForeignKey("securities.security_id"), primary_key=True),
        sa.Column("excluded_on", sa.Date, nullable=False),
    )


def downgrade() -> None:
    op.drop_table("watchlist_exclusions")
