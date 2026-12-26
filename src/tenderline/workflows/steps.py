"""The step decorator for database work."""

from __future__ import annotations

from collections.abc import Callable
from typing import ParamSpec, TypeVar

from dbos import DBOS
from sqlalchemy.exc import InterfaceError, OperationalError

P = ParamSpec("P")
R = TypeVar("R")


def is_transient(error: BaseException) -> bool:
    """A lost connection, a restarting database, a deadlock: the same work succeeds a moment later."""
    return isinstance(error, (OperationalError, InterfaceError))


def db_step() -> Callable[[Callable[P, R]], Callable[P, R]]:
    """A DBOS step that is tried again, for about 15 seconds, when the database goes away.

    DBOS does not retry steps by default, and a workflow whose step fails is finished for good. Every step
    that uses this commits in one transaction and may safely run twice.
    """
    return DBOS.step(
        retries_allowed=True, max_attempts=5, interval_seconds=1, backoff_rate=2.0, should_retry=is_transient
    )
