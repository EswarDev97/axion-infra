"""
Alembic revision graph tests.

Two branches (payments/billing on one, line-item widening on the other) were
left as separate heads, so `alembic upgrade head` is ambiguous. The operations
enhancements revision merges them and must stay the only head.
"""

from pathlib import Path

import pytest
from alembic.config import Config
from alembic.script import ScriptDirectory

pytestmark = pytest.mark.unit

BACKEND = Path(__file__).resolve().parents[2]
MERGE_REVISION = "20261208_000000"
PREVIOUS_HEADS = {"20260519_000000", "20260825_000000"}


def _scripts() -> ScriptDirectory:
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    return ScriptDirectory.from_config(config)


def test_there_is_exactly_one_head() -> None:
    assert _scripts().get_heads() == [MERGE_REVISION]


def test_the_head_merges_both_previous_heads() -> None:
    revision = _scripts().get_revision(MERGE_REVISION)

    assert revision is not None
    assert isinstance(revision.down_revision, tuple)
    assert set(revision.down_revision) == PREVIOUS_HEADS
