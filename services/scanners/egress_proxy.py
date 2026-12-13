"""Small fail-closed HTTPS CONNECT proxy for scanner containers.

It accepts only authenticated CONNECT requests, asks the API whether the live
attempt may reach the requested host, resolves the host itself, rejects any
non-public DNS answer, and connects to the already-validated IP address. It
never receives or terminates the target's TLS traffic.
"""

from __future__ import annotations

import asyncio
import base64
import ipaddress
import json
import logging
import os
import socket
import urllib.error
import urllib.request
from typing import Any
from urllib.parse import urlsplit


logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO").upper())
log = logging.getLogger("securehub.scanner-egress")

MAX_HEADERS = 16 * 1024
CONNECT_TIMEOUT_SECONDS = 10
AUTHORIZATION_TIMEOUT_SECONDS = 5
RECHECK_SECONDS = max(5, int(os.getenv("EGRESS_RECHECK_SECONDS", "15")))
MAX_CONNECTIONS = max(1, int(os.getenv("EGRESS_MAX_CONNECTIONS", "128")))
AUTHORIZATION_URL = (
    os.getenv("SCAN_SERVICE_URL", "http://platform:8000").rstrip("/")
    + "/api/internal/scanner-egress/authorize"
)
_connection_slots = asyncio.Semaphore(MAX_CONNECTIONS)


def _normalize_host(host: str) -> str | None:
    if not host or any(character.isspace() for character in host) or "%" in host:
        return None
    host = host.rstrip(".").lower()
    try:
        return ipaddress.ip_address(host).compressed
    except ValueError:
        try:
            ascii_host = host.encode("idna").decode("ascii")
        except UnicodeError:
            return None
        labels = ascii_host.split(".")
        if len(ascii_host) > 253 or any(
            not label
            or len(label) > 63
            or label.startswith("-")
            or label.endswith("-")
            or not all(character.isalnum() or character == "-" for character in label)
            for label in labels
        ):
            return None
        return ascii_host


def _destination(authority: str) -> tuple[str, int] | None:
    if not authority or any(character.isspace() for character in authority):
        return None
    try:
        parsed = urlsplit("//" + authority)
        host, port = parsed.hostname, parsed.port
    except ValueError:
        return None
    if parsed.username is not None or parsed.password is not None or parsed.path or parsed.query or parsed.fragment:
        return None
    normalized = _normalize_host(host or "")
    if not normalized or port != 443:
        return None
    return normalized, port


def _proxy_credential(headers: dict[str, str]) -> str | None:
    value = headers.get("proxy-authorization", "")
    scheme, _, encoded = value.partition(" ")
    if scheme.lower() != "basic" or not encoded:
        return None
    try:
        decoded = base64.b64decode(encoded, validate=True).decode("utf-8")
        username, separator, password = decoded.partition(":")
    except (ValueError, UnicodeDecodeError):
        return None
    if username != "securehub" or not separator or not password or len(password) > 2048:
        return None
    return password


def _authorize(credential: str, host: str, port: int) -> bool:
    body = json.dumps({"hostname": host, "port": port}, separators=(",", ":")).encode("utf-8")
    request = urllib.request.Request(
        AUTHORIZATION_URL,
        data=body,
        headers={"Authorization": "Bearer " + credential, "Content-Type": "application/json"},
        method="POST",
    )
    # Do not inherit HTTP_PROXY from the scanner process/container environment.
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(request, timeout=AUTHORIZATION_TIMEOUT_SECONDS) as response:
            result: Any = json.loads(response.read(1024))
            return response.status == 200 and isinstance(result, dict) and result.get("allowed") is True
    except (OSError, urllib.error.URLError, urllib.error.HTTPError, json.JSONDecodeError, TimeoutError):
        return False


def _public_addresses(host: str, port: int) -> list[tuple[str, int]]:
    try:
        resolved = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError:
        return []
    addresses: list[tuple[str, int]] = []
    for family, _socktype, _protocol, _canonical, sockaddr in resolved:
        address = str(sockaddr[0]).split("%", 1)[0]
        try:
            parsed = ipaddress.ip_address(address)
        except ValueError:
            return []
        if not parsed.is_global:
            # Reject the entire DNS answer set if even one answer is private,
            # loopback, link-local, multicast, reserved, or otherwise special.
            return []
        candidate = (address, family)
        if candidate not in addresses:
            addresses.append(candidate)
    return addresses


