"""Rebuild each product's kit manifest and download zip from site/products/<name>/kit/.

Run after changing any kit file:  python3 tools/build_kits.py
Writes site/products/<name>/kit/manifest.json and site/downloads/<name>-kit.zip.
"""
import hashlib
import json
import zipfile
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / "site"
PRODUCTS = ["ptadsp", "fish", "chicken", "pivoteye"]
FIXED_TIME = (2026, 1, 1, 0, 0, 0)  # stable timestamps so unchanged kits give identical zips


def kit_files(kit: Path):
    return sorted(
        (p for p in kit.rglob("*") if p.is_file() and p.name != "manifest.json"),
        key=lambda p: p.relative_to(kit).as_posix().lower(),
    )


def build(name: str):
    kit = SITE / "products" / name / "kit"
    files = kit_files(kit)
    manifest = {
        "files": [
            {
                "bytes": p.stat().st_size,
                "path": p.relative_to(kit).as_posix(),
                "sha256": hashlib.sha256(p.read_bytes()).hexdigest(),
            }
            for p in files
        ],
        "product": name,
    }
    (kit / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    out = SITE / "downloads" / f"{name}-kit.zip"
    out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for p in files:
            info = zipfile.ZipInfo(f"{name}-kit/{p.relative_to(kit).as_posix()}", FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if p.suffix == ".sh" else 0o644) << 16
            z.writestr(info, p.read_bytes())
    print(f"{name}: {len(files)} files -> {out.relative_to(SITE.parent)}")


if __name__ == "__main__":
    for n in PRODUCTS:
        build(n)
