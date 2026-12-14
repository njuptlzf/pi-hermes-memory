# REGISTRATION-SURFACE — 上游注册面的全量清单

> **这是什么。** 上游没有 feature manifest：`package.json` 只声明 npm 入口
> （`src/index.ts` / `src/scoped/*`），不声明"我有哪些能力"。因此功能面的唯一
> 可枚举定义是**上游入口文件里的注册语句及其 handler 内部的副作用调用**。
> 本文件把这份清单逐条列出，为每一条注明 scoped 侧的对应位置与判定，使
> "上游有什么 / fork 接了没有 / 为什么"可以逐行核对，而不是靠回忆。
>
> **权威关系。** 状态以 `TASKS.md` 为准（本文件的 Status 列是它的投影）；
> 实现细节在 `capability/CAP-NN-*.md`；本文件只做**枚举与定位**，不裁决。
> 规则文本见 `WIRING-CONTRACT.md` §3.3。
>
> **核对方式。** `npm run upstream:check:ci` 之外，可用
> `npx tsx --test tests/fork/docs-sync.test.ts` 的规则⑪校验本文件与
> `TASKS.md` 不矛盾（行号存在、状态一致）。

## 术语（2026-12-12 固定）

| 术语 | 含义 |
|---|---|
| **注册语句** | `pi.on("<event>", …)` / `pi.registerTool(…)` / `pi.registerCommand(…)`，或调用上游的 `register*Tool` / `register*Command` 安装器 |
| **注册调用点** | 一条注册语句或一次副作用调用**具体所在的 file:line**；可以是顶层，也可以在某个 handler 内部 |
| **功能面** | 上述全部调用点的集合 —— 就是"上游有什么"的完整答案 |
| **候选** | 功能面中 scoped **尚未接线**的那些（= 功能面 − 已接），落在 `TASKS.md` backlog |
| **不开启** | fork **不是删除上游代码**：`src/index.ts` 一行不改，`src/scoped/entry.ts` 另写一份 handler；"不接线"= 在 scoped 对应位置**不写**那次调用 |

## 上游注册面全量（`src/index.ts`，2026-12-12 实测）

### A. 事件订阅（`pi.on`）

| # | 上游调用点 | 事件 | 作用 | scoped 对应 | 状态 |
|---|---|---|---|---|---|
| A1 | `index.ts:87` | `resources_discover` | 向 Pi 运行时公布技能根（`{skillPaths}`） | 无 | **可接**（TASKS #2 discovery 半边） |
| A2 | `index.ts:296` | `session_start` | 启动引导：读盘、刷新项目上下文、技能迁移/建目录 | `entry.ts:394` **只有 `await ready`** | 已接（但只做了"就绪"） |
| A2a | `index.ts:303`（A2 内部） | — | `migrateLegacySkills()` 迁移旧格式技能 | 无 | 不接（TASKS #2 的 migration 半边；该行整体为可接）·空转：源=目标 |
| A2b | `index.ts:304`（A2 内部） | — | `ensureDiscoveredRoots()` 建技能目录 | 无 | **不做**（TASKS #20；仅 `mkdir`，写入路径自建） |
| A3 | `index.ts:311` | `before_agent_start` | 注入 memory policy / standing 段落 | `entry.ts:399` `promptSection()` | **已接** |
| A4 | `index.ts:409` | `message_end` | 捕获用户/助手消息（纠正检测等） | 未订阅（scoped 走 `review-flush` 与 `correction.ts`） | 已接（等价路径） |
| A5 | `index.ts:436` | `session_shutdown` | flush / 落盘 / 释放 | `session-search.ts:234` 亦有 + `review-flush` | **已接** |

### B. 工具注册（模型可调，`register*Tool`）

| # | 上游调用点 | 工具 | scoped 对应 | 状态 |
|---|---|---|---|---|
| B1 | `index.ts:341` | `registerMemoryTool` | `entry.ts:431` | **已接** |
| B2 | `index.ts:422` | `registerMemorySearchTool` | `entry.ts:432` | **已接** |
| B3 | `index.ts:344` | `registerSkillTool`（`skillsEnabled` 门控） | `entry.ts:438` 同门控 | **已接**（`0.12.0-scoped.3` = #1） |
| B4 | `index.ts:420` | `registerSessionSearchTool`（两变体） | `mountScopedSessionSearch`（`session-search.ts:85`） | **已接**（#3） |
| B5 | `index.ts:82-90` | `registerProjectSkillDiscoveryHandler`（`resources_discover` 的安装器） | 无 | **可接** = A1 的实现体 |