async def _write_response(writer: asyncio.StreamWriter, status: int, message: str) -> None:
    body = (message + "\n").encode("ascii", errors="replace")
    authentication_challenge = (
        'Proxy-Authenticate: Basic realm="SecureHub scanner egress"\r\n'
        if status == 407
        else ""
    )
    headers = (
        f"HTTP/1.1 {status} {message}\r\n"
        "Connection: close\r\n"
        f"{authentication_challenge}"
        "Content-Type: text/plain\r\n"
        f"Content-Length: {len(body)}\r\n\r\n"
    ).encode("ascii")
    writer.write(headers + body)
    try:
        await writer.drain()
    except (ConnectionError, OSError):
        pass


def _parse_connect(data: bytes) -> tuple[str, str] | None:
    try:
        text = data.decode("iso-8859-1")
        lines = text.split("\r\n")
        method, authority, version = lines[0].split(" ", 2)
    except (UnicodeDecodeError, ValueError, IndexError):
        return None
    if method.upper() != "CONNECT" or version not in {"HTTP/1.0", "HTTP/1.1"}:
        return None
    headers: dict[str, str] = {}
    for line in lines[1:]:
        if not line:
            break
        if line[:1] in {" ", "\t"} or ":" not in line:
            return None
        name, value = line.split(":", 1)
        key = name.strip().lower()
        if not key or key in headers:
            return None
        headers[key] = value.strip()
    credential = _proxy_credential(headers)
    destination = _destination(authority)
    if not credential or not destination:
        return None
    return credential, destination[0]


async def _pipe(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    while True:
        data = await reader.read(64 * 1024)
        if not data:
            return
        writer.write(data)
        await writer.drain()


async def _watch_attempt(credential: str, host: str) -> None:
    while True:
        await asyncio.sleep(RECHECK_SECONDS)
        allowed = await asyncio.to_thread(_authorize, credential, host, 443)
        if not allowed:
            raise PermissionError("scanner attempt authorization expired")


async def handle_client(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    host = "unknown"
    async with _connection_slots:
        upstream_writer: asyncio.StreamWriter | None = None
        tasks: set[asyncio.Task[Any]] = set()
        try:
            raw = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=5)
            if len(raw) > MAX_HEADERS:
                await _write_response(writer, 431, "Request Header Fields Too Large")
                return
            parsed = _parse_connect(raw)
            if not parsed:
                await _write_response(writer, 407, "Proxy Authentication Required")
                return
            credential, host = parsed
            if not await asyncio.to_thread(_authorize, credential, host, 443):
                log.info("scanner egress denied: host=%s", host)
                await _write_response(writer, 403, "Scanner Egress Denied")
                return

            addresses = await asyncio.to_thread(_public_addresses, host, 443)
            if not addresses:
                log.info("scanner egress DNS rejected: host=%s", host)
                await _write_response(writer, 403, "Scanner Egress Denied")
                return

            for address, family in addresses:
                try:
                    upstream_reader, upstream_writer = await asyncio.wait_for(
                        asyncio.open_connection(address, 443, family=family),
                        timeout=CONNECT_TIMEOUT_SECONDS,
                    )
                    break
                except (OSError, asyncio.TimeoutError):
                    continue
            else:
                await _write_response(writer, 502, "Scanner Egress Unavailable")
                return

            writer.write(b"HTTP/1.1 200 Connection Established\r\n\r\n")
            await writer.drain()
            tasks = {
                asyncio.create_task(_pipe(reader, upstream_writer)),
                asyncio.create_task(_pipe(upstream_reader, writer)),
                asyncio.create_task(_watch_attempt(credential, host)),
            }
            done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in done:
                # Surface unexpected pipe/auth failures without logging secrets.
                try:
                    task.result()
                except (ConnectionError, OSError, asyncio.IncompleteReadError, PermissionError):
                    pass
            for task in pending:
                task.cancel()
            if pending:
                await asyncio.gather(*pending, return_exceptions=True)
        except (asyncio.IncompleteReadError, asyncio.LimitOverrunError, asyncio.TimeoutError, ConnectionError, OSError):
            pass
        except Exception as exc:
            log.warning("scanner proxy request failed", extra={"error_type": type(exc).__name__})
        finally:
            for task in tasks:
                if not task.done():
                    task.cancel()
            if tasks:
                await asyncio.gather(*tasks, return_exceptions=True)
            if upstream_writer:
                upstream_writer.close()
                try:
                    await upstream_writer.wait_closed()
                except (ConnectionError, OSError):
                    pass
            writer.close()
            try:
                await writer.wait_closed()
            except (ConnectionError, OSError):
                pass


async def main() -> None:
    host = os.getenv("EGRESS_PROXY_HOST", "0.0.0.0")
    port = int(os.getenv("EGRESS_PROXY_PORT", "3128"))
    server = await asyncio.start_server(handle_client, host, port, limit=MAX_HEADERS + 1)
    log.info("scanner egress proxy listening", extra={"port": port})
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    asyncio.run(main())
