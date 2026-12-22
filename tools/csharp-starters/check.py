"""Runs every reference solution through its harness, with the judge's script.

Needs `csharp-run` on the PATH; the image has it:
    docker run --rm -v "$PWD":/w -w /w ascend-csharp:latest ... (or a local copy)
Also checks that the untouched stub compiles, since that's what a student runs
first. Usage: python3 check.py [prefix command...]
"""
import os
import subprocess
import sys
import tempfile

from starters import ALL

prefix = sys.argv[1:]
failures = 0
for slug, s in ALL.items():
    for kind in ("solution", "stub"):
        with tempfile.TemporaryDirectory() as tmp:
            with open(os.path.join(tmp, "solution.cs"), "w") as f:
                # Same join as buildExecutable in the judge.
                f.write(s[kind].rstrip("\n") + "\n\n" + s["harness"])
            for given, expected in s["samples"]:
                r = subprocess.run([*prefix, "csharp-run", "solution.cs"], cwd=tmp, input=given, capture_output=True, text=True)
                ok = r.stdout.strip() == expected if kind == "solution" else "error CS" not in r.stderr
                if not ok:
                    failures += 1
                    print(f"FALHOU {slug} ({kind})\n{r.stdout}{r.stderr[:600]}")
print(f"{len(ALL)} desafios, {failures} falhas")
sys.exit(1 if failures else 0)
