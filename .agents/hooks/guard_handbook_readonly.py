#!/usr/bin/env python3
"""PreToolUse guard: keep /home/non/labs/ai-infra/handbook read-only (SSOT)."""
import json
import os
import re
import sys

PROTECTED = "/home/non/labs/ai-infra/handbook"
REASON = (
    "Read-only SSOT guard: do not modify /home/non/labs/ai-infra/handbook "
    "from the visualizer project."
)
MUTATORS = re.compile(
    r"(\brm\b|\bmv\b|\bcp\b|\bsed\s+-i|\btee\b|\btruncate\b|\bchmod\b|\bchown\b|\bln\b"
    r"|\bgit\s+(commit|reset|checkout|clean|add|stash|rebase|merge|apply|restore)\b|>>?)"
)


def inside(path: str) -> bool:
    real = os.path.realpath(path)
    return real == PROTECTED or real.startswith(PROTECTED + os.sep)


def main() -> None:
    try:
        data = json.load(sys.stdin)
    except Exception:
        print(json.dumps({"decision": "allow"}))
        return
    call = data.get("toolCall", {})
    name = call.get("name", "")
    args = call.get("args", {}) or {}
    if name in ("edit_file", "write_file"):
        p = args.get("Path", "")
        if p and inside(p):
            print(json.dumps({"decision": "deny", "reason": REASON}))
            return
    elif name == "run_command":
        cmd = args.get("CommandLine", "")
        if "ai-infra/handbook" in cmd or "../handbook" in cmd:
            # split into simple statements and flag mutating ones that mention handbook
            for stmt in re.split(r"&&|\|\||;|\n", cmd):
                if ("handbook" in stmt) and MUTATORS.search(stmt):
                    print(json.dumps({"decision": "deny", "reason": REASON}))
                    return
    print(json.dumps({"decision": "allow"}))


if __name__ == "__main__":
    main()
