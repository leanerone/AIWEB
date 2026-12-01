# AI Hub 总体规划：企业 Agent 能力市场 + 分发中枢 + AI 用量监控平台

> 2026-12-01 · 供审阅的完整规划（v0.16 → v1.0）。
> 前置文档：`ECOSYSTEM.md`（内容合规）、`INSTALLABLE_PLATFORM.md`（v0.15 可安装中枢，已基本落地）。
> 本文档是其延续：把 AI Hub 从「内网分享站」升级为**自研桌面客户端（WorkBuddy 类 Workflow 工具，下称「客户端」）的外挂能力市场与运营监控平台**。

---

## 一、背景与新定位

### 1.1 需求原文要点

1. 公司自研了一个类似 WorkBuddy 的 Workflow 客户端（C/C# 编写，面向最终用户，内置部分功能）。
2. 技能/MCP 全部塞进客户端会很乱 → **AI Hub 作为功能转接点**：PPT 生成技能、各类 MCP 部署在 Hub，客户端访问网站或接口**一键安装**。
3. Hub 要能**监测用户使用情况**：谁下载/安装了什么 MCP、Skill；进一步监控 **AI 流量与大模型使用情况**（token、模型、按人统计）。
4. **每个用户有自己的空间**：可选择上传或不上传；私人内容留在本地；公共模板由平台提供；**公开上传需审批**。
5. 公司内网使用，NT 域登录已有，**安全是硬约束**——很多技能不允许上架。
6. 现有页面感觉混乱，需要重新梳理信息架构。
7. 后续可能与自研客户端**合并**，架构要为此留好接口。

### 1.2 一句话定位

**AI Hub = 企业内部的「Agent 能力应用商店」+「客户端分发/安装中枢」+「AI 用量观测与治理台」。**

```
                ┌────────────────────────────────────────────┐
                │              AI Hub（本平台）               │
                │                                            │
  浏览器 ──────►│  市场前台    我的空间    用量看板    治理后台  │
  (NT SSO)      │     │           │          │         │     │
                │     └─────┬─────┴────┬─────┘         │     │
                │           │          │               │     │
                │      资源/审批库   用量计量库      审核流水线 │
                └─────▲────────▲────────▲──────────────────┘
                      │        │        │
        Registry API  │        │ PAT    │ 遥测上报(批量)
        + zip 分发    │        │ 鉴权   │ /telemetry/usage
                      │        │        │
                ┌─────┴────────┴────────┴─────┐
                │   自研客户端（C/C# Workflow） │
                │  本地技能目录 = 私人空间      │
                │  installed.json = 安装锁文件 │
                │  AI 调用 → 可选经 Hub 网关    │
                └─────────────────────────────┘
```

### 1.3 与现状的关系（不推倒重来）

v0.15 已具备：五类资源（skill/tool/plugin/mcp/agent）、server.json 兼容清单校验、密钥拦截、
四客户端安装配方、zip 安装包下载、verified 审核标记、public/private 可见性、NT 域 SSO、
个人 AI Key（Fernet 加密）、Agent 悬浮助手、下载/浏览计数、103 个 pytest 基线。

**本规划 = 在这些地基上补齐「客户端集成、审批流、用量监控、个人空间、IA 重组」五块拼图，并先修复已发现的安全缺陷。**

---

## 二、GitHub 头部开源项目参考（Top 20）

> 检索时间 2026-12-01，star 为 GitHub API 约数（个别为缓存快照，标 *）。
> 按「对本项目的参考价值」分组排序；闭源平台（Smithery 主站、PulseMCP、Glama）与已归档项目（Flowise、mcp-get）不占名额。

### A 组 · 能力市场 / 注册中心 / 分发协议（11 个）