### C. 命令注册（`register*Command`，UI 输出通路）

| # | 上游调用点 | 命令 | scoped 对应 | 状态 | 断点 |
|---|---|---|---|---|---|
| C1 | `index.ts:393` | `/memory-consolidate` | 无 | 不接命令（TASKS #6 已实现；能力走 `handle.compact()`） | 命令形式无消费者；能力另有出口 |
| C2 | `index.ts:399` | `/memory-insights` | 无 | **可接**（TASKS #10；能力尚无出口） | 命令形式无消费者，但库存+usage 统计无等价物 |
| C3 | `index.ts:400` | `/memory-skills` | 无（能力经 B3 工具暴露） | 不接命令（TASKS #11 已发布；能力由 B3 覆盖） | 命令形式无消费者 |
| C4 | `index.ts:401` | `/memory-interview` | 无 | **不做**（TASKS #13；no-consumer） | 触发入口属宿主 onboarding |
| C5 | `index.ts:402` | `/memory-switch-project` | 无 | **延后**（TASKS #14；blocked-by #7） | 依赖 #7：租户布局已有 `projectsRoot`，缺 project slug 注入 |
| C6 | `index.ts:403` | `/learn-memory-tool` | 无 | **不做**（TASKS #15；no-consumer） | 内容属宿主文档域 |
| C7 | `index.ts:404` | `/memory-sync-markdown` | 无 | **不做**（TASKS #16；forced） | 扫 `AGENT_ROOT` 遗留布局 |
| C8 | `index.ts:405` | `/memory-preview-context` | 无 | **不做**（TASKS #17；covered） | `promptSection()` 即注入文本本身 |
| C9 | `index.ts:406` | `/memory-pin`（`standingStore` 门控） | 无 | **不做**（TASKS #9；policy-shaped） | P5 分工：写面归 host |

> **C 组的真实断点不是传输层**（2026-12-14 更正；此前写的 `pi.sendMessage()`
> 宿主未实现是错的）。命令 handler **会执行**——`prompt()` 对 `/` 前缀派发
> （`agent-session.js:715`），输出走 `ctx.ui.*`（`notify` / `select` / `confirm` /
> `input`）。这层是 **Pi 的抽象**，由部署的宿主实现：agent-chat 完整桥接了它
> （`session.ts:1120` 绑 `createExtensionUIContext`；dialog → AG-UI
> interrupt+resume，notify → SSE `ui_notify` → CUSTOM `notify` 帧）。**fork 仓
> 自身没有也不该有 AG-UI**——命令只对 Pi API 编程，"帧有没有渲染端"是宿主的事。
> 所以每一行"不接"的理由都是**逐行的**（`no-consumer` / `covered` / `forced` /
> `policy-shaped`，见 `wiring-verdict.md` §A），不存在一个共同的传输断点。
> 能力若可观察且无等价物，应作为 **tool / handle method** 暴露（B 组、C2 即如此）。

### D. 非注册的副作用调用（同样会改变运行时行为）

| # | 上游调用点 | 作用 | scoped 对应 | 状态 |
|---|---|---|---|---|
| D1 | `index.ts:71` | `skillStore.setProjectContext()`（`resources_discover` 内） | 无（无 project 轴） | 不做（TASKS #7 forced） |
| D2 | `index.ts:235` | `store.loadFromDisk()` | scoped store 自带 load | 已接（等价） |
| D3 | `index.ts:385` | `store.setConsolidator(...)` 自动巩固回调 | `review-flush.ts` 等价 | **已接** |

## 覆盖自检

- 上游顶层注册语句：**16 条**（A1-A5 五条 + B1-B5 五条中含 A1 安装器 1 条 + C1-C9 九条）
- handler 内部副作用调用：**5 条**（A2a、A2b、D1、D2、D3）
- **合计 21 条调用点**，均已在上表列出并给出 scoped 对应与状态
- 已接：A2/A3/A4/A5、B1-B4、D2/D3 = **10 条**
- 可接（未接）：A1/B5（同一功能的两处）= **1 项能力**
- 不做：A2a、A2b、C1-C9、D1 = **12 条**
- 落到 `TASKS.md` backlog（#1-#26 编号域）的候选覆盖：已接项已从候选表移除，
  未接项均有对应行

> 与 `TASKS.md` 22 行的关系：TASKS 的候选按**能力**编号（一行可含多个调用点，
> 如 #4 含 backfill/live index/prune/retention 四段），本文件按**调用点**枚举，
> 因此行数不同。两者互补：TASKS 回答"这项能力做不做"，本文件回答"上游这一行
> 有没有着落"。
