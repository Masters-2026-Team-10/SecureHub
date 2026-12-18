"""Prepare the platform's OpenAPI schema for the authenticated ZAP API scan.

Drops the operations that would end or change the scanning session (logout and
password change) and gives every path parameter a valid example ID, so attack
requests reach the handlers instead of failing validation.

Usage: python3 tests/dast/prepare_openapi.py <openapi.json> <out.json>
"""

import json
import sys

DEMO_PROJECT = "00000000-0000-0000-0000-000000000001"
OTHER_ID = "11111111-1111-4111-8111-111111111111"
SESSION_ENDING = ("/api/v1/auth/logout", "/api/v1/auth/password/change")


def prepare(schema: dict) -> dict:
    for path in SESSION_ENDING:
        schema["paths"].pop(path, None)
    for operations in schema["paths"].values():
        for operation in operations.values():
            if not isinstance(operation, dict):
                continue
            for parameter in operation.get("parameters", []):
                if parameter.get("in") == "path":
                    value = DEMO_PROJECT if parameter["name"] in ("project", "project_id") else OTHER_ID
                    parameter.setdefault("schema", {})["default"] = value
                    parameter["example"] = value
    return schema


if __name__ == "__main__":
    with open(sys.argv[1], encoding="utf-8") as source:
        prepared = prepare(json.load(source))
    with open(sys.argv[2], "w", encoding="utf-8") as target:
        json.dump(prepared, target)
