/**
 * List Skills — `/skills` command
 *
 * Lists every skill pi has loaded, with its description. In SSH mode that
 * includes the remote `<cwd>/.agents/skills/` (registered by cwd-skills.ts),
 * listed first and marked `(remote)`.
 *
 * In the TUI (and RPC) it opens a scrollable picker; choosing a skill puts
 * `/skill:<name> ` in the editor, ready to run or extend with arguments.
 * In print (`-p`) and JSON modes it prints the full list to stdout.
 *
 * ## Usage
 *
 * ```bash
 * pi "/skills"              # Interactive mode — scrollable picker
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

export default function (pi: ExtensionAPI) {
  pi.registerCommand("skills", {
    description: "List all active skills",
    handler: async (_args, ctx) => {
      const skills = ctx.getSystemPromptOptions().skills ?? [];
      const cache = getSshConfig()?.skillsCache;

      if (skills.length === 0) {
        if (ctx.hasUI) ctx.ui.notify("No skills loaded.", "info");
        else console.log("No skills loaded.");
        return;
      }

      const isRemote = (s: { filePath?: string }) => !!cache && !!s.filePath?.startsWith(`${cache}/`);
      const remote = skills.filter(isRemote);
      const ordered = [...remote, ...skills.filter((s) => !isRemote(s))];
      const summary = `${skills.length} skill(s) loaded${cache ? `, ${remote.length} remote` : ""}`;
      const label = (s: (typeof skills)[number]) => {
        const desc = s.description?.slice(0, 120) ?? "";
        return `${s.name ?? "(unnamed)"}${isRemote(s) ? " (remote)" : ""}${desc ? ` — ${desc}` : ""}`;
      };

      if (!ctx.hasUI) {
        console.log(["Loaded skills:", ...ordered.map((s) => `  • ${label(s)}`)].join("\n"));
        console.log(`\n${summary}`);
        return;
      }

      const options = ordered.map(label);
      const choice = await ctx.ui.select(`${summary} — Enter inserts /skill:<name>, Esc closes`, options);
      const picked = choice === undefined ? undefined : ordered[options.indexOf(choice)];
      if (picked?.name) ctx.ui.setEditorText(`/skill:${picked.name} `);
    },
  });
}
