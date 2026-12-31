#!/usr/bin/env python3
"""IM-02 verification staging; no network, no source rewriting or runtime donor dependency."""
import argparse
import hashlib
import io
import json
import pathlib
import posixpath
import re
import subprocess
import shutil
import tarfile

DONOR = "0c03432cad43412ec6c0c34e3d4da912c6d5754c"
# Preserve original paths for dynamic import, fetch, workers and relative assets.
ROOTS = (
    "pipetools/js/iso3d", "src/iso3d", "pipetools/js/loaders",
    "pipetools/js/mobileDialControl.js", "pipetools/js/mobileDialModel.js",
    "pipetools/js/pipespecFilters.js", "pipetools/vendor/rust-pipe-stress",
    "pipetools/data/iso-materials", "pipetools/data/iso-pdf",
    "pipetools/data/samples", "pipetools/data/db-index.json",
    "data/normalized", "pipetools/pipetools.css",
    "pipetools/pipetools-overrides.css", "pipetools/mobileWorkbench.css",
    "pipetools/mobileDialWorkbench.css", "pipetools/iso3dWorkbench.css",
    "pipetools/iso3dModelTable.css",
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("donor_checkout", type=pathlib.Path)
    parser.add_argument("output", type=pathlib.Path)
    args = parser.parse_args()
    if args.output.exists():
        raise SystemExit("Use a new output directory; existing source is never overwritten.")
    repo = args.donor_checkout.resolve()
    git = lambda *opts: subprocess.check_output(["git", "-C", str(repo), *opts])
    if git("rev-parse", DONOR).decode().strip() != DONOR:
        raise SystemExit("Pinned donor commit is unavailable.")
    archive = git("archive", DONOR, *ROOTS)
    records = []
    staged = {}
    args.output.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(archive)) as files:
        for entry in files:
            if not entry.isfile():
                continue
            rel = pathlib.PurePosixPath(entry.name)
            if rel.is_absolute() or ".." in rel.parts:
                raise ValueError(f"Unsafe entry: {entry.name}")
            data = files.extractfile(entry).read()
            staged[str(rel)] = data
    imports = re.compile(rb"(?:from\s*|import\s*\(\s*|import\s*)['\"](\.[^'\"]+)['\"]")
    queue = list(staged)
    while queue:
        path = queue.pop()
        if not path.endswith((".js", ".mjs")):
            continue
        for ref in imports.findall(staged[path]):
            target = posixpath.normpath(posixpath.join(posixpath.dirname(path), ref.decode()))
            if target.startswith("../") or target.startswith("/"):
                raise ValueError(f"Outside donor tree: {target}")
            if target not in staged:
                staged[target] = git("show", f"{DONOR}:{target}")
                queue.append(target)
    for path, data in staged.items():
        dest = args.output.joinpath(*pathlib.PurePosixPath(path).parts)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
        records.append({"path": path, "bytes": len(data),
                        "sha256": hashlib.sha256(data).hexdigest()})
    manifest = {"donor": DONOR, "files": sorted(records, key=lambda r: r["path"])}
    (args.output / "source-manifest.json").write_text(json.dumps(manifest, indent=2)+"\n")
    host = pathlib.Path(__file__).resolve().parents[1] / "vendor/iso-draw/pipetools"
    for name in ("index.html", "iso-host.js", "sa-iso-measure.js"):
        entry = host / name
        dest = args.output / "pipetools" / entry.name
        if dest.exists():
            raise ValueError(f"Host entry would overwrite donor source: {dest}")
        shutil.copyfile(entry, dest)
    print(f"Staged {len(records)} verified source files, {sum(r['bytes'] for r in records):,} bytes")


if __name__ == "__main__":
    main()
