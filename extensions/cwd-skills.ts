/**
 * CWD Skills — Register the remote `<cwd>/.agents/skills/` as pi skills in SSH mode
 *
 * Pi's resource loader discovers `.agents/skills/` locally, but it reads with
 * Node.js `fs`, so in SSH mode it never sees the remote machine. This extension
 * copies every remote `<remoteCwd>/.agents/skills/<name>/SKILL.md` into a local
 * mirror (created by the ssh extension) and returns it from `resources_discover`.
 * Pi then treats them as ordinary skills: they show in `/skills`, work with
 * `/skill:name`, and the model loads them on demand.
 *
 * Only SKILL.md files are mirrored. When the model reads a skill's supporting
 * files by path, the ssh extension maps the mirror path back to the remote
 * `.agents/skills/` directory, so those files are read from the remote host.
 *
 * In local mode it does nothing; pi's native loader handles `.agents/skills/`.
 *
 * ## Related extensions
 *
 * - **ssh.ts** — Resolves the remote cwd, creates the mirror, maps its paths
 * - **ssh-state.ts** — Shared state module for cross-extension communication
 * - **list-skills.ts** — `/skills` command
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import * as fs from "node:fs";
import * as path from "node:path";
import { spawnSync } from "node:child_process";
import { getSshConfig } from "./ssh/state";

const shQuote = (value: string) => `'${value.replace(/'/g, `'"'"'`)}'`;

export default function (pi: ExtensionAPI) {
  pi.on("resources_discover", async () => {
    const ssh = getSshConfig();
    if (!ssh) return;

    // Refresh the mirror (also on /reload)
    fs.rmSync(ssh.skillsCache, { recursive: true, force: true });
    fs.mkdirSync(ssh.skillsCache, { recursive: true });

    const remoteDir = shQuote(path.posix.join(ssh.remoteCwd, ".agents", "skills"));
    const pack = spawnSync("ssh", [ssh.remote,
      `cd ${remoteDir} 2>/dev/null || exit 0; find . -mindepth 2 -maxdepth 2 -name SKILL.md | tar -cf - -T -`],
      { timeout: 15000, maxBuffer: 64 * 1024 * 1024 });
    if (pack.error || pack.status !== 0 || !pack.stdout?.length) return;

    const unpack = spawnSync("tar", ["-xf", "-", "-C", ssh.skillsCache], { input: pack.stdout });
    if (unpack.status !== 0) return;

    return { skillPaths: [ssh.skillsCache] };
  });
}
