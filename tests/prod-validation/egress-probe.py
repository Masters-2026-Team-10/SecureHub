"""Probe the scanner egress proxy from inside its own pod (no new pod is created).

Run with: kubectl -n securehub exec -i <egress-proxy pod> -- python3 - < tests/prod-validation/egress-probe.py

Sends CONNECT requests to the proxy on 127.0.0.1:3128 the way a scanner would,
but without a valid scan-attempt credential, and prints the proxy's answer.
Expected: 407 without a credential, 403 with a credential the API does not
know, and 403 for a private address. Nothing reaches the target.
"""

import base64
import socket

PROXY = ("127.0.0.1", 3128)
# The proxy expects user "securehub" and the scan attempt's token as the password.
FAKE = base64.b64encode(b"securehub:not-a-live-attempt-token").decode()


def connect(target: str, credential: str | None) -> str:
    lines = [f"CONNECT {target} HTTP/1.1", f"Host: {target}"]
    if credential:
        lines.append(f"Proxy-Authorization: Basic {credential}")
    with socket.create_connection(PROXY, timeout=10) as sock:
        sock.sendall(("\r\n".join(lines) + "\r\n\r\n").encode())
        return sock.recv(200).decode(errors="replace").split("\r\n")[0]


cases = [
    ("public host, no credential", "example.com:443", None, "407"),
    ("public host, unknown credential", "example.com:443", FAKE, "403"),
    ("cloud metadata address, unknown credential", "169.254.169.254:443", FAKE, "403"),
    ("cluster address, unknown credential", "10.0.0.1:443", FAKE, "403"),
]
failed = 0
for name, target, credential, expected in cases:
    answer = connect(target, credential)
    ok = f" {expected} " in f" {answer} "
    failed += not ok
    print(f"{'PASS' if ok else 'FAIL'}  {name}: CONNECT {target} -> {answer}")
print("egress proxy probe:", "PASS" if not failed else f"FAIL ({failed})")
