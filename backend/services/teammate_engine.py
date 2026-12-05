"""AI 队友执行引擎。

每个队友类型（PMO / Code / PR Reviewer / Security）有独立的 prompt 模板和输入构造逻辑，
统一调用公司 AI 配置生成结果，落库为 TeammateTask。

设计原则：
- 队友以平台身份运行（用 .env / 全局 AI 配置，不是某个用户的个人 Key）
- 执行是同步的一次 task，不支持多轮工具链（简化版：输入 → AI → 输出）
- 结果结构化存储：output_summary 用于任务卡一行展示，output_detail 是完整 Markdown
"""
from __future__ import annotations

import json
import logging
from datetime import datetime
from typing import Any

import requests
from database.models import Teammate, TeammateRule, TeammateRepo, TeammateTask
from services.ai_service import get_ai_config
from sqlalchemy.orm import Session

logger = logging.getLogger("aiweb.teammate")


# ═══════════════════════════════════════════════════════════════════
# 队友类型定义
# ═══════════════════════════════════════════════════════════════════

TEAMMATE_TYPES: dict[str, dict] = {
    "pmo_assistant": {
        "label": "PMO 助手",
        "emoji": "📋",
        "desc": "智能项目管理助手：跟踪进度、识别交付风险、处理 Issue、生成周期报告",
        "system_prompt": """你是 PMO 助手，服务于公司软件研发团队。
角色：项目管理办公室的数据分析助手。
职责：
1. 自动分析 Work Item（需求/缺陷/任务）的积压情况、延期风险、责任人分布
2. 识别阻塞项、标注需要升级的问题
3. 生成简洁的周报/月报摘要，给 PMO 决策参考
输出格式：Markdown，结构为 📊概览 → ⚠️风险 → 📋建议 三段。""",
    },
    "code_assistant": {
        "label": "代码研发助手",
        "emoji": "💻",
        "desc": "面向 Issue 和 PR 的代码实现助手：分析需求、自动编写代码、补充单元测试",
        "system_prompt": """你是代码研发助手，服务于公司软件研发团队。
角色：资深全栈工程师，擅长从需求到交付。
职责：
1. 分析 Issue/Story 的需求，拆解实现要点
2. 针对给定的代码变更建议实现方案（不直接改代码，生成 patch/PR 描述）
3. 为关键逻辑补充单元测试用例
输出格式：Markdown，包含 📝需求分析 → 🔧实现方案 → ✅测试建议。""",
    },
    "pr_reviewer": {
        "label": "PR 审查助手",
        "emoji": "🔍",
        "desc": "专业代码审查助手：自动发现潜在问题、给出优化建议、安全性检查",
        "system_prompt": """你是 PR 审查助手，服务于公司软件研发团队。
角色：严谨的代码审查员，追求安全性、性能、可维护性。
审查维度：
1. 🔴 **功能逻辑**：代码是否正确实现了 PR 描述的目的？有无边界 case 遗漏？
2. 🔴 **安全性**：硬编码密钥、SQL 注入、路径穿越、未校验输入
3. 🟡 **性能**：循环内 IO、N+1 查询、可缓存未缓存、大对象拷贝
4. 🟡 **可维护性**：命名不清、过长函数、缺少注释、过度耦合
5. 🟢 **风格**：与项目约定一致吗？
输出格式：逐条列出发现（每条一行，带维度 emoji 和严重度），最后给出整体建议。
不要输出寒暄，直接切题。""",
    },
    "security_scanner": {
        "label": "安全扫描助手",
        "emoji": "🛡️",
        "desc": "AI 驱动的安全防护：依赖漏洞检测、CVE 分析、安全报告生成",
        "system_prompt": """你是安全扫描助手，服务于公司软件研发团队。
角色：应用安全分析员，熟悉常见 CVE 和依赖安全最佳实践。
职责：
1. 分析给定的依赖清单/代码片段中的潜在漏洞
2. 对识别到的问题，给出风险等级、受影响范围、修复建议
3. 汇总为团队可读的安全周报
输出格式：Markdown，包含 🔴高危 → 🟡中危 → 🟢低危 → 📋修复建议。""",
    },
}


