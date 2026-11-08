#!/usr/bin/env python3
"""Export shareable application diagnostics from the production Compose project."""
import argparse
from datetime import datetime, timezone
import json
from pathlib import Path
import re
import subprocess

ROOT = Path(__file__).resolve().parents[1]
SCHEMA = "procentplus-diagnostic-v1"
EVENTS = {
    "api": {"http_failure", "http_exception", "startup_failure"},
    "web": {"request_error", "upstream_failure"},
    "automation": {"scheduler_failure", "task_started", "task_finished", "task_finding", "task_failure",
                   "retry_scheduled", "needs_attention"},
}
SERVICES = {"api", "web", "crm", "postgres", "proxy"}
ID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
TEXT_FIELDS = {
    "at": r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z",
    "route": r"/[A-Za-z0-9_/:.\[\]()-]{0,199}",
    "method": r"GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS",
    "digest": r"\d{1,16}(?:@[A-Z]\d{1,6})?",
    "errorType": r"Error|UnknownError|TypeError|RangeError|SyntaxError|AbortError|TimeoutError|"
                 r"AuditRequestError|SourceCollectionError|BudgetReached|DocumentModelAnswerError|"
                 r"BadRequestException|ForbiddenException|ConflictException|ServiceUnavailableException",
    "errorCode": r"ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|UND_ERR_CONNECT_TIMEOUT|"
                 r"UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|MODEL_DEADLINE|REQUEST_TIMEOUT|AUTOMATION_GATEWAY_TIMEOUT|"
                 r"UND_ERR_SOCKET|23505|40001|40P01|53300|57014|57P01|HTTP_[45]\d{2}",
    "kind": r"discover|refresh|render|route|action|proxy",
    "outcome": r"continuation|attention|completed",
    "reason": r"budget|cancelled|execution_failed|gateway_timeout",
    "action": r"[a-z_]{1,48}",
    "requestId": rf"(?:catalog-auto-)?{ID}",
    **dict.fromkeys(("runId", "taskId", "bankId", "productId"), ID),
}
NUMBER_FIELDS = {
    "status": (100, 599), "durationMs": (0, 86_400_000),
    "attempt": (1, 1000), "delayMs": (0, 86_400_000),
}


def objects(text):
    try:
        rows = json.loads(text)
        if isinstance(rows, list):
            yield from (row for row in rows if isinstance(row, dict))
        elif isinstance(rows, dict):
            yield rows
        return
    except ValueError:
        pass
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict):
            yield row


def safe_event(row):
    if row.get("schema") != SCHEMA:
        return None
    component = row.get("component")
    event = row.get("event")
    if not isinstance(component, str) or not isinstance(event, str) or event not in EVENTS.get(component, ()):
        return None
    selected = {"component": component, "event": event}
    for key, pattern in TEXT_FIELDS.items():
        value = row.get(key)
        if isinstance(value, str) and re.fullmatch(pattern, value):
            selected[key] = value
    for key, (minimum, maximum) in NUMBER_FIELDS.items():
        value = row.get(key)
        if type(value) is int and minimum <= value <= maximum:
            selected[key] = value
    return selected if "at" in selected else None


def safe_service(row):
    name = row.get("Service")
    if not isinstance(name, str) or name not in SERVICES:
        return None
    selected = {"service": name}
    for key, allowed in (
        ("State", {"created", "running", "paused", "restarting", "exited", "dead", "removing"}),
        ("Health", {"starting", "healthy", "unhealthy"})
    ):
        if isinstance(row.get(key), str) and row[key] in allowed:
            selected[key.lower()] = row[key]
    if type(row.get("ExitCode")) is int:
        selected["exitCode"] = row["ExitCode"]
    return selected


def compose(env_file, *arguments):
    try:
        result = subprocess.run(
            ["docker", "compose", "--env-file", env_file, "-f", "compose.production.yaml", *arguments],
            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=45
        )
    except (OSError, subprocess.TimeoutExpired):
        return "", "unavailable"
    # Application error records can arrive on either stream, depending on Compose.
    output = result.stdout + "\n" + result.stderr if arguments[0] == "logs" else result.stdout
    return output, "ok" if result.returncode == 0 else "unavailable"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--hours", type=int, default=24, choices=range(1, 73), metavar="1–72")
    parser.add_argument("--env-file", default=".env.production")
    args = parser.parse_args()
    logs, logs_state = compose(args.env_file, "logs", "--no-color", "--no-log-prefix",
                               "--since", f"{args.hours}h", "--tail", "1000", "api", "web")
    containers, containers_state = compose(args.env_file, "ps", "-a", "--format", "json")
    events = [entry for row in objects(logs) if (entry := safe_event(row))]
    services = [entry for row in objects(containers) if (entry := safe_service(row))]
    print(json.dumps({
        "schema": "procentplus-server-diagnostics-v1",
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "hours": args.hours,
        "collection": {"logs": logs_state, "services": containers_state},
        "services": services,
        "events": sorted(events, key=lambda item: item["at"])
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
