#!/bin/sh
set -eu

seed="/app/seed-data/dropi_cod_coverage_scan.json"
target="${DROPI_COD_COVERAGE_PATH:-/app/persistent/dropi_cod_coverage_scan.json}"

python - "$seed" "$target" <<'PY'
import json
import os
import sys
import tempfile
from datetime import datetime
from pathlib import Path

seed = Path(sys.argv[1])
target = Path(sys.argv[2])

def timestamp(path: Path) -> float:
    try:
        value = json.loads(path.read_text(encoding="utf-8")).get("captured_at")
        if not value:
            return 0.0
        return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    except (OSError, ValueError, TypeError, AttributeError):
        return 0.0

if seed.is_file() and (not target.is_file() or timestamp(seed) > timestamp(target)):
    target.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=target.parent, delete=False) as tmp:
        tmp.write(seed.read_bytes())
        tmp_path = Path(tmp.name)
    os.replace(tmp_path, target)
PY

exec "$@"
