"""Run every kit's Python tests (any file named test_*.py under site/products/*/kit/).
Each test file runs in its own folder, the way a builder would run it from the unzipped kit."""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
failed = []
for test in sorted(ROOT.glob("site/products/*/kit/**/test_*.py")):
    rel = test.relative_to(ROOT)
    print(f"\n=== {rel}", flush=True)
    result = subprocess.run([sys.executable, test.name], cwd=test.parent, capture_output=True, text=True)
    tail = (result.stderr or result.stdout).strip().splitlines()[-3:]
    print("\n".join(tail))
    if result.returncode:
        print(result.stdout[-3000:], result.stderr[-3000:])
        failed.append(str(rel))
    for cache in test.parent.glob("__pycache__"):
        for f in cache.iterdir():
            f.unlink()
        cache.rmdir()
if failed:
    sys.exit("Failed: " + ", ".join(failed))
print("\nAll kit tests passed.")
