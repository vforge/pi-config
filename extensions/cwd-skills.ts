/**
 * CWD Skills — Load skills from the remote `<cwd>/.agents/skills/` in SSH mode
 *
 * Pi's resource loader already discovers `.agents/skills/` locally (for
 * trusted projects), but it reads with Node.js `fs`, so in SSH mode it sees the
 * local machine instead of the remote one. This extension fills that gap: when
 * the ssh extension is active, it reads `<remote cwd>/.agents/skills/<name>/SKILL.md`
 * over SSH and injects the content into the system prompt.
 *
 * In local mode it does nothing; pi's native loader handles `.agents/skills/`.
 *
 * ## Skill directory layout
 *
 * ```
 * .agents/skills/
 * ├── my-skill/
 * │   └── SKILL.md
 * └── another-skill/
 *     └── SKILL.md
 * ```
 *
 * ## Why before_agent_start instead of resources_discover?
 * `resources_discover` returns paths for pi's resource loader, which reads
 * them with local `fs` and gets the local cwd, so it cannot load remote files.
 * `before_agent_start` lets us read over SSH and edit the system prompt.
 *
 * ## Related extensions
 *
 * - **ssh.ts** — Provides remote tool operations; publishes SSH config
 * - **ssh-state.ts** — Shared state module for cross-extension communication
 * - **list-skills.ts** — `/skills` command that also lists remote skills
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { getSshConfig } from "./ssh/state";

const SKILLS_MARKER = "<!-- cwd-skills -->";
let skillsInjected = false;

export default function (pi: ExtensionAPI) {
  pi.on("before_agent_start", async (event) => {
    // Inject only once per session, and skip if already present in prompt
    if (skillsInjected) return;
    if (event.systemPrompt.includes(SKILLS_MARKER)) return;

    const ssh = getSshConfig();
    if (!ssh) return;

    const rawSkillsDir = path.join(ssh.remoteCwd, ".agents", "skills");
    const skillsDir = JSON.stringify(rawSkillsDir);
    // Find SKILL.md in subdirectories and read their content
    const cmd = `test -d ${skillsDir} && while IFS= read -r f; do dir="\$(dirname "$f" | sed 's|${rawSkillsDir}/||')"; echo "=== $dir ==="; cat "$f"; echo; done < <(find ${skillsDir} \\( -name "SKILL.md" -o -name "skill.md" \\) -type f 2>/dev/null | sort)`;
    const result = spawnSync("ssh", [ssh.remote, cmd], {
      encoding: "utf8",
      timeout: 10000,
    });

    if (result.error || result.status !== 0 || !result.stdout?.trim()) {
      return;
    }

    skillsInjected = true;
    const injected = `\n${SKILLS_MARKER}\n## Skills from .agents/skills/ (remote)\n\n${result.stdout.trim()}\n`;
    return { systemPrompt: event.systemPrompt + injected };
  });

  // Reset injection flag on session start (new session, reload, etc.)
  pi.on("session_start", () => {
    skillsInjected = false;
  });
}
