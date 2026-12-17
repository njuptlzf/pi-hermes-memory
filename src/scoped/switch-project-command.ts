/**
 * `/memory-switch-project` inside a tenant (backlog #14).
 *
 * Upstream's handler (`src/handlers/switch-project.ts`, 75 lines) reads the
 * machine-level project root (`resolveProjectsRoot(projectsMemoryDir)`, line 22,
 * which joins `AGENT_ROOT` in `src/paths.ts:59-62`) and closes its notify with
 * `process.cwd()` (line 70).  A tenant may do neither: the host computes the
 * root, and the host — not this process — knows which project the view means.
 * Everything else in that file is a read-only directory listing, so this port
 * keeps it verbatim: the same filter (a directory is a project when it holds a
 * `MEMORY.md`), the same `§` delimiter counting, the same box and the same
 * "no projects yet" wording.
 *
 * Forced differences, both from the tenant contract:
 *   1. `projectsRoot` is injected (`layout.projectsRoot`), not resolved from
 *      `AGENT_ROOT`.
 *   2. the tail names the project the host bound to this view instead of
 *      `process.cwd()`.
 * Additive: the box also states which project this view is bound to — a notion
 * upstream's machine-wide command does not have.
 *
 * This is a LIST, not a switch: no upstream code mutates a project ref, so the
 * port does not invent one.  See `docs/fork/capability/CAP-10-switch-project-command.md`.
 */

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import * as fs from "node:fs/promises";
import * as path from "node:path";

export type ScopedSwitchProjectOptions = {
  /** Tenant-owned project root (`layout.projectsRoot`), computed by the host. */
  readonly projectsRoot: string;
  /** Project this tenant view is bound to, or null when the host injected none. */
  readonly project: string | null;
};

export function registerSwitchProjectCommand(
  pi: ExtensionAPI,
  options: ScopedSwitchProjectOptions,
): void {
  pi.registerCommand("memory-switch-project", {
    description: "List project memories in this tenant",

    async handler(_args, ctx) {
      const projectsDir = options.projectsRoot;

      // Discover all project directories (subdirectories that have MEMORY.md).
      const projects: string[] = [];
      try {
        const entries = await fs.readdir(projectsDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isDirectory()) continue;
          try {
            await fs.access(path.join(projectsDir, entry.name, "MEMORY.md"));
            projects.push(entry.name);
          } catch { /* no MEMORY.md — skip */ }
        }
      } catch {
        // Directory doesn't exist — no projects
      }

      if (projects.length === 0) {
        ctx.ui.notify(
          "\n  📁 No project memories found.\n\n  Project memory is created when you use memory_add with\n  target 'project' and this tenant has a bound project.\n",
          "info",
        );
        return;
      }

      const lines: string[] = [];
      lines.push("");
      lines.push("  ╔══════════════════════════════════════════════╗");
      lines.push("  ║        📁 Project Memory — Switch           ║");
      lines.push("  ╚══════════════════════════════════════════════╝");
      lines.push("");
      lines.push("  Available project memories:");
      lines.push("");

      for (const proj of projects.sort()) {
        // Read entry count
        let entryCount = 0;
        try {
          const raw = await fs.readFile(path.join(projectsDir, proj, "MEMORY.md"), "utf-8");
          entryCount = raw.split("\n§\n").filter(Boolean).length;
        } catch { /* ignore */ }

        lines.push(`  📁 ${proj} (${entryCount} ${entryCount === 1 ? "entry" : "entries"})`);
      }

      lines.push("");
      lines.push("  Use memory_add with target 'project' to manage");
      lines.push("  project-scoped memory. This tenant view is bound to:");
      lines.push(`  ${options.project ?? "(no project injected by the host)"}`);

      ctx.ui.notify(lines.join("\n"), "info");
    },
  });
}
