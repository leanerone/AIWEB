"""AI 队友路由：工作台 + 队友 CRUD + 触发执行 + 任务历史。

所有接口挂 /api 前缀（在 main.py 统一 include_router）。
"""
from __future__ import annotations

from datetime import datetime
from typing import Any

from database.models import Teammate, TeammateRepo, TeammateRule, TeammateTask
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from routes.deps import get_current_user, require_admin
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from database.session import SessionLocal
from services.teammate_engine import (TEAMMATE_TYPES, get_teammate_dashboard_stats,
                                      run_teammate)

router = APIRouter()


# ── 依赖：DB session ──────────────────────────────────────


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


# ═══════════════════════════════════════════════════════════════════
# 请求 / 响应模型
# ═══════════════════════════════════════════════════════════════════


class TeammateCreate(BaseModel):
    name: str
    type: str  # pmo_assistant / code_assistant / pr_reviewer / security_scanner
    description: str = ""
    avatar_emoji: str = "🤖"


class TeammateUpdate(BaseModel):
    name: str | None = None
    description: str | None = None
    status: str | None = None  # active / paused
    avatar_emoji: str | None = None


class RepoLink(BaseModel):
    project_name: str
    repo_name: str
    repo_url: str = ""
    trigger_events: list[str] = []


class RuleConfig(BaseModel):
    rule_key: str
    rule_label: str = ""
    config: dict = {}
    enabled: bool = True


class TriggerTask(BaseModel):
    manual_input: str = ""  # 手动触发时可选直接输入文本


# ═══════════════════════════════════════════════════════════════════
# 辅助函数
# ═══════════════════════════════════════════════════════════════════


def _serialize_teammate(db: Session, t: Teammate) -> dict:
    repos_count = db.query(TeammateRepo).filter(TeammateRepo.teammate_id == t.id).count()
    tasks_done = db.query(TeammateTask).filter(
        TeammateTask.teammate_id == t.id, TeammateTask.status == "done"
    ).count()
    tasks_total = db.query(TeammateTask).filter(TeammateTask.teammate_id == t.id).count()
    # 取最近一次任务
    last_task = (db.query(TeammateTask)
                 .filter(TeammateTask.teammate_id == t.id)
                 .order_by(desc(TeammateTask.started_at)).first())
    meta = TEAMMATE_TYPES.get(t.type, {})
    return {
        "id": t.id,
        "name": t.name,
        "type": t.type,
        "type_label": meta.get("label", t.type),
        "type_desc": meta.get("desc", ""),
        "avatar_emoji": t.avatar_emoji,
        "description": t.description,
        "status": t.status,
        "repos_count": repos_count,
        "tasks_done": tasks_done,
        "tasks_total": tasks_total,
        "last_task_summary": last_task.output_summary if last_task else "",
        "last_task_at": last_task.completed_at.isoformat() if last_task and last_task.completed_at else None,
        "created_by": t.created_by,
        "created_at": t.created_at.isoformat(),
        "updated_at": t.updated_at.isoformat(),
    }


def _serialize_task(db: Session, task: TeammateTask) -> dict:
    return {
        "id": task.id,
        "teammate_id": task.teammate_id,
        "trigger_type": task.trigger_type,
        "trigger_source": task.trigger_source,
        "status": task.status,
        "input_summary": task.input_summary,
        "output_summary": task.output_summary,
        "output_detail": task.output_detail,
        "metrics": task.metrics,
        "error_message": task.error_message,
        "started_at": task.started_at.isoformat(),
        "completed_at": task.completed_at.isoformat() if task.completed_at else None,
    }


# ═══════════════════════════════════════════════════════════════════
# 工作台概览
# ═══════════════════════════════════════════════════════════════════


@router.get("/teammates/dashboard")
def dashboard(db: Session = Depends(get_db), user=Depends(get_current_user)):
    stats = get_teammate_dashboard_stats(db)
    all_teammates = db.query(Teammate).order_by(desc(Teammate.created_at)).all()
    cards = [_serialize_teammate(db, t) for t in all_teammates]

    # 可用队友类型清单（前端「新建队友」弹窗用）
    available_types = [
        {
            "key": k,
            "label": v["label"],
            "emoji": v["emoji"],
            "desc": v["desc"],
        }
        for k, v in TEAMMATE_TYPES.items()
    ]

    return {"success": True, "data": {"stats": stats, "teammates": cards, "available_types": available_types}}


