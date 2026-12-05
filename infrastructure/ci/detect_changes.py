"""Select the container images and release a commit range needs.

Reads ``service-map.json`` and the files changed between the last deployed
commit and the commit being released. When the base ref does not exist yet
(first release) or ``--force-all`` is set, every image is selected.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

DEFAULT_MAP = Path(__file__).with_name("service-map.json")


@dataclass(frozen=True)
class Selection:
    images: list[str]
    release: bool


def load_service_map(path: Path = DEFAULT_MAP) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def path_matches(path: str, pattern: str) -> bool:
    """Match a repository path against an exact path or a ``dir/**`` prefix."""

    if pattern.endswith("/**"):
        return path.startswith(pattern[:-2])
    return path == pattern


def select(changed_paths: list[str] | None, service_map: dict) -> Selection:
    """Return the images to rebuild; ``None`` means every path changed."""

    images = service_map["images"]
    if changed_paths is None:
        return Selection(images=sorted(images), release=True)

    selected = sorted(
        name
        for name, image in images.items()
        if any(path_matches(path, pattern) for path in changed_paths for pattern in image["paths"])
    )
    release_only = any(
        path_matches(path, pattern) for path in changed_paths for pattern in service_map["releasePaths"]
    )
    return Selection(images=selected, release=bool(selected) or release_only)


def build_matrix(selection: Selection, service_map: dict) -> list[dict[str, str]]:
    images = service_map["images"]
    return [
        {"image": name, "context": images[name]["context"], "dockerfile": images[name]["dockerfile"]}
        for name in selection.images
    ]


def changed_files(base_ref: str, head_ref: str) -> list[str] | None:
    """List files changed in ``base_ref..head_ref``; ``None`` if the base is unknown."""

    exists = subprocess.run(
        ["git", "rev-parse", "--verify", "--quiet", f"{base_ref}^{{commit}}"],
        capture_output=True,
        check=False,
    )
    if exists.returncode != 0:
        return None
    diff = subprocess.run(
        ["git", "diff", "--name-only", base_ref, head_ref],
        capture_output=True,
        text=True,
        check=True,
    )
    return [line for line in diff.stdout.splitlines() if line]


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", required=True, help="Last deployed ref, e.g. deployed/preprod")
    parser.add_argument("--head", required=True, help="Commit being released")
    parser.add_argument("--force-all", action="store_true", help="Rebuild every image")
    parser.add_argument("--map", type=Path, default=DEFAULT_MAP, help="Service map JSON")
    args = parser.parse_args(argv)

    service_map = load_service_map(args.map)
    paths = None if args.force_all else changed_files(args.base, args.head)
    selection = select(paths, service_map)
    matrix = build_matrix(selection, service_map)

    result = {"images": selection.images, "release": selection.release, "matrix": matrix}
    print(json.dumps(result, indent=2))

    output_file = os.environ.get("GITHUB_OUTPUT")
    if output_file:
        with open(output_file, "a", encoding="utf-8") as output:
            output.write(f"images={json.dumps(selection.images)}\n")
            output.write(f"release={str(selection.release).lower()}\n")
            output.write(f"matrix={json.dumps({'include': matrix})}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
