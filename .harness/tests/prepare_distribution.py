"""Prepare a clean main candidate without modifying branches, commits or source."""

import argparse
import shutil
from pathlib import Path

from check_distribution import SOURCE, check, load_manifest


def prepare(destination, source=SOURCE):
    destination, source = Path(destination).resolve(), Path(source).resolve()
    if destination.exists():
        raise FileExistsError("Destination exists; preserve it and choose a new directory.")
    files = load_manifest(source)
    for name in files.values():
        item = source / name
        if not item.is_file() or item.is_symlink() or not item.resolve().is_relative_to(source):
            raise ValueError(f"Missing or unsafe source: {name}")
    destination.mkdir(parents=True)
    for target, name in files.items():
        output = destination / target
        output.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source / name, output)
    return check(destination)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    try:
        result = prepare(args.output)
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")
    print(f"Prepared {result['files']} files in {args.output}; neutral catalog and local links checked.")


if __name__ == "__main__":
    main()