# ═══════════════════════════════════════════════════════════════════
# 队友 CRUD
# ═══════════════════════════════════════════════════════════════════


@router.get("/teammates")
def list_teammates(db: Session = Depends(get_db), user=Depends(get_current_user)):
    rows = db.query(Teammate).order_by(desc(Teammate.created_at)).all()
    return {"success": True, "data": [_serialize_teammate(db, t) for t in rows]}


@router.post("/teammates")
def create_teammate(body: TeammateCreate, db: Session = Depends(get_db),
                     user=Depends(get_current_user)):
    if body.type not in TEAMMATE_TYPES:
        raise HTTPException(400, f"无效的队友类型 {body.type}，可选：{list(TEAMMATE_TYPES)}")
    t = Teammate(
        name=body.name.strip()[:128],
        type=body.type,
        description=body.description[:2000],
        avatar_emoji=body.avatar_emoji or TEAMMATE_TYPES[body.type]["emoji"],
        status="active",
        created_by=user.username,
    )
    db.add(t)
    db.commit()
    db.refresh(t)
    return {"success": True, "data": _serialize_teammate(db, t)}


@router.get("/teammates/{tid}")
def get_teammate(tid: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    t = db.get(Teammate, tid)
    if not t:
        raise HTTPException(404, "队友不存在")
    data = _serialize_teammate(db, t)
    # 关联仓库
    repos = (db.query(TeammateRepo).filter(TeammateRepo.teammate_id == tid)
             .order_by(TeammateRepo.id)).all()
    data["repos"] = [
        {"id": r.id, "project_name": r.project_name, "repo_name": r.repo_name,
         "repo_url": r.repo_url, "trigger_events": r.trigger_events}
        for r in repos
    ]
    # 规则
    rules = db.query(TeammateRule).filter(TeammateRule.teammate_id == tid).all()
    data["rules"] = [
        {"id": r.id, "rule_key": r.rule_key, "rule_label": r.rule_label,
         "config": r.config, "enabled": r.enabled}
        for r in rules
    ]
    return {"success": True, "data": data}


@router.put("/teammates/{tid}")
def update_teammate(tid: int, body: TeammateUpdate, db: Session = Depends(get_db),
                    user=Depends(get_current_user)):
    t = db.get(Teammate, tid)
    if not t:
        raise HTTPException(404, "队友不存在")
    if body.name is not None:
        t.name = body.name.strip()[:128]
    if body.description is not None:
        t.description = body.description[:2000]
    if body.status is not None and body.status in ("active", "paused"):
        t.status = body.status
    if body.avatar_emoji is not None:
        t.avatar_emoji = body.avatar_emoji[:8]
    db.commit()
    db.refresh(t)
    return {"success": True, "data": _serialize_teammate(db, t)}


@router.delete("/teammates/{tid}")
def delete_teammate(tid: int, db: Session = Depends(get_db), user=Depends(require_admin)):
    t = db.get(Teammate, tid)
    if not t:
        raise HTTPException(404, "队友不存在")
    db.delete(t)
    db.commit()
    return {"success": True, "data": None}


# ═══════════════════════════════════════════════════════════════════
# 关联仓库
# ═══════════════════════════════════════════════════════════════════


@router.post("/teammates/{tid}/repos")
def link_repo(tid: int, body: RepoLink, db: Session = Depends(get_db),
              user=Depends(get_current_user)):
    t = db.get(Teammate, tid)
    if not t:
        raise HTTPException(404, "队友不存在")
    r = TeammateRepo(
        teammate_id=tid,
        project_name=body.project_name.strip()[:128],
        repo_name=body.repo_name.strip()[:128],
        repo_url=body.repo_url.strip()[:512],
        trigger_events=body.trigger_events or [],
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return {"success": True, "data": {"id": r.id, "project_name": r.project_name,
                                      "repo_name": r.repo_name, "repo_url": r.repo_url,
                                      "trigger_events": r.trigger_events}}


@router.delete("/teammates/{tid}/repos/{rid}")
def unlink_repo(tid: int, rid: int, db: Session = Depends(get_db),
                user=Depends(get_current_user)):
    r = db.get(TeammateRepo, rid)
    if not r or r.teammate_id != tid:
        raise HTTPException(404, "关联仓库不存在")
    db.delete(r)
    db.commit()
    return {"success": True, "data": None}


# ═══════════════════════════════════════════════════════════════════
# 规则配置
# ═══════════════════════════════════════════════════════════════════


@router.post("/teammates/{tid}/rules")
def add_rule(tid: int, body: RuleConfig, db: Session = Depends(get_db),
             user=Depends(get_current_user)):
    t = db.get(Teammate, tid)
    if not t:
        raise HTTPException(404, "队友不存在")
    r = TeammateRule(teammate_id=tid, rule_key=body.rule_key[:64],
                     rule_label=body.rule_label[:128], config=body.config, enabled=body.enabled)
    db.add(r)
    db.commit()
    db.refresh(r)
    return {"success": True, "data": {"id": r.id, "rule_key": r.rule_key,
                                      "rule_label": r.rule_label, "config": r.config,
                                      "enabled": r.enabled}}


@router.put("/teammates/{tid}/rules/{rid}")
def update_rule(tid: int, rid: int, body: RuleConfig, db: Session = Depends(get_db),
                user=Depends(get_current_user)):
    r = db.get(TeammateRule, rid)
    if not r or r.teammate_id != tid:
        raise HTTPException(404, "规则不存在")
    r.rule_key = body.rule_key[:64]
    r.rule_label = body.rule_label[:128]
    r.config = body.config
    r.enabled = body.enabled
    db.commit()
    db.refresh(r)
    return {"success": True, "data": {"id": r.id, "rule_key": r.rule_key,
                                      "rule_label": r.rule_label, "config": r.config,
                                      "enabled": r.enabled}}


@router.delete("/teammates/{tid}/rules/{rid}")
def delete_rule(tid: int, rid: int, db: Session = Depends(get_db),
                user=Depends(require_admin)):
    r = db.get(TeammateRule, rid)
    if not r or r.teammate_id != tid:
        raise HTTPException(404, "规则不存在")
    db.delete(r)
    db.commit()
    return {"success": True, "data": None}


# ═══════════════════════════════════════════════════════════════════
# 触发执行
# ═══════════════════════════════════════════════════════════════════


@router.post("/teammates/{tid}/run")
def trigger_run(tid: int, body: TriggerTask | None = None,
                db: Session = Depends(get_db), user=Depends(get_current_user)):
    """手动触发队友执行。同步返回任务记录（执行本身是同步的，等待 AI 返回）。"""
    try:
        task = run_teammate(db, tid, trigger_type="manual",
                            trigger_source=user.username,
                            manual_input=(body.manual_input if body else "") or "")
    except (ValueError, RuntimeError) as e:
        raise HTTPException(400, str(e))
    return {"success": True, "data": _serialize_task(db, task)}


# ═══════════════════════════════════════════════════════════════════
# 任务历史
# ═══════════════════════════════════════════════════════════════════


@router.get("/teammates/{tid}/tasks")
def list_tasks(tid: int, limit: int = 20, db: Session = Depends(get_db),
               user=Depends(get_current_user)):
    t = db.get(Teammate, tid)
    if not t:
        raise HTTPException(404, "队友不存在")
    rows = (db.query(TeammateTask)
            .filter(TeammateTask.teammate_id == tid)
            .order_by(desc(TeammateTask.started_at))
            .limit(max(1, min(limit, 100))).all())
    return {"success": True, "data": [_serialize_task(db, x) for x in rows]}


@router.get("/teammates/tasks/{task_id}")
def get_task(task_id: int, db: Session = Depends(get_db), user=Depends(get_current_user)):
    task = db.get(TeammateTask, task_id)
    if not task:
        raise HTTPException(404, "任务不存在")
    return {"success": True, "data": _serialize_task(db, task)}


# ═══════════════════════════════════════════════════════════════════
# DevOps 连通性测试
# ═══════════════════════════════════════════════════════════════════


@router.get("/teammates/devops/test")
def test_devops(db: Session = Depends(get_db), user=Depends(get_current_user)):
    """测试 Azure DevOps PAT 配置是否正确"""
    from services import devops_client
    try:
        projects = devops_client.list_projects()
        return {"success": True, "data": {"connected": True, "projects": [p.get("name") for p in projects[:10]]}}
    except RuntimeError as e:
        return {"success": True, "data": {"connected": False, "error": str(e)[:300]}}