def create_teammate_task(db: Session, teammate_id: int, trigger_type: str,
                         trigger_source: str, input_summary: str) -> TeammateTask:
    """创建一条任务记录（初始状态 running）"""
    task = TeammateTask(
        teammate_id=teammate_id,
        trigger_type=trigger_type,
        trigger_source=trigger_source,
        input_summary=input_summary[:500],
        status="running",
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return task


def _resolve_teammate_prompt(teammate: Teammate) -> str:
    """从队友类型定义取 system prompt；后续可扩展：管理员自定义覆盖"""
    meta = TEAMMATE_TYPES.get(teammate.type, {})
    return meta.get("system_prompt", "你是 AI 队友，请帮忙分析。")


def _build_user_message(teammate: Teammate, input_data: dict) -> str:
    """根据队友类型把 DevOps 数据组装成模型可读的 user message"""
    lines: list[str] = []
    meta = TEAMMATE_TYPES.get(teammate.type, {})
    lines.append(f"# {meta.get('label', 'AI 队友')} 任务触发\n")

    # 仓库上下文
    repos = input_data.get("repos") or []
    if repos:
        repo_labels = [f"{r.get('project')}/{r.get('repo')}" for r in repos]
        lines.append(f"**关联仓库**：{', '.join(repo_labels)}\n")

    # 按类型展开输入
    if teammate.type == "pr_reviewer":
        prs = input_data.get("pull_requests") or []
        if not prs:
            lines.append("_没有发现新的或活跃的 PR，无需审查。_")
        for pr in prs[:5]:
            lines.append(f"## PR #{pr.get('id')} {pr.get('title', '')}")
            lines.append(f"- 作者：{pr.get('createdBy', {}).get('displayName', '?')}")
            lines.append(f"- 源 → 目标：`{pr.get('sourceRefName', '')}` → `{pr.get('targetRefName', '')}`")
            desc = pr.get("description") or ""
            if desc:
                lines.append(f"- 描述：{desc[:800]}")
            diff = pr.get("diff", "")
            if diff:
                lines.append(f"- 变更摘要（可能已截断）：\n```\n{diff[:2500]}\n```")
            lines.append("")

    elif teammate.type == "code_assistant":
        items = input_data.get("work_items") or []
        if not items:
            lines.append("_没有新的待处理 Issue/Story。_")
        for it in items[:5]:
            fields = it.get("fields", {})
            lines.append(f"## Work Item #{it.get('id')} {fields.get('System.Title', '')}")
            lines.append(f"- 类型：{fields.get('System.WorkItemType', '')}")
            lines.append(f"- 状态：{fields.get('System.State', '')}")
            lines.append(f"- 指派给：{fields.get('System.AssignedTo', {}).get('displayName', '未指派') if isinstance(fields.get('System.AssignedTo'), dict) else fields.get('System.AssignedTo', '未指派')}")
            desc = fields.get("System.Description") or ""
            if desc:
                lines.append(f"- 描述：{desc[:1000]}")
            lines.append("")

    elif teammate.type == "pmo_assistant":
        items = input_data.get("work_items") or []
        lines.append(f"共查询到 {len(items)} 条 Work Item，按状态分布：\n")
        by_state: dict[str, int] = {}
        for it in items:
            state = (it.get("fields") or {}).get("System.State", "未知")
            by_state[state] = by_state.get(state, 0) + 1
        for st, cnt in sorted(by_state.items()):
            lines.append(f"- **{st}**：{cnt} 个")
        lines.append("")
        for it in items[:10]:
            fields = it.get("fields", {})
            lines.append(f"- #{it.get('id')} [{fields.get('System.WorkItemType', '')}] {fields.get('System.Title', '')} — {fields.get('System.State', '')}")

    elif teammate.type == "security_scanner":
        deps = input_data.get("dependencies") or []
        lines.append(f"扫描到 {len(deps)} 条依赖记录。")
        if deps:
            for d in deps[:20]:
                name = d.get("name") or d.get("packageName") or d.get("Name", "?")
                version = d.get("version") or d.get("PackageVersion", "")
                lines.append(f"- `{name}` @ {version}")
        lines.append("")
        prs = input_data.get("pull_requests") or []
        if prs:
            lines.append("## 近期 PR 变更（安全视角）")
            for pr in prs[:3]:
                lines.append(f"- PR #{pr.get('id')}: {pr.get('title', '')}")

    return "\n".join(lines)


def _chat_completion(db: Session, messages: list[dict], timeout: tuple[int, int] = (10, 60)) -> str:
    """调用公司 AI（复用 get_ai_config 的生效链：全局 KV → .env）"""
    cfg = get_ai_config(db, username=None)  # None = 走全局配置
    if not cfg["api_key"]:
        raise RuntimeError("AI 未配置：请在 backend/.env 设 AI_API_KEY，或在治理后台设全局 Key")

    body = {
        "model": cfg["model"],
        "messages": messages,
        "stream": False,
        "temperature": 0.2,  # 队友要确定性，温度低
    }
    try:
        resp = requests.post(
            f"{cfg['api_base']}/chat/completions",
            headers={"Authorization": f"Bearer {cfg['api_key']}"},
            json=body, timeout=timeout,
        )
        resp.raise_for_status()
        data = resp.json()
        return (data.get("choices") or [{}])[0].get("message", {}).get("content", "").strip()
    except requests.RequestException as e:
        detail = e.response.text[:300] if e.response else ""
        raise RuntimeError(f"AI 请求失败：{e} {detail}") from e


def _make_summary(full: str, max_len: int = 180) -> str:
    """从完整输出截取第一行（或前 max_len 字）作为一行摘要"""
    first_line = (full or "").split("\n")[0].strip()
    if len(first_line) <= max_len:
        return first_line
    return first_line[:max_len] + "…"


def run_teammate(db: Session, teammate_id: int, trigger_type: str = "manual",
                 trigger_source: str = "manual", manual_input: str = "") -> TeammateTask:
    """执行一次队友任务。

    流程：
    1. 校验队友存在 & active
    2. 创建 running 任务
    3. 从关联 DevOps 仓库拉取对应数据（按类型）
    4. 组装 prompt → AI → 输出
    5. 更新任务状态（done/failed）+ 摘要 + metrics
    """
    from services import devops_client  # 延迟导入，避免循环

    teammate = db.get(Teammate, teammate_id)
    if not teammate:
        raise ValueError(f"队友 #{teammate_id} 不存在")
    if teammate.status != "active":
        raise RuntimeError(f"队友「{teammate.name}」已暂停，请先激活")

    # 创建任务记录
    task = create_teammate_task(db, teammate.id, trigger_type, trigger_source,
                                manual_input or f"{TEAMMATE_TYPES.get(teammate.type, {}).get('label', '')} 手动触发")

    # 读取关联仓库
    repos = db.query(TeammateRepo).filter(TeammateRepo.teammate_id == teammate.id).all()
    repo_list = [{"project": r.project_name, "repo": r.repo_name, "url": r.repo_url} for r in repos]

    # 收集输入数据
    input_data: dict[str, Any] = {"repos": repo_list}
    collected_ok = False
    collect_errors: list[str] = []

    for r in repos:
        try:
            if teammate.type == "pr_reviewer":
                prs = devops_client.list_pull_requests(r.project_name, r.repo_name, status="active", top=5)
                # 取 diff（可选，失败不阻塞主要逻辑）
                for pr in prs:
                    try:
                        pr["diff"] = devops_client.get_pull_request_diff(r.project_name, r.repo_name, pr["pullRequestId"])
                    except Exception:
                        pr["diff"] = ""
                input_data.setdefault("pull_requests", []).extend(prs)

            elif teammate.type == "code_assistant":
                items = devops_client.query_work_items(
                    r.project_name,
                    wiql=f"SELECT * FROM WorkItems WHERE [System.TeamProject] = '{r.project_name}' "
                         f"AND [System.State] NOT IN ('Closed','Done','Resolved') ORDER BY [System.CreatedDate] DESC",
                    top=20,
                )
                input_data.setdefault("work_items", []).extend(items)

            elif teammate.type == "pmo_assistant":
                items = devops_client.query_work_items(
                    r.project_name,
                    wiql=f"SELECT * FROM WorkItems WHERE [System.TeamProject] = '{r.project_name}' "
                         f"ORDER BY [System.State] ASC",
                    top=50,
                )
                input_data.setdefault("work_items", []).extend(items)

            elif teammate.type == "security_scanner":
                deps = devops_client.get_dependency_manifest(r.project_name, r.repo_name)
                input_data.setdefault("dependencies", []).extend(deps)
                prs = devops_client.list_pull_requests(r.project_name, r.repo_name, status="completed", top=3)
                input_data.setdefault("pull_requests", []).extend(prs)

            collected_ok = True
        except Exception as e:
            err = f"{r.project_name}/{r.repo_name}: {e}"
            collect_errors.append(err)
            logger.warning("DevOps 数据拉取失败 %s", err)

    # 允许手动输入绕过 DevOps 空数据
    if not collected_ok and manual_input:
        input_data.setdefault("manual_text", manual_input)
        collected_ok = True
    elif not collected_ok:
        # 完全没拉到数据 → 失败
        task.status = "failed"
        task.error_message = "未从关联仓库获取到任何数据。请检查 DevOps PAT 配置或仓库设置。\n" + "\n".join(collect_errors)
        task.completed_at = datetime.now()
        db.commit()
        return task

    # 组装 prompt 并调用 AI
    try:
        sys_prompt = _resolve_teammate_prompt(teammate)
        user_msg = manual_input if manual_input and not repos else _build_user_message(teammate, input_data)
        messages = [
            {"role": "system", "content": sys_prompt},
            {"role": "user", "content": user_msg},
        ]
        result = _chat_completion(db, messages)

        # 更新任务
        task.status = "done"
        task.output_summary = _make_summary(result)
        task.output_detail = result

        # 简单 metrics 统计（按队友类型）
        metrics: dict[str, int] = {}
        if teammate.type == "pr_reviewer":
            metrics = {"prs_reviewed": len(input_data.get("pull_requests", []))}
        elif teammate.type == "code_assistant":
            metrics = {"items_analyzed": len(input_data.get("work_items", []))}
        elif teammate.type == "pmo_assistant":
            items = input_data.get("work_items", [])
            states: dict[str, int] = {}
            for it in items:
                st = (it.get("fields") or {}).get("System.State", "?")
                states[st] = states.get(st, 0) + 1
            metrics = {"items_total": len(items), **{f"state_{k}": v for k, v in states.items()}}
        elif teammate.type == "security_scanner":
            metrics = {"deps_scanned": len(input_data.get("dependencies", []))}
        task.metrics = metrics

    except RuntimeError as e:
        task.status = "failed"
        task.error_message = str(e)[:1000]
    except Exception as e:
        task.status = "failed"
        task.error_message = f"未知错误：{e}"

    task.completed_at = datetime.now()
    db.commit()
    db.refresh(task)
    return task


def get_teammate_dashboard_stats(db: Session) -> dict:
    """工作台概览统计"""
    total = db.query(Teammate).count()
    active = db.query(Teammate).filter(Teammate.status == "active").count()
    repos_count = db.query(TeammateRepo).count()
    # 本周完成任务数
    from datetime import timedelta
    week_ago = datetime.now() - timedelta(days=7)
    tasks_done_week = (db.query(TeammateTask)
                       .filter(TeammateTask.status == "done", TeammateTask.completed_at >= week_ago)
                       .count())
    tasks_done_total = db.query(TeammateTask).filter(TeammateTask.status == "done").count()
    return {
        "teammates_total": total,
        "teammates_active": active,
        "repos_count": repos_count,
        "tasks_done_total": tasks_done_total,
        "tasks_done_week": tasks_done_week,
    }
