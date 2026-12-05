"""Azure DevOps REST API 客户端。

封装常用查询：PR 列表、PR 详情+Diff、Work Item 查询、仓库列表。
认证用 PAT（Personal Access Token），从 settings 读取。

微软 DevOps API 文档：https://learn.microsoft.com/en-us/rest/api/azure/devops/
"""
from __future__ import annotations

import base64
import logging
from typing import Any

import requests

from config import settings

logger = logging.getLogger("aiweb.devops")


def _auth_header() -> dict[str, str]:
    """PAT 认证：HTTP Basic，用户名任意，密码=PAT"""
    org = settings.AZURE_DEVOPS_ORG
    pat = settings.AZURE_DEVOPS_PAT
    if not org or not pat:
        raise RuntimeError(
            "Azure DevOps 未配置：请在 backend/.env 设置 AZURE_DEVOPS_ORG 和 AZURE_DEVOPS_PAT"
        )
    token = base64.b64encode(f":{pat}".encode()).decode()
    return {"Authorization": f"Basic {token}", "Content-Type": "application/json"}


def _base_url() -> str:
    return f"https://dev.azure.com/{settings.AZURE_DEVOPS_ORG}"


def _get(path: str, params: dict | None = None, timeout: tuple[int, int] = (10, 30)) -> Any:
    """通用 GET；raise_for_status 失败时转成 RuntimeError 并记录"""
    url = f"{_base_url()}{path}"
    try:
        resp = requests.get(url, headers=_auth_header(), params=params, timeout=timeout)
        resp.raise_for_status()
        return resp.json()
    except requests.RequestException as e:
        detail = ""
        if e.response is not None:
            detail = e.response.text[:300]
        logger.warning("DevOps API 调用失败 GET %s: %s %s", path, e, detail)
        raise RuntimeError(f"DevOps API 失败：{e} {detail}") from e


# ── 仓库 & 项目 ──────────────────────────────────────────────


def list_projects() -> list[dict]:
    """列出组织下所有项目"""
    data = _get("/_apis/projects", params={"api-version": "7.1", "$top": 100})
    return data.get("value", [])


def list_repos(project: str) -> list[dict]:
    """列出某项目下所有仓库"""
    data = _get(f"/{project}/_apis/git/repositories", params={"api-version": "7.1"})
    return data.get("value", [])


# ── Pull Requests ────────────────────────────────────────────


def list_pull_requests(project: str, repo: str,
                       status: str = "active", top: int = 20) -> list[dict]:
    """列出仓库的 PR；status: active / completed / abandoned / all"""
    data = _get(f"/{project}/_apis/git/repositories/{repo}/pullrequests",
                params={"api-version": "7.1", "searchCriteria.status": status, "$top": top})
    return data.get("value", [])


def get_pull_request(project: str, repo: str, pr_id: int) -> dict:
    """获取 PR 详情（含描述、作者、源/目标分支）"""
    data = _get(f"/{project}/_apis/git/repositories/{repo}/pullrequests/{pr_id}",
                params={"api-version": "7.1"})
    return data


def get_pull_request_diff(project: str, repo: str, pr_id: int) -> str:
    """获取 PR 的代码 Diff（字符串格式）"""
    try:
        _get(f"/{project}/_apis/git/repositories/{repo}/pullrequests/{pr_id}")
    except RuntimeError as e:
        raise e  # 先探测 PR 存在，再取 diff

    # Git 仓库分支对比：sourceRef → targetRef
    pr = get_pull_request(project, repo, pr_id)
    source = pr.get("sourceRefName", "")
    target = pr.get("targetRefName", "")
    if not source or not target:
        return ""

    try:
        data = _get(
            f"/{project}/_apis/git/repositories/{repo}/diffs/commits",
            params={
                "api-version": "7.1",
                "baseVersion": target,
                "targetVersion": source,
            },
            timeout=(10, 60),
        )
    except RuntimeError as e:
        logger.warning("Diff 获取失败，尝试 alternateRefs: %s", e)
        try:
            data = _get(
                f"/{project}/_apis/git/repositories/{repo}/diffs/commits",
                params={
                    "api-version": "7.1",
                    "baseVersion": target,
                    "targetVersion": source,
                    "repositoryId": repo,
                },
                timeout=(10, 60),
            )
        except RuntimeError:
            return ""

    # 简化为 patch 文本（DevOps 的 diff API 返回结构较复杂，这里尽力提取）
    patches: list[str] = []
    for change in data.get("changes", []) if isinstance(data, dict) else []:
        item = change.get("item", {})
        path = item.get("path", "?")
        old_content = change.get("oldContent", {}).get("content", "") or ""
        new_content = change.get("newContent", {}).get("content", "") or ""
        if old_content or new_content:
            patches.append(f"# File: {path}\n--- BEFORE\n{old_content[:2000]}\n+++ AFTER\n{new_content[:2000]}\n")
    return "\n".join(patches)


# ── Work Items（Issue/任务） ─────────────────────────────────


def query_work_items(project: str, wiql: str, top: int = 50) -> list[dict]:
    """用 WIQL 查询 Work Item"""
    url = f"{_base_url()}/{project}/_apis/wit/wiql?api-version=7.1"
    try:
        resp = requests.post(url, headers=_auth_header(), json={"query": wiql, "top": top}, timeout=(10, 30))
        resp.raise_for_status()
        data = resp.json()
    except requests.RequestException as e:
        detail = e.response.text[:300] if e.response else ""
        logger.warning("WIQL 查询失败：%s %s", e, detail)
        return []

    ids = [row.get("id") for row in data.get("workItems", [])]
    if not ids:
        return []
    return get_work_items(project, ids)


def get_work_items(project: str, ids: list[int]) -> list[dict]:
    """批量获取 Work Item 详情"""
    ids_str = ",".join(str(i) for i in ids[:200])  # API 限制单次 200
    try:
        data = _get(f"/{project}/_apis/wit/workitems", params={"api-version": "7.1", "ids": ids_str})
    except RuntimeError:
        return []
    return data.get("value", [])


# ── 安全扫描（依赖清单） ────────────────────────────────────


def get_dependency_manifest(project: str, repo: str) -> list[dict]:
    """获取仓库的依赖清单（如果 DevOps 有启用 Dependency 扫描）。
    实际上 Azure Artifacts/Governance 模块提供，此处兜底返回空列表。"""
    try:
        data = _get(
            f"/{project}/_apis/dependencygraph/Repositories/{repo}/dependencies",
            params={"api-version": "7.1-preview"},
            timeout=(10, 20),
        )
        return data.get("value", [])
    except RuntimeError:
        return []
