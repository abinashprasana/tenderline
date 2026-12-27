"""The always-on landing page in render/render.yaml stays in step with the server it hands people over to."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest
import yaml
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tenderline.api.webapp import mount_web

BLUEPRINT = Path(__file__).resolve().parents[2] / "render" / "render.yaml"
APP_URL = "https://tenderline.onrender.com"


@pytest.fixture(scope="module")
def site() -> dict[str, Any]:
    services = yaml.safe_load(BLUEPRINT.read_text(encoding="utf-8"))["services"]
    found: dict[str, Any] = next(s for s in services if s.get("runtime") == "static")
    return found


def test_it_sends_the_servers_security_headers(site: dict[str, Any], tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<!doctype html>")
    app = FastAPI()
    mount_web(app, str(tmp_path))
    server = TestClient(app).get("/").headers
    ours = {h["name"]: h["value"] for h in site["headers"]}
    assert all(h["path"] == "/*" for h in site["headers"])
    assert ours == {name: server[name] for name in ours}
    assert set(ours) == {
        "Content-Security-Policy",
        "Permissions-Policy",
        "X-Content-Type-Options",
        "Referrer-Policy",
        "X-Frame-Options",
    }


def test_only_two_public_requests_reach_the_server(site: dict[str, Any]) -> None:
    routes = [(r["type"], r["source"], r["destination"]) for r in site["routes"]]
    assert routes == [
        ("rewrite", "/healthz", f"{APP_URL}/healthz"),
        ("rewrite", "/v1/metadata", f"{APP_URL}/v1/metadata"),
        ("rewrite", "/*", "/index.html"),
    ]
    assert {"key": "VITE_APP_URL", "value": APP_URL} in site["envVars"]
