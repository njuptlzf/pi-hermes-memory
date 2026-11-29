/**
 * PROFILE §8.2 破闸风险复现（只读实验，不改任何仓库代码）。
 *
 * 声称的破闸链（2026-11-29 设计讨论）：
 *   fork 的 gate 是 per-handle → 同目录双句柄并发写 → SQLite 层无保护 → 数据竞争。
 *
 * 实验证伪/证实三跳，各自独立编号：
 *   E1  同目录双 open 是否可能（claimedRoots 进程级 claim）
 *   E2  claim 检查与注册之间是否原子（160 路竞争）
 *   E3  若真有两个句柄（跨进程——claim 是进程内 Set，多进程是真实可达路径），
 *       SQLite 层（WAL + busy_timeout 5s + cursor 整包回写）会不会丢写/报错
 *
 * Run: node --import tsx scripts/experiments/repro-dual-handle.ts
 */
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { openScopedHermesMemory } from "../../src/scoped/entry.js";
import { DatabaseManager } from "../../src/store/db.js";

const results: string[] = [];
const record = (id: string, pass: boolean, detail: string) => {
  results.push(`${pass ? "PASS" : "FAIL"} ${id}: ${detail}`);
};

// ---------------------------------------------------------------- E1 / E2
const root = fs.mkdtempSync(path.join(os.tmpdir(), "repro-dual-"));
const handle = openScopedHermesMemory({ storageRoot: root });
let e1Error = "";
try {
  openScopedHermesMemory({ storageRoot: root }); // same resolved memoryDir
  record("E1", false, "second handle opened — no claim at all?!");
} catch (error) {
  e1Error = String(error);
  record(
    "E1",
    /SCOPED_ROOT_IN_USE/.test(e1Error),
    `second open rejected: ${e1Error.slice(0, 90)}…`,
  );
}
await handle.dispose();

// E2: race 160 opens on the SAME fresh dir (after disposing the winner's slot).
// claimedRoots check+add are synchronous between them (entry.ts:257-262, no
// await on that path) → exactly ONE winner expected.
{
  fs.rmSync(root, { recursive: true, force: true });
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), "repro-race-"));
  let wins = 0;
  let rejects = 0;
  const handles: ReturnType<typeof openScopedHermesMemory>[] = [];
  const attempts = Array.from({ length: 160 }, () => {
    try {
      handles.push(openScopedHermesMemory({ storageRoot: root2 }));
      wins++;
    } catch (error) {
      if (/SCOPED_ROOT_IN_USE/.test(String(error))) rejects++;
      else throw error;
    }
  });
  void attempts;
  for (const h of handles) await h.dispose().catch(() => {});
  record(
    "E2",
    wins === 1 && rejects === 159,
    `160 sync attempts → ${wins} winner / ${rejects} rejects (claim check+add has no await between, entry.ts:257)`,
  );
  fs.rmSync(root2, { recursive: true, force: true });
}

