"""Check a pristine template tree, not a configured product or agent behavior."""

import argparse
import json
import re
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

SOURCE = Path(__file__).resolve().parents[2]
MANIFEST = ".harness/distribution.json"
ROOT_FILES = {"AGENTS.md", "CLAUDE.md", "GEMINI.md", "README.md", "VERSION",
              "CHANGELOG.md", ".gitignore", ".gitattributes"}
NEUTRAL = {"README.md": ".harness/templates/readme.md",
           "docs/project.md": ".harness/templates/project.md",
           "specs/index.md": ".harness/templates/catalog.md",
           "docs/decisions.md": ".harness/templates/decisions.md"}
CONTEXTUAL_TEMPLATES = {f".harness/templates/{name}.md" for name in ("spec", "tasks", "evidence")}


def relative(value):
    if not isinstance(value, str) or not value or "\\" in value:
        raise ValueError(f"Invalid relative path: {value!r}")
    path = PurePosixPath(value)
    if path.is_absolute() or any(part in {".", ".."} for part in value.split("/")) or ":" in value:
        raise ValueError(f"Invalid relative path: {value!r}")
    return path


def load_manifest(root):
    data = json.loads((root / MANIFEST).read_text(encoding="utf-8"))
    files = data.get("files")
    if data.get("version") != 1 or not isinstance(files, dict) or not files:
        raise ValueError("Invalid distribution manifest")
    for target, source in files.items():
        target_path, source_path = relative(target), relative(source)
        if source_path.parts[0] == "specs" or re.search(r"SDD-\d+", source, re.I):
            raise ValueError(f"Development history cannot be promoted: {source}")
        allowed = (target in ROOT_FILES or target in {"docs/project.md", *NEUTRAL}
                   or target_path.parts[0] in {".agents", ".claude", ".harness"})
        if not allowed or re.search(r"SDD-\d+", target, re.I):
            raise ValueError(f"Not a reusable distribution path: {target}")
    required = {MANIFEST, "AGENTS.md", "README.md", "docs/project.md", *NEUTRAL,
                ".agents/skills/sdd/SKILL.md", ".claude/skills/sdd/SKILL.md"}
    if not required <= files.keys():
        raise ValueError(f"Missing manifest entries: {sorted(required - files.keys())}")
    for target, template in NEUTRAL.items():
        if files.get(target) != template or template not in files:
            raise ValueError(f"Use the neutral template for {target}")
    return files


def check(root):
    root = Path(root).resolve()
    files = load_manifest(root)
    observed = set()
    for path in root.rglob("*"):
        name = path.relative_to(root).as_posix()
        if name == ".git" or name.startswith(".git/"):
            continue
        if path.is_symlink():
            raise ValueError(f"Symlink not allowed in distribution: {name}")
        if path.is_file():
            observed.add(name)
        elif path.is_dir() and not any(item.startswith(name + "/") for item in files):
            raise ValueError(f"Unexpected directory in distribution: {name}")
    if observed != files.keys():
        raise ValueError(f"Unexpected files: {sorted(observed - files.keys())}; missing: {sorted(files.keys() - observed)}")
    for target, template in NEUTRAL.items():
        if (root / target).read_bytes() != (root / template).read_bytes():
            raise ValueError(f"Non-neutral initial document: {target}")
    catalog = (root / "specs/index.md").read_text(encoding="utf-8")
    if re.search(r"^\|\s*[A-Z][A-Z0-9_-]*-\d+\s*\||SDD-\d+", catalog, re.M):
        raise ValueError("The initial catalog contains features")
    decisions = (root / "docs/decisions.md").read_text(encoding="utf-8")
    if re.search(r"^##\s+DEC-\d+", decisions, re.M):
        raise ValueError("The initial product inherits a decision")
    for name in sorted(files):
        if not name.endswith(".md") or name in CONTEXTUAL_TEMPLATES:
            continue
        text = (root / name).read_text(encoding="utf-8")
        for target in re.findall(r"\]\(([^)\n]+)\)", text):
            target = target.strip("<>")
            url = urlsplit(target)
            if url.scheme or url.netloc or not url.path:
                continue
            # Neutral sources are copied verbatim; resolve their links at the destination.
            effective_name = next((target_name for target_name, template in NEUTRAL.items()
                                   if template == name), name)
            resolved = ((root / effective_name).parent / unquote(url.path)).resolve()
            if not resolved.is_relative_to(root) or not resolved.exists():
                raise ValueError(f"Broken local link: {name}: {target}")
    return {"files": len(files), "catalog": "empty", "initial_decisions": "neutral", "initial_context": "neutral",
            "local_links": "pass", "scope": "pristine distribution tree, not native activation"}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", nargs="?", type=Path, default=SOURCE)
    args = parser.parse_args()
    try:
        result = check(args.root)
    except (ValueError, OSError) as error:
        parser.exit(1, f"{error}\n")
    print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
