/**
 * List Skills — `/skills` command
 *
 * Lists every skill pi has loaded, with its description. In SSH mode that
 * includes the remote `<cwd>/.agents/skills/` (registered by cwd-skills.ts),
 * marked `(remote)`. Supports interactive (TUI), print (`-p`), and RPC modes.
 *
 * ## Usage
 *
 * ```bash
 * pi "/skills"              # Interactive mode — shows skills in a widget panel
 * pi -p "/skills"           # Print mode — outputs to stdout
 * pissh user@host:/path -p "/skills"   # SSH mode, includes remote skills
 * ```
 *
 * ## Related extensions
 *
 * - **cwd-skills.ts** — Registers remote .agents/skills/ as pi skills
 * - **ssh.ts** — Provides remote tool operations; publishes SSH config
 * - **ssh-state.ts** — Shared state module for cross-extension communication
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { getSshConfig } from "./ssh/state";

let showWidget = false;

export default function (pi: ExtensionAPI) {
  pi.registerCommand("skills", {
    description: "List all active skills",
    handler: async (_args, ctx) => {
      const skills = ctx.getSystemPromptOptions().skills ?? [];
      const cache = getSshConfig()?.skillsCache;

      if (skills.length === 0) {
        if (ctx.mode === "print") console.log("No skills loaded.");
        else ctx.ui.notify("No skills loaded.", "info");
        return;
      }

      // Remote skills first: the TUI widget truncates after a few lines
      const isRemote = (s: { filePath?: string }) => !!cache && !!s.filePath?.startsWith(`${cache}/`);
      const remoteCount = skills.filter(isRemote).length;
      const ordered = [...skills.filter(isRemote), ...skills.filter((s) => !isRemote(s))];

      const lines = ["Loaded skills:"];
      for (const skill of ordered) {
        const desc = skill.description?.slice(0, 120) ?? "";
        lines.push(`  \u2022 ${skill.name ?? "(unnamed)"}${isRemote(skill) ? " (remote)" : ""}${desc ? ` \u2014 ${desc}` : ""}`);
      }

      const summary = `${skills.length} skill(s) loaded${cache ? `, ${remoteCount} remote` : ""}`;
      if (ctx.mode === "print") {
        console.log(lines.join("\n"));
        console.log(`\n${summary}`);
      } else {
        showWidget = true;
        ctx.ui.setWidget("list-skills", lines);
        ctx.ui.notify(summary, "info");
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
