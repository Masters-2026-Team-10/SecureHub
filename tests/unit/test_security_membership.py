"""Shared project-role policy behind every project-scoped route."""

import pytest
from fastapi import HTTPException

from backend.shared.securehub import security

USER = ("user-id", "member@example.com", "Member")


class RoleConnection:
    def __init__(self, role):
        self.role = role
        self.statements = []

    def __enter__(self):
        return self

    def __exit__(self, *_args):
        return False

    def execute(self, query, params=()):
        self.statements.append((query, params))
        return self

    def fetchone(self):
        return (self.role,) if self.role else None


def check(role, write=False, owner=False):
    connection = RoleConnection(role)
    result = security.membership(
        "project-id", "credential", lambda: connection, lambda _credential: USER, write, owner
    )
    assert connection.statements[0][1] == ("project-id", USER[0])
    return result


@pytest.mark.parametrize(
    ("role", "write", "owner"),
    [
        ("VIEWER", False, False),
        ("EDITOR", False, False),
        ("EDITOR", True, False),
        ("OWNER", False, False),
        ("OWNER", True, False),
        ("OWNER", False, True),
    ],
)
def test_membership_allows_the_matrix(role, write, owner):
    assert check(role, write, owner) == (USER, role)


@pytest.mark.parametrize(
    ("role", "write", "owner"),
    [
        (None, False, False),
        ("VIEWER", True, False),
        ("VIEWER", False, True),
        ("EDITOR", False, True),
    ],
)
def test_membership_refuses_outside_the_matrix(role, write, owner):
    with pytest.raises(HTTPException) as refused:
        check(role, write, owner)
    assert refused.value.status_code == 403
