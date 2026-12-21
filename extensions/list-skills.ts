/**
 * List Skills — `/skills` command
 *
 * Lists all active skills. In SSH mode it also lists skills from the remote
 * `<cwd>/.agents/skills/` (which cwd-skills.ts injects), since pi's native
 * loader only sees the local machine. Supports interactive (TUI), print (`-p`),
 * and RPC output modes.
 *
 * ## Usage
 *
 * ```bash
 * pi "/skills"              # Interactive mode — shows skills in a widget panel
 * pi -p "/skills"           # Print mode — outputs to stdout
 * pissh user@host:/path -p "/skills"   # SSH mode, includes remote skills
 * ```
 *
 * ## Output format
 *
 * ```
 * Loaded skills:
 *   • my-global-skill — Description from pi's native Skill.description field
 *
 * Skills from .agents/skills/ (remote):
 *   • huggingface-download — Use this skill when the user wants a Hugging Face model repo mirrored...
 *
 * 2 skill(s) loaded
 * ```
 *
 * Pi-loaded skills (~/.pi/agent/skills/, ~/.agents/skills/, local
 * .agents/skills/, packages) use `Skill.description` from
 * `getSystemPromptOptions()`. Remote skills use the SKILL.md frontmatter
 * `description:` (or the first body line without frontmatter), truncated to
 * 140 characters.
 *
 * ## Related extensions
 *
 * - **cwd-skills.ts** — Injects remote .agents/skills/ content into the system prompt
 * - **ssh.ts** — Provides remote tool operations; publishes SSH config
 * - **ssh-state.ts** — Shared state module for cross-extension communication
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { getSshConfig } from "./ssh/state";

let showWidget = false;

/**
 * Remote script (run with `bash -s -- <dir>`): prints `name<TAB>description`
 * for each `<dir>/<name>/SKILL.md`. The description is the frontmatter
 * `description:` field (quoted, plain, or `>`/`|` block), falling back to the
 * first non-heading body line for files without frontmatter.
 */
const DESCRIBE_SKILLS = String.raw`
dir="$1"
[ -d "$dir" ] || exit 0
find "$dir" -mindepth 2 -maxdepth 2 \( -name SKILL.md -o -name skill.md \) -type f 2>/dev/null | sort |
while IFS= read -r f; do
  desc=$(awk '
    NR == 1 && /^---[ \t]*$/ { fm = 1; next }
    fm && block && /^[ \t]/ { sub(/^[ \t]+/, ""); acc = acc (acc ? " " : "") $0; next }
    fm && block { print acc; exit }
    fm && /^---[ \t]*$/ { fm = 0; next }
    fm && /^description:/ {
      sub(/^description:[ \t]*/, "")
      if ($0 ~ /^[>|]/) { block = 1; next }
      gsub(/^["\047]|["\047][ \t]*$/, ""); print; exit
    }
    fm { next }
    NF && !/^#/ { print; exit }
  ' "$f")
  printf "%s\t%s\n" "$(basename "$(dirname "$f")")" "$desc"
done
`;

export default function (pi: ExtensionAPI) {
  pi.registerCommand("skills", {
    description: "List all active skills",
    handler: async (_args, ctx) => {
      const lines: string[] = [];

      // ── Show skills loaded by pi's resource loader ────────────────
      const options = ctx.getSystemPromptOptions();
      const loadedSkills = options.skills ?? [];
      if (loadedSkills.length > 0) {
        lines.push("Loaded skills:");
        for (const skill of loadedSkills) {
          const name = skill.name ?? "(unnamed)";
          const desc = skill.description?.slice(0, 120) ?? "";
          lines.push(`  \u2022 ${name}${desc ? ` \u2014 ${desc}` : ""}`);
        }
      }

      // ── Discover remote skills from .agents/skills/ (SSH mode) ────
      const ssh = getSshConfig();
      interface SkillEntry { name: string; desc?: string; }
      const cwdSkills: SkillEntry[] = [];

      if (ssh) {
        const skillsDir = path.join(ssh.remoteCwd, ".agents", "skills");
        // One round trip for every skill: the script arrives on stdin
        const r = spawnSync("ssh", [ssh.remote, "bash", "-s", "--", JSON.stringify(skillsDir)], {
          input: DESCRIBE_SKILLS, encoding: "utf8", timeout: 10000,
        });
        if (!r.error && r.status === 0) {
          for (const line of r.stdout.split("\n").filter(Boolean)) {
            const [name, desc = ""] = line.split("\t");
            cwdSkills.push({ name, desc: desc.trim().slice(0, 140) || undefined });
          }
        }
      }

      // ── Show remote skills with descriptions ──────────────────────
      if (cwdSkills.length > 0) {
        lines.push("");
        lines.push("Skills from .agents/skills/ (remote):");
        for (const skill of cwdSkills) {
          const desc = skill.desc ? ` \u2014 ${skill.desc}` : "";
          lines.push(`  \u2022 ${skill.name}${desc}`);
        }
      }

      // ── Output: print mode → stdout, TUI mode → widget + notify ──
      if (lines.length === 0) {
        if (ctx.mode === "print") console.log("No skills loaded.");
        else ctx.ui.notify("No skills loaded.", "info");
        return;
      }

      const totalSkills = loadedSkills.length + cwdSkills.length;
      if (ctx.mode === "print") {
        console.log(lines.join("\n"));
        console.log(`\n${totalSkills} skill(s) loaded`);
      } else {
        showWidget = true;
        ctx.ui.setWidget("list-skills", lines);
        ctx.ui.notify(`${totalSkills} skill(s) loaded`, "info");
      }
    },
  });

  // Clear the widget on next user input so it doesn't stick around
  pi.on("input", (_event, ctx) => {
    if (showWidget) {
      showWidget = false;
      ctx.ui.setWidget("list-skills", undefined);
    }
  });
}
