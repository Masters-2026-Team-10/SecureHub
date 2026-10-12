#!/bin/sh
# Validates SecureHub's local agent skills and their APM deployment.
# Source of truth: .apm/skills/<name>/. APM deploys to .claude/skills (Claude),
# .agents/skills (Codex, Cursor, OpenCode) and .kiro/skills (Kiro), rewriting
# relative links to point back at the source, so copies are checked for
# presence and resolvable links rather than byte equality.
set -eu
cd "$(dirname "$0")/.."

python3 - <<'PY'
import os, re, sys

SOURCE = ".apm/skills"
TARGETS = [".claude/skills", ".agents/skills", ".kiro/skills"]
LINK = re.compile(r"\]\(([^)#\s]+)\)")
errors = []
lock = open("apm.lock.yaml", encoding="utf-8").read()
local_section = lock.split("local_deployed_files:", 1)[-1].split("local_deployed_file_hashes:", 1)[0]

def broken_links(path):
    text = open(path, encoding="utf-8").read()
    base = os.path.dirname(path)
    return [l for l in LINK.findall(text)
            if not l.startswith(("http://", "https://", "mailto:"))
            and not os.path.exists(os.path.normpath(os.path.join(base, l)))]

skills = sorted(d for d in os.listdir(SOURCE) if os.path.isdir(os.path.join(SOURCE, d)))
for name in skills:
    skill = os.path.join(SOURCE, name, "SKILL.md")
    if not os.path.isfile(skill):
        errors.append(f"{name}: missing SKILL.md"); continue
    text = open(skill, encoding="utf-8").read()
    front = re.match(r"^---\n(.*?)\n---\n", text, re.S)
    if not front:
        errors.append(f"{name}: SKILL.md has no front matter"); continue
    if not re.search(rf"^name: {re.escape(name)}$", front.group(1), re.M):
        errors.append(f"{name}: front-matter name must equal the folder name")
    if not re.search(r"^description: \S.{20,}$", front.group(1), re.M):
        errors.append(f"{name}: description missing or too short")
    if text.count("\n") > 500:
        errors.append(f"{name}: SKILL.md is over 500 lines")
    if re.search(r"\[TODO|TODO:", text):
        errors.append(f"{name}: unresolved TODO")
    if not os.path.isfile(os.path.join(SOURCE, name, "agents", "openai.yaml")):
        errors.append(f"{name}: missing agents/openai.yaml")
    errors += [f"{name}: broken link {l}" for l in broken_links(skill)]
    for target in TARGETS:
        deployed = os.path.join(target, name, "SKILL.md")
        if not os.path.isfile(deployed):
            errors.append(f"{name}: not deployed to {target} (run apm install)")
            continue
        errors += [f"{deployed}: broken link {l}" for l in broken_links(deployed)]
        if f"- {target}/{name}/SKILL.md" not in local_section:
            errors.append(f"{name}: {target} copy is not recorded in apm.lock.yaml (run apm install)")

for target in TARGETS:
    if not os.path.isdir(target):
        continue
    for name in os.listdir(target):
        if name.startswith("securehub-") and name not in skills:
            errors.append(f"{target}/{name}: deployed SecureHub skill has no source in {SOURCE}")

if errors:
    print("Skill validation failed:\n- " + "\n- ".join(errors), file=sys.stderr)
    sys.exit(1)
print(f"{len(skills)} SecureHub skills valid and deployed to {len(TARGETS)} folders.")
PY
