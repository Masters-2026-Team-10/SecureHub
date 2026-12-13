"""Build-time override for the Jackson JARs in ZAP's database add-on 0.9.0."""

from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zipfile import ZIP_DEFLATED, ZipFile

ADDON = Path("/zap/plugin/database-alpha-0.9.0.zap")
MAVEN = "https://repo.maven.apache.org/maven2/com/fasterxml/jackson/core"
PATCHED_JARS = {
    "jackson-annotations": (
        "2.21",
        "53ca085f4a150f703f49e1aabd935bd03b43e1ea3d55d135438292af22cef56b",
    ),
    "jackson-core": (
        "2.21.7",
        "8c5623b98f32d5f7e1287ff61ed50e08ab7b11381e991fff89327faabba42261",
    ),
    "jackson-databind": (
        "2.21.7",
        "1290c2795e93e8a6861a6c4d9ff0d844d32f5ea178362cb2721edf5561e828b1",
    ),
}


def patch_addon() -> None:
    manifest_name = "ZapAddOn.xml"
    replacements = {
        f"libs/{artifact}-2.19.1.jar": f"libs/{artifact}-{version}.jar"
        for artifact, (version, _) in PATCHED_JARS.items()
    }
    with TemporaryDirectory(dir=ADDON.parent) as work:
        patched = Path(work) / ADDON.name
        with ZipFile(ADDON) as original, ZipFile(patched, "w", ZIP_DEFLATED) as output:
            if not replacements.keys() <= set(original.namelist()):
                raise RuntimeError("ZAP database add-on changed. Review the Jackson override.")

            manifest = original.read(manifest_name)
            for old_path, new_path in replacements.items():
                old_lib = f"<lib>{old_path}</lib>".encode()
                if manifest.count(old_lib) != 1:
                    raise RuntimeError(f"Unexpected add-on manifest entry for {old_path}")
                manifest = manifest.replace(old_lib, f"<lib>{new_path}</lib>".encode())

            for entry in original.infolist():
                if entry.filename in replacements:
                    continue
                content = manifest if entry.filename == manifest_name else original.read(entry)
                output.writestr(entry, content)

            for artifact, (version, expected_hash) in PATCHED_JARS.items():
                filename = f"{artifact}-{version}.jar"
                with urlopen(f"{MAVEN}/{artifact}/{version}/{filename}", timeout=30) as response:
                    jar = response.read()
                if sha256(jar).hexdigest() != expected_hash:
                    raise RuntimeError(f"Checksum mismatch for {filename}")
                output.writestr(f"libs/{filename}", jar)

        patched.chmod(ADDON.stat().st_mode & 0o777)
        patched.replace(ADDON)


if __name__ == "__main__":
    patch_addon()