| # | 项目 | Star≈ | 定位 | 我们借鉴什么 |
|---|---|---|---|---|
| 1 | [anthropics/skills](https://github.com/anthropics/skills) | 20万 | 官方 Agent Skills 仓库 | SKILL.md 清单标准、三级渐进披露；官方 pptx/docx 技能可作公共模板改写基线 |
| 2 | [obra/superpowers](https://github.com/obra/superpowers) | 33万 | 技能框架 + Git 市场 | 「客户端内置市场协议 + 仓库源」两步安装范式 |
| 3 | [openclaw/clawhub](https://github.com/openclaw/clawhub) | 1万 | 技能注册中心 | **lock.json 锁文件 + 指纹更新 + pin 冻结**；ClawScan 异步安检、问题版本 hold、作者可查报告 |
| 4 | [modelcontextprotocol/registry](https://github.com/modelcontextprotocol/registry) | 7.5千 | 官方 MCP 注册中心（Go，可私有化） | server.json 日期化 Schema、命名空间所有权验证；内网 registry 端点对齐它 |
| 5 | [vercel-labs/skills](https://github.com/vercel-labs/skills)（skills.sh） | 4万 | 开放技能安装器 + 排行榜 | 多源安装、**按安装遥测排行**（可退出）、多客户端自动识别写入 |
| 6 | [langgenius/dify](https://github.com/langgenius/dify) + [dify-plugins](https://github.com/langgenius/dify-plugins) | 16万* | LLM 平台 + 插件市场 | **.difypkg 签名 + 自动检查（密钥/二进制）+ 人工审核**；本地/Git 安装 = 私有通道 |
| 7 | [n8n-io/n8n](https://github.com/n8n-io/n8n) | 21万 | 工作流自动化 | 社区节点 verified 认证（lint + provenance + 人审）；**insights_by_period 预聚合统计** |
| 8 | [open-webui/open-webui](https://github.com/open-webui/open-webui) | 16万 | 自托管 AI 界面 | 管理员可关闭社区共享（企业管控开关）；单文件 Functions 的元数据做法 |
| 9 | [lobehub/lobe-chat](https://github.com/lobehub/lobe-chat) | 6万 | 聊天框架 + 插件市场 | index.json 索引 + PR 投稿审核；**自定义 URL 私有插件不上架**范式 |
| 10 | [backstage/backstage](https://github.com/backstage/backstage) | 3.5万 | 开发者门户 | catalog-info.yaml「能力目录 + 所有权归属」建模 → 我的空间/部门维度 |
| 11 | [arcadeai-labs/smithery-cli](https://github.com/arcadeai-labs/smithery-cli) | 850 | Smithery 开源 CLI | URL/MCPB 双通道发布、org 命名空间、受限服务令牌（平台主站闭源，仅参考 CLI） |

### B 组 · LLM 网关 / 用量计量 / 可观测（7 个）

| # | 项目 | Star≈ | 定位 | 我们借鉴什么 |
|---|---|---|---|---|
| 12 | [BerriAI/litellm](https://github.com/BerriAI/litellm) | 6.3万 | LLM 网关 | **SpendLogs 逐请求计量**；流式 `stream_options.include_usage` 末块取 usage；org→team→key 三级预算；日聚合 API |
| 13 | [QuantumNous/new-api](https://github.com/QuantumNous/new-api) | 5.2万 | one-api 二开网关 | 主库 + 独立日志库分离；协议统一转换；**「能力市场 + 桌面壳」形态与我们最接近** |
| 14 | [songquanpeng/one-api](https://github.com/songquanpeng/one-api) | 3.7万 | 渠道分发 + 额度（MIT） | **tokens.remain_quota / 模型倍率 / 分组倍率**数据模型；流式无 usage 时本地估算兜底 |
| 15 | [langfuse/langfuse](https://github.com/langfuse/langfuse) | 3.8万* | LLM 可观测 | SDK 批量上报 → 队列 → 异步落宽表；usage 上报或按定价推算；兼容 OTLP |
| 16 | [Arize-ai/phoenix](https://github.com/Arize-ai/phoenix) | 1.2万 | OTLP 追踪 + 评估 | OpenInference 语义约定（gen_ai token 属性）→ 遥测字段命名对齐标准 |
| 17 | [Helicone/helicone](https://github.com/Helicone/helicone) | 6.3千 | 可观测 + 网关 | **代理 / 异步上报双模式**并存；自定义 header 标 user/session 实现按人聚合 |
| 18 | [traceloop/openllmetry](https://github.com/traceloop/openllmetry) | 6千 | 客户端 OTel 插桩 | 桌面端 OTLP 上报协议参考（MCP/框架全覆盖，语义已并入 OTel gen_ai 标准） |

### C 组 · 桌面形态 / 平台解耦（2 个）

| # | 项目 | Star≈ | 定位 | 我们借鉴什么 |
|---|---|---|---|---|
| 19 | [Mintplex-Labs/anything-llm](https://github.com/Mintplex-Labs/anything-llm) | 6.9万 | 本地优先桌面 AI 客户端 | **桌面多用户 workspace 隔离 + Community Hub 共享**——「本地私人空间 + 公共市场」直接参照 |
| 20 | [labring/FastGPT](https://github.com/labring/FastGPT) | 2.6万 | Agent/知识库平台 | **计量计费剥离到独立网关 aiproxy**，主应用只做编排——平台与计量解耦范本 |

### 五条采纳结论（指导后续设计）

1. **不自造清单格式**：SKILL.md（agentskills 标准）+ server.json（MCP 官方）双清单继续做第一公民；registry 索引端点对齐官方 Schema，未来可直通。
2. **安装 = 锁文件 + 指纹**：客户端维护 installed.json（name/version/sha256/source），Hub 提供指纹比对与更新通知（ClawHub 模式），而非每次全量拉取。
3. **审核 = 自动扫描 + 人工审批 + hold**：自动检查（密钥/危险命令/许可）先跑，问题版本 hold 不公开、作者可查报告（ClawHub + Dify 模式）；verified 才允许企业默认安装。
4. **计量 = 网关代理为主、客户端上报为辅**：经 Hub 的调用逐请求落账（LiteLLM/one-api 模式，SSE 末块取 usage + 估算兜底）；客户端本地调用批量遥测上报（Helicone 双模式），字段对齐 OTel gen_ai 约定。
5. **统计 = 预聚合**：逐请求日志表 + 按日×人×模型预聚合表（n8n insights 模式），SQLite 起步足够，看板不打原始表。

---

## 三、目标架构

### 3.1 技术栈决策（建议维持，不折腾）

| 层 | 现状 | 决策 |
|---|---|---|
| 后端 | FastAPI + SQLAlchemy 2.0 + SQLite | **维持**。公司内网数百用户规模，SQLite+WAL 足够；日志表增长后按 new-api 模式拆独立日志库（预留 `LOG_DATABASE_URL`），再往后才考虑 PostgreSQL |
| 前端 | React 18 + Vite + Tailwind + zustand | **维持**。补路由懒加载 + ErrorBoundary |
| 认证 | NT 域 SSO + JWT + 手动账密 | **维持**。修复 SSO 暴露面（见 M0）；新增 PAT（个人访问令牌）供客户端鉴权 |
| 迁移 | ensure_schema_upgrade + alembic 双轨 | **收敛到 alembic 单轨**（新表全部走 revision） |
| 客户端 | 自研 C/C# Workflow | Hub 只定义**集成契约**（REST + zip + deep-link + 遥测），不侵入客户端实现；合并时契约即接口 |

### 3.2 新增模块地图（后端）

```
backend/
├── routes/
│   ├── registry.py      # 机器可读注册中心：index.json / manifest / 指纹比对（客户端拉取）
│   ├── clients.py       # 客户端注册 / 心跳 / 安装清单上报 / PAT 管理
│   ├── telemetry.py     # 用量遥测批量上报（客户端）+ 安装事件
│   ├── gateway.py       # OpenAI 兼容代理 /v1/chat/completions（计量主通道）
│   ├── usage.py         # 用量查询：个人/管理员看板数据 API（读预聚合表）
│   ├── review.py        # 投稿审批流：提交/撤回/审核队列/批准/驳回
│   └── (既有 routes 保留，resources.py 补 lifecycle 字段与守卫)
├── services/
│   ├── metering.py      # 计量：SSE usage 提取、估算兜底、落账、日聚合任务
│   ├── skill_scan.py    # 静态安检：危险命令/混淆代码/敏感路径/许可白名单
│   ├── quota.py         # 配额与模型白名单校验（网关前置）
│   └── (既有 services 保留)
└── database/models.py   # 新增 8 张表（见 §五）
```

### 3.3 客户端集成契约（核心，合并时的「接口」）

| 契约 | 端点/格式 | 说明 |
|---|---|---|
| 目录索引 | `GET /api/registry/index.json` | 全量公开已审核资源摘要：name/type/version/sha256/verified/manifest_url；支持 `?type=&since=` 增量 |
| 清单获取 | `GET /api/registry/{type}/{name}` | 单资源完整 manifest + 下载地址 + 版本列表（对齐 MCP registry Schema） |
| 包下载 | `GET /api/resources/{id}/download-bundle`（已有） | zip：清单 + SKILL.md + INSTALL.md；补 sha256 响应头 |
| 一键安装 | 网页按钮 → `aihub://install?type=mcp&name=x&ver=1.0.0` | deep-link 唤起客户端（客户端注册 URL Protocol）；网页同时保留「复制安装指令」兜底 |
| 客户端注册 | `POST /api/clients/register`（PAT 鉴权） | 上报 machine/user/client_version → 返回 client_id；PAT 在网页设置页生成 |
| 心跳/清单 | `POST /api/clients/heartbeat` | 携带 installed.json 内容（name/version/sha256 列表）→ Hub 差分生成安装/更新/卸载事件，回传「可更新列表」 |
| 用量上报 | `POST /api/telemetry/usage`（批量） | 客户端本地 AI 调用事件：model/tokens/latency/skill/source；字段对齐 OTel gen_ai 约定 |
| 网关代理 | `POST /api/v1/chat/completions`（OpenAI 兼容） | 客户端把 baseURL 指向 Hub 即自动计量；沿用个人→全局→.env 密钥链 |

> 鉴权：客户端一律用 **PAT**（设置页生成、可吊销、可设过期），不复用浏览器 JWT；
> 后续可升级设备码流程（ClawHub 模式），契约不变。

---

## 四、功能规划（六大模块）

### 4.1 模块一：客户端集成与一键安装（分发中枢）

- **Registry API**（§3.3）：让客户端「访问接口即可安装」，不再依赖人复制配置。
- **安装锁文件语义**：Hub 记录每台客户端的已装清单（心跳差分），资源发新版 → 客户端心跳时收到更新提示；支持 pin 版本。
- **安装统计**：install_events 表 → 「谁装过 / 哪个客户端 / 什么版本」维度（补齐 INSTALLABLE_PLATFORM.md 遗留差距）；市场页「热门榜」从 downloads 计数升级为**真实安装数**（skills.sh 遥测排行模式）。
- **deep-link 一键安装**：详情页/市场卡片「安装到客户端」按钮；未安装客户端时回退现有安装面板。
- **企业安装策略**：管理员可设「仅允许安装 verified 资源」（默认开）；registry index 支持 `?verified_only=1`。

### 4.2 模块二：个人空间与审批流（治理）

**资源生命周期**（扩展现有 public/private，不破坏兼容）：

```
本地(客户端目录，不上Hub) ──选择上传──► draft/private(仅自己可见)
                                          │ 提交公开
                                          ▼
                                    pending_review ──自动安检──► scan_report
                                          │                        │
                                     管理员审核 ◄──────────────────┘
                                      │        │
                                   批准│        │驳回(附理由,作者可查)
                                      ▼        ▼
                              published+verified   rejected(可修改重提)
```

- **我的空间页**：我的上传（草稿/待审/已发布/被驳回）、我的安装（来自客户端心跳）、我的收藏、我的笔记/Notes 链接（现有 Memos/Notes 并入）。私人内容默认留本地，上传完全自愿。
- **公共模板**：官方内容包（现 23 条）标记「官方」徽章，作为审批通过的样板。
- **审批队列页**（管理员/审核员）：待审列表 + 自动安检报告 + 内容预览 + 批准/驳回（必填理由）+ 审计日志。参考 ClawHub「问题版本 hold、作者可查报告」。
- **自动安检 skill_scan**（上传/提交时跑，报告入库）：
  - 已有：manifest 校验、密钥模式拦截、上传扩展名白名单、许可白名单（ECOSYSTEM 红线）；
  - 新增：SKILL.md/脚本危险模式（`rm -rf`、`curl|sh`、注册表/凭据路径访问、混淆编码）、外链域名白名单、体积/文件数上限；
  - 分级：block（拒绝提交）/ warn（审核员重点看）/ info。
- **角色**：新增 `reviewer` 角色（安全部同事可只审批不管系统），admin 保留全权。

### 4.3 模块三：AI 用量监控（流量/大模型观测）

**双通道采集**（Helicone 模式）：

| 通道 | 覆盖 | 精度 | 实现 |
|---|---|---|---|
| A 网关代理 | 客户端/助手把 AI 请求经 Hub 转发 | 精确（逐请求落账） | gateway.py：OpenAI 兼容端点，转发上游；SSE 请求 `stream_options.include_usage`，末块提取 usage；无 usage 时按字符估算兜底（one-api 模式）；写 usage_logs |
| B 客户端遥测 | 客户端本地直连大模型的调用 | 自报（标记 source=client_reported） | telemetry.py：批量事件入库，PAT 鉴权，防重放（事件 id 幂等） |

- **计量字段**（对齐 OTel gen_ai / LiteLLM SpendLogs）：user、department、source（hub_assistant/client_gateway/client_reported）、model、prompt_tokens、completion_tokens、latency_ms、status、skill_name/mcp_name（哪个能力消耗的）、session_id、ts。
- **预聚合**：调度器每小时/每日滚 `usage_daily`（day×user×model×source），看板只读聚合表（n8n insights 模式）；原始日志保留 90 天可配。
- **配额与治理**（one-api 模式，先软后硬）：
  - 每人每月 token 预算（默认仅告警不拦截，管理员可开硬限）；
  - 模型白名单按角色（如普通用户只许用内网合规模型）；
  - 阈值告警进通知中心。
- **看板**：
  - 个人：我的本月用量/趋势/按模型分布/我装的能力消耗排行；
  - 管理员：全员×部门×模型×日趋势、Top 用户、异常（错误率/突增）、安装分布、配额执行率；
  - 成本估算后置（模型单价表 × token，LiteLLM model_cost_map 模式），第一期只统计 token 与次数。

### 4.4 模块四：信息架构重组（解决「页面混乱」）

现状：首页/资源库/笔记/资讯/简报/设置 + 悬浮助手，入口平铺、职责交叉。重组为**四区**：

| 区 | 包含 | 由什么合并而来 |
|---|---|---|
| **市场** | 统一资源市场（五类 Tab + 搜索 + verified 徽章 + 一键安装）、官方模板、热门安装榜 | 首页发现区 + 资源库 |
| **我的空间** | 我的安装/上传/收藏/笔记/Notes 链接、个人用量卡片 | Memos + Notes + 收藏夹 + 新增 |
| **用量** | 个人看板；管理员见全局看板 | 新增 |
| **治理**（管理员/审核员） | 审批队列、资源治理、成员与角色、配额策略、系统设置 | Settings 管理部分 + admin |

- 首页 = 市场门面：保留 AI 大输入框（v0.14 对话式入口），下方精选/官方模板/热门安装，去掉重复的「发现好资源+最新动态」堆叠。
- 资讯/简报：收进市场页侧栏「AI 简报」带 + 独立 /news 保留（低频，不占主导航）。
- 悬浮助手、⌘K 全局搜索、深色模式保留不动。
- 顶栏导航从 6+ 项收敛为 4 区 + 头像菜单（设置/PAT/退出）。

### 4.5 模块五：安全加固（M0，先于一切新功能）

上一轮审查已确认的高危项，开放客户端集成前必须修：

1. PUT /resources/{id} 补 owner + 私有可见性守卫（IDOR）；
2. SPA 兜底路由路径穿越（resolve + is_relative_to 边界校验）；
3. GET /auth/windows 限制 loopback 或加 ENABLE_WINDOWS_SSO 开关（服务器部署防冒用进程账号）；
4. GET /resources/{id}/download 补私有守卫；
5. 安装配方 identifier/version 按 registry 白名单正则校验（防复制命令注入）；
6. SQLite 开 WAL + busy_timeout；依赖版本锁定；clipboard 降级（内网 HTTP 部署复制按钮可用）；
7. 助手发送失败 toast 可见化。

### 4.6 模块六：合并预留（与自研客户端的未来整合）

- **契约即接口**：§3.3 全部端点保持版本化（/api/registry/v1/...），合并时客户端改内嵌调用即可，Hub 可整体作为模块挂载或独立服务保留。
- **数据导出**：`GET /api/admin/export`（资源+清单+审核记录+用量聚合，JSON/zip），合并迁移用。
- **统一身份**：PAT 与 JWT 同源（NT 域账号），合并后免二次登录；预留 OIDC 对接位（new-api 模式）。
- **前端可嵌入**：市场页支持 `?embed=1` 精简模式（去顶栏），客户端 WebView 可直接内嵌市场（AnythingLLM 桌面形态参考）。

---

## 五、数据模型与 API 增量草案

### 5.1 新增表（8 张，全部走 alembic revision）

| 表 | 关键字段 | 用途 |
|---|---|---|
| clients | id, username, machine_name, client_version, last_seen_at | 客户端注册台账 |
| client_installs | client_id, resource_name, type, version, sha256, installed_at, uninstalled_at | 心跳差分的已装清单（当前态） |
| install_events | id, username, client_id, resource_id, version, action(install/update/uninstall), ts | 安装行为流水（统计源） |
| personal_access_tokens | id, username, name, token_hash, expires_at, revoked_at, last_used_at | 客户端鉴权 PAT |
| usage_logs | id, username, source, model, prompt_tokens, completion_tokens, latency_ms, status, skill_name, session_id, event_id(幂等), ts | 逐请求计量原始表 |
| usage_daily | day, username, model, source, calls, prompt_tokens, completion_tokens, errors | 预聚合（看板数据源） |
| quotas | username, monthly_token_limit, hard_limit(bool), model_allowlist(JSON) | 配额策略 |
| review_tasks | id, resource_id, submitted_by, status(pending/approved/rejected), scan_report(JSON), reviewed_by, review_note, ts | 审批流水 + 审计 |

既有表增量：Resource 加 `review_status / sha256 / size_bytes / install_count / upstream`；User 角色枚举加 `reviewer`。

### 5.2 关键 API 一览（新增 ~20 个端点）

```
registry:   GET /api/registry/v1/index.json?type=&verified_only=&since=
            GET /api/registry/v1/{type}/{name}
clients:    POST /api/clients/register | POST /api/clients/heartbeat
            GET/POST/DELETE /api/me/pats
telemetry:  POST /api/telemetry/usage (批量,幂等)
gateway:    POST /api/v1/chat/completions | GET /api/v1/models
usage:      GET /api/usage/me?range= | GET /api/usage/admin?group_by=user|model|dept
            GET/PUT /api/admin/quotas/{username}
review:     POST /api/resources/{id}/submit | POST /api/resources/{id}/withdraw
            GET /api/review/queue | POST /api/review/{task_id}/approve|reject
admin:      GET /api/admin/export | PUT /api/admin/install-policy
```

---

## 六、分期路线图

> 沿用项目传统：每期结束 pytest 基线增长 + e2e_check 扩展 + WORKLOG 记录 + 浏览器验证。
> 顺序原则：先安全 → 再分发（客户端能装）→ 再治理（审批/空间）→ 再监控（用量）→ 最后深整合。

### M0 · 安全加固与地基（v0.16.0）
- §4.5 全部 7 项 + alembic 单轨收敛 + 路由懒加载/ErrorBoundary + clipboard 统一降级工具。
- 验收：高危项各配回归测试；pytest 103 → ~115；内网 HTTP 部署复制功能实测可用。

### M1 · 分发中枢与客户端集成（v0.17）
- Registry API + PAT + clients 注册/心跳 + install_events + sha256/指纹 + deep-link 安装按钮 + 安装统计（热门榜升级）。
- 客户端侧配合：注册 URL Protocol、实现 installed.json 与心跳（契约文档交付客户端团队）。
- 验收：模拟客户端脚本（scripts/mock_client.py）走通「注册→拉索引→下载→心跳→收到更新提示」全链路；e2e_check 10 → 15 项。

### M2 · 个人空间与审批流（v0.18）
- review_status 生命周期 + skill_scan 自动安检 + 审批队列页 + reviewer 角色 + 我的空间页 + IA 重组第一阶段（市场/我的空间两区上线）。
- 验收：投稿→安检→驳回→重提→批准→verified 全链路测试；私有内容他人不可见（含 API 层）；pytest ~135。

### M3 · AI 用量监控（v0.19）
- gateway 代理计量（SSE usage 提取 + 估算兜底）+ telemetry 上报 + usage_logs/daily + 配额（软告警）+ 个人/管理员看板 + IA 第二阶段（用量/治理区上线，导航收敛为四区）。
- 验收：mock LLM 下网关流式计量误差 0；遥测幂等；看板数字与原始表对账一致；pytest ~155。

### M4 · 深整合与合并准备（v1.0）
- 成本估算（模型单价表）+ 硬配额 + 更新通知推送 + embed 精简模式 + 数据导出 + OIDC 预留 + （可选）OTLP 标准上报端点。
- 验收：与真实客户端联调一轮；导出→导入恢复演练；WORKLOG 收官。

---

## 七、风险与对策

| 风险 | 对策 |
|---|---|
| 客户端团队配合进度不可控 | M1 契约先行 + mock_client.py 自测，Hub 侧不阻塞；deep-link/心跳均为增量能力，旧复制安装方式保留 |
| SQLite 并发（网关计量高频写） | WAL + busy_timeout 先行；usage_logs 批量写入；预留独立日志库拆分（new-api 模式） |
| 网关成为 AI 调用单点 | 客户端保留直连上游能力（遥测通道兜底）；网关故障时客户端可切换 baseURL |
| 恶意技能供应链 | 自动安检 + 人工审批 + verified-only 安装策略三层；问题版本 hold（ClawHub 模式） |
| 遥测数据可信度 | source 字段区分网关精确计量与客户端自报，看板分开标注 |
| 页面重组影响老用户 | 旧路由 301 到新位置（/resources→市场、/memos→我的空间），一版过渡提示 |

---

## 八、待你确认的决策点

1. **客户端语言与形态**：C 还是 C#？是否接受「PAT + REST + zip + deep-link」集成方案？客户端团队能否配合实现 installed.json 心跳（M1 依赖）？
2. **用量采集优先级**：先做网关代理（客户端改 baseURL 即精确计量），还是先做客户端遥测上报（客户端本地直连也能统计）？建议网关先行、遥测跟进，是否同意？
3. **配额策略**：第一期只监控+告警（软），还是直接上硬限额？建议先软后硬。
4. **审批角色**：仅管理员审批，还是增设 reviewer 角色给安全部同事？
5. **安装策略默认值**：客户端默认「仅 verified 可装」是否同意？
6. **资讯/简报模块**：保留独立页（收进侧栏）还是彻底并入首页动态？
7. **数据库**：维持 SQLite（建议，数百用户够用）还是借机迁 PostgreSQL？
8. **合并时间表**：客户端合并大概什么阶段发生？影响 M4 优先级。

---

## 九、UI 设计规划（高端 · 美观 · 好用）

> 设计目标：企业级「能力应用商店」质感——对标 Linear / Stripe Dashboard 的克制高级感，
> 融合 LobeChat / Dify 控制台的信息密度，保留本项目已验证的液态玻璃基因（v0.12 系列教训全部继承）。

### 9.1 设计语言

| 维度 | 规范 |
|---|---|
| 视觉基调 | 「明亮 Bento + 液态玻璃」延续，但**玻璃只给浮层与焦点表面**（⌘K/助手/下拉/搜索胶囊），内容区实底高对比——克制即高级 |
| 色彩 | 品牌蓝紫渐变仅用于主按钮/光球/强调；语义色四枚：verified 绿 / pending 琥珀 / danger 红 / info 蓝；中性灰阶承担 90% 界面 |
| 字体层级 | 12(辅助)/13(正文小)/14(正文)/16(小标)/20(页标)/28(英雄)/40(首页大标)；中文系统字体栈 + Geist 数字 |
| 间距 | 8pt 网格：4/8/12/16/24/32/48；卡片内边距统一 20/24 |
| 圆角 | 卡片 20 / 控件 12 / 浮层 16 / 徽章 full；全站无直角（v0.12.6 教训） |
| 阴影 | 三级：静置柔和扩散 / hover 品牌蓝抬升 / 浮层深投影；明亮模式底边白色高光（继承现有） |
| 动效 | 仅 transform/opacity；150–250ms ease-out；列表 stagger ≤5 项；`prefers-reduced-motion` 全关（现有传统） |
| 可访问性 | 文字对比度 ≥ AA 4.5（沿用真实像素采样复核传统）；全键盘可达；focus ring 统一品牌蓝 |
| 深色模式 | 双主题令牌一套语义变量，玻璃透度深色 .62 / 明亮 .50（现有值继承） |
| 响应式 | ≥1280 四列 Bento / 768–1279 两列 / <768 单列 + 底部 Tab 导航 |

### 9.2 四区布局（线框）

```
顶栏: [Logo] 市场 我的空间 用量 治理(管理员)    [⌘K搜索] [通知] [主题] [头像]
─────────────────────────────────────────────────────────────────────
市场(首页):
  ┌ Hero: AI 大输入框(问助手) + 一句定位文案 ┐
  ├ 类型 Tab: 全部 Skill MCP Agent 工具 插件  [筛选: 已审核/官方/最新/热门安装]
  ├ Bento 资源卡网格: 类型徽章+verified✓+名称+摘要+标签+安装数+[安装到客户端]
  └ 侧带: 官方模板精选 / AI 简报卡(资讯入口收进此处)
我的空间:
  ├ 概览统计条: 我的上传 n / 已安装 n / 收藏 n / 笔记 n
  ├ Tab: 我的上传(含私有草稿) | 我的收藏 | 笔记 | Notes 链接
  └ 列表行: 可见性锁图标 + 状态徽章 + 快捷操作(编辑/提交公开/删除)
用量:
  ├ 统计卡: 本月 AI 对话轮次 / 我的资源被安装 / 被浏览 / 被点赞
  ├ 趋势图: 近 30 天(自绘 SVG sparkline/bar, 零依赖)
  └ 「AI token 计量」区: M3 接入占位说明(诚实标注, 不造假数据)
治理(管理员/审核员):
  ├ 待审队列(表格: 资源/提交人/安检报告/时间) + 批准/驳回
  ├ 资源治理(verified 切换) / 成员与角色 / 安装策略 / 备份
  └ 全局看板(M3 后): 部门×模型×用量
```

### 9.3 关键组件精修清单（今夜落地）

1. **ResourceCard**：verified 绿标 / 官方徽章 / 私有锁；hover 抬升 + 边光；底部主按钮「安装到客户端」（deep-link，未装客户端回退安装面板）；安装数取代纯 downloads 展示位。
2. **InstallPanel**（详情页）：客户端 Tab 图标化、配置块语法高亮底色、复制成功态 ✓ 动效、env 琥珀提示条保留。
3. **导航四区**：顶栏收敛 6+→4 区；旧路由重定向（/resources→市场、/memos→我的空间）；移动端底部 Tab。
4. **StatCard / EmptyState / Toast / ConfirmDialog**：统一令牌与圆角阴影，空状态插画用现有图标体系。
5. **首页减法**：去掉「发现好资源 + 最新动态」重复堆叠，Hero 下直接类型 Tab + 卡片网格（市场门面）。
6. **图表**：自绘 SVG（sparkline/柱状/环形），零新依赖，与玻璃风格统一。

### 9.4 参考对象

Linear（克制灰阶+微动效）、Stripe Dashboard（统计卡与表格密度）、Vercel（部署/安装状态徽章）、
LobeChat（市场卡片）、Dify 控制台（治理队列）、AnythingLLM（桌面空间感）。

---

## 十、今夜冲刺排期（23:40 → 06:30，用户 06:45 检查）

> 纪律：每小时末跑测试关卡，**红即修、不带病前进**；每阶段追加 WORKLOG；不 push、提交待用户审阅。
> 范围 = M0 全部 + UI 设计体系落地（§9.3）+ 我的空间/用量页骨架（真实数据）。M1-M3 后端不在今夜范围。

| 阶段 | 时间 | 任务 | 测试关卡 |
|---|---|---|---|
| P1 | 23:40–00:40 | 安全五连修：PUT 越权 / SPA 穿越 / SSO 暴露面 / 私有下载 / 配方注入；各配回归测试 | pytest 全绿（103→~113） |
| P2 | 00:40–01:40 | WAL+busy_timeout / 依赖锁定 / clipboard 降级工具(8处) / 助手错误 toast / axios 超时 | pytest + npm build |
| P3 | 01:40–02:40 | React.lazy+Suspense+ErrorBoundary / 设计令牌整理 / 顶栏导航四区+旧路由重定向 | build + 浏览器导航走查 |
| P4 | 02:40–03:40 | 首页市场门面减法 / ResourceCard 精修 / InstallPanel 升级+「安装到客户端」按钮 | build + 浏览器截图对比 |
| P5 | 03:40–04:40 | 我的空间页（上传/收藏/笔记/Notes 真实聚合）/ 用量页骨架（现有真实统计+M3 占位） | build + 浏览器数据核对 |
| P6 | 04:40–05:40 | 治理页精修 / 深色模式全站复核 / 对比度采样 / 交互走查（拖拽/⌘K/助手） | 浏览器全功能走查 |
| 缓冲 | 05:40–06:30 | 全量回归（pytest+e2e_check+build）/ WORKLOG+CHANGELOG v0.16 / 遗留修复 | 三绿收官 |

---

## 附：调研来源

- MCP Registry：modelcontextprotocol.io/registry（about/authentication/package-types）
- ClawHub CLI：docs.openclaw.ai/clawhub/cli；skills.sh：skills.sh/docs + Vercel KB
- Dify 插件治理：dify.ai/blog/trust-is-a-feature；enterprise-docs.dify.ai（publishing/faq）
- n8n：docs.n8n.io/integrations/community-nodes + insights
- LiteLLM：docs.litellm.ai/docs/proxy/cost_tracking；Langfuse：langfuse.com/self-hosting + gateway 发布博客
- one-api/new-api：仓库 README + x-cmd.com/install/new-api；Helicone：docs.helicone.ai
- 其余见 §二 各项目仓库（2026-12-01 检索）
