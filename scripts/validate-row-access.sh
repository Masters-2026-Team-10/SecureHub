#!/bin/sh
set -eu

# Guard the named-row-access convention (openspec change: named-row-access, design D2/D5).
# This is a lint, not a proof: namedtuple_row raising on duplicate projected names
# remains the runtime enforcement.

status=0

# 1. Reject a numeric subscript applied to a fetchone()/fetchall() result or to
#    the row-carrying names the convention reserves for query rows.
if grep -RnE --include='*.py' \
    'fetch(one|all)\(\)\[[0-9]+\]|\b(row|rows|counts|previous)\[[0-9]+\]' \
    backend; then
    echo "Found positional row subscripts; read fetched rows by column name." >&2
    status=1
fi

# 2. Flag mapping code that reads a psycopg-mangled projected name
#    (count(*) -> count___, ?column? -> f_column_); every projection must
#    carry an explicit `as` alias so mapping sites read honest names.
if grep -RnE --include='*.py' '\.[a-z0-9_]*_{3,}|\bf_column_[a-z0-9_]*' backend; then
    echo "Found mangled projected column names; alias every projected column with \`as\`." >&2
    status=1
fi

if [ "$status" -eq 0 ]; then
    echo "Row access follows the named-column convention."
fi
exit "$status"