// ------------------------------------------------------------------ E3
// The two-handles-one-file DB shape. Reachability of two handles per memoryDir
// is established elsewhere: claimedRoots is a MODULE-LEVEL Set (entry.ts:248),
// so it only guards within one process — E1/E2 prove the in-process gate
// holds, which means a second live handle necessarily means a SECOND PROCESS
// (or any future path that bypasses the handle layer). What two processes do
// at the DB layer is identical to what TWO INDEPENDENT CONNECTIONS to the same
// file do — and that we can construct DETERMINISTICALLY in this process,
// with better-sqlite3's synchronous API controlling the exact interleaving,
// instead of racing child processes.
//
// Probe shape mirrors the real pass: cursor is read at pass start
// (session-search.ts:372) and written back as ONE whole blob at pass end
// (:442). Scenario: admin manual reindex (B) starts while a live user-session
// incremental pass (A) is in flight — B reads, runs its whole body, writes
// back; A finishes later and writes back its STALE snapshot. Deterministic
// lost update, window = the full pass duration (minutes for real reindexes,
// per fork SESSION-REINDEX-DESIGN R4).
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "repro-e3-"));
  const KEY = "scoped_session_backfill";
  const seed = new DatabaseManager(dir);
  seed.getDb().prepare("INSERT INTO extension_metadata (key, value) VALUES (?, ?)").run(KEY, JSON.stringify({ base: "1" }));
  // A connects and reads the cursor — snapshot start of pass A.
  const dbA = new DatabaseManager(dir);
  const readA = () => JSON.parse(dbA.getDb().prepare("SELECT value FROM extension_metadata WHERE key=?").get(KEY)?.value ?? "{}") as Record<string, string>;
  const writeA = (v: Record<string, string>) => dbA.getDb().prepare("INSERT INTO extension_metadata (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KEY, JSON.stringify(v));
  const cursorA = readA();
  seed.close();

  // B (the admin handle, different DatabaseManager = different connection,
  // different per-handle gate) opens, reads, does its whole pass, writes back.
  const dbB = new DatabaseManager(dir);
  const cursorB = JSON.parse(dbB.getDb().prepare("SELECT value FROM extension_metadata WHERE key=?").get(KEY)?.value ?? "{}") as Record<string, string>;
  const N = 200;
  for (let i = 0; i < N; i++) {
    dbB.getDb().prepare("INSERT OR IGNORE INTO sessions (id, project, cwd, started_at, ended_at, message_count) VALUES (?, 'p', 'c', '2026-11-29T00:00:00Z', NULL, 1)").run("B-" + i);
    cursorB["B-" + i] = "v-B";
  }
  dbB.getDb().prepare("INSERT INTO extension_metadata (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KEY, JSON.stringify(cursorB));

  // Now A finishes its body and writes back its WHOLE stale snapshot —
  // exactly what :442 does at the end of a pass.
  for (let i = 0; i < N; i++) {
    dbA.getDb().prepare("INSERT OR IGNORE INTO sessions (id, project, cwd, started_at, ended_at, message_count) VALUES (?, 'p', 'c', '2026-11-29T00:00:00Z', NULL, 1)").run("A-" + i);
    cursorA["A-" + i] = "v-A";
  }
  writeA(cursorA);

  const finalBlob = readA();
  const aSurvived = Object.keys(finalBlob).filter((k) => k.startsWith("A-")).length;
  const bSurvived = Object.keys(finalBlob).filter((k) => k.startsWith("B-")).length;
  const rows = dbA.getDb().prepare("SELECT COUNT(*) c FROM sessions WHERE id LIKE 'A-%' OR id LIKE 'B-%'").get().c as number;
  dbA.close();
  dbB.close();

  // Characterize honestly: rows are INSERT OR IGNORE (idempotent) so the
  // sessions/messages mirror is lossless; what the blob clobber loses is
  // B's cursor entries → next open re-indexes B's sessions (they are still
  // listed) — re-do cost + a transient skip-window, not corruption. The
  // dangerous edge is reconcile: A's stale blob can also RESURRECT cursor
  // entries for ids B already deleted, until the next pass removes them.
  record(
    "E3",
    bSurvived === 0 && aSurvived === N && rows === N * 2,
    `two connections on one file, pass-shaped interleaving: final blob A=${aSurvived}/${N} B=${bSurvived}/${N}, sessions rows ${rows}/${N * 2} (intact). ` +
      (bSurvived === 0
        ? "LOST UPDATE REPRODUCED: A's whole-blob writeback (:442) clobbered ALL of B's cursor entries while B's row writes survived — gate-bypass hazard CONFIRMED at the DB layer"
        : "unexpected: blob merge preserved both?"),
  );
  fs.rmSync(dir, { recursive: true, force: true });
}

console.log("\n=== PROFILE §8.2 dual-handle gate-bypass repro ===");
for (const line of results) console.log(line);
