"""Read-only project instruction checks, not application/security acceptance.

Uses the Python standard library only. Does not call OpenCode, run commands,
load credentials, fetch links, install packages or change any files.
"""

import argparse
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit


PROJECT_SKILLS = (
    "gokeya-marketplace-engineering",
    "gokeya-payment-engineering",
    "gokeya-ai-agent-engineering",
    "gokeya-security-and-privacy",
    "gokeya-brand-and-product-design",
)
REQUIRED_DOCUMENTS = (
    "docs/engineering/STACK.md",
    "docs/engineering/SKILL_TASK_MAP.md",
    "docs/engineering/SKILL_AUDIT.md",
    "docs/engineering/SKILL_VERIFICATION.md",
)
POLICY_MARKERS = (
    *PROJECT_SKILLS,
    "5% commission",
    "eligible discounted product subtotal",
    "Processing fees are merchant-paid",
    "delivery charges are separate",
    "48 hours after backend-verified delivery",
    "does not authorize or initiate payout",
    "No unauthorized escrow/custody",
    "no unrestricted database/payment/admin access",
    "No automatic paid fallback/spending",
    "unfinished agents cannot be enabled",
    "spec-driven-development",
    "planning-and-task-breakdown",
    "incremental-implementation",
    "test-driven-development",
    "code-review-and-quality",
    "current official documentation/changelog",
    "not resumption of AI Phase 1 implementation",
)


def metadata(text):
    """Read the single-line metadata subset used by our five project skills."""
    header = re.match(r"\A---\s*\n(.*?)\n---(?:\s*\n|$)", text, re.S)
    if not header:
        return {}
    result = {}
    for key in ("name", "description"):
        match = re.search(rf"^{key}:[ \t]*(.*)$", header.group(1), re.M)
        if match:
            result[key] = match.group(1).strip().strip("\"'")
    return result


def local_links(text):
    """Extract ordinary Markdown links; exclude code examples and remote URLs."""
    text = re.sub(r"(?ms)^```[^\n]*\n.*?^```[^\n]*(?:\n|$)", "", text)
    for target in re.findall(r"(?<!!)\[[^\]]+\]\(([^\s)]+)\)", text):
        parts = urlsplit(target)
        if not parts.scheme and not parts.netloc and parts.path:
            yield unquote(parts.path)


def verify(root):
    root = Path(root).resolve()
    errors = []
    documents = set()
    skill_count = 0
    for skill_id in PROJECT_SKILLS:
        target = root / ".opencode/skills" / skill_id / "SKILL.md"
        if not target.is_file():
            errors.append(f"Missing project skill: {skill_id}")
            continue
        skill_count += 1
        documents.add(target)
        fields = metadata(target.read_text(encoding="utf-8"))
        if fields.get("name") != skill_id or not fields.get("description", "").strip():
            errors.append(f"Invalid name/description metadata: {skill_id}")
        documents.update(p for p in target.parent.rglob("*.md") if p.is_file())

    for name in ("AGENTS.md", *REQUIRED_DOCUMENTS):
        target = root / name
        if not target.is_file():
            errors.append(f"Missing instruction document: {name}")
        else:
            documents.add(target)

    link_count = 0
    for target in sorted(documents):
        if not target.resolve().is_relative_to(root):
            errors.append(f"Instruction document outside project: {target.name}")
            continue
        text = target.read_text(encoding="utf-8")
        label = target.relative_to(root).as_posix()
        for reference in local_links(text):
            link_count += 1
            resolved = (target.parent / reference).resolve()
            if not resolved.is_relative_to(root):
                errors.append(f"Link outside project: {label}: {reference}")
            elif not resolved.exists():
                errors.append(f"Missing local link: {label}: {reference}")

    instructions = root / "AGENTS.md"
    if instructions.is_file():
        normalized = " ".join(instructions.read_text(encoding="utf-8").replace("**", "").split())
        for marker in POLICY_MARKERS:
            if marker.casefold() not in normalized.casefold():
                errors.append(f"Missing AGENTS.md policy marker: {marker}")

    return {
        "status": "FAIL" if errors else "PASS",
        "projectSkillCount": skill_count,
        "markdownDocumentsChecked": len(documents),
        "localLinksChecked": link_count,
        "policyMarkersChecked": len(POLICY_MARKERS),
        "errors": errors,
        "limitations": "Static metadata/link/policy-marker checks only; no runtime loading, application tests or security certification.",
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[4])
    args = parser.parse_args()
    try:
        result = verify(args.root)
    except (OSError, UnicodeError, ValueError) as error:
        result = {"status": "FAIL", "errors": [f"Unable to inspect instructions: {type(error).__name__}"]}
    print(json.dumps(result, indent=2))
    return 0 if result["status"] == "PASS" else 1


if __name__ == "__main__":
    raise SystemExit(main())
