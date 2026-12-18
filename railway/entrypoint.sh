#!/bin/sh
set -eu

DATA_DIR="/app/endpoint/data"
CONFIG_FILE="${DATA_DIR}/config.ini"
ADI_AUTH_FILE="${DATA_DIR}/auth_adi.json"
LEGACY_AUTH_FILE="${DATA_DIR}/auth.json"
COREADI_FILE="${DATA_DIR}/CoreADI.x86_64"

mkdir -p "${DATA_DIR}"

# Seed or synchronize config.ini on the persistent volume from environment variables
python - <<'PY'
import configparser
import os
from pathlib import Path

config_path = Path("/app/endpoint/data/config.ini")
cfg = configparser.RawConfigParser()
if config_path.exists():
    cfg.read(config_path)

if "Settings" not in cfg:
    cfg["Settings"] = {}

s = cfg["Settings"]

def esc(val: str) -> str:
    # Escape '%' because mh_config.py reads with default BasicInterpolation
    return val.replace("%", "%%")

s["port"] = os.environ.get("PORT") or s.get("port") or "6176"
s["binding_address"] = os.environ.get("BINDING_ADDRESS") or s.get("binding_address") or "0.0.0.0"
s["loglevel"] = os.environ.get("LOGLEVEL") or s.get("loglevel") or "INFO"
s["anisette_url"] = os.environ.get("ANISETTE_URL") or s.get("anisette_url") or "http://anisette:6969"
s.setdefault("appleid", "")
s.setdefault("appleid_pass", "")
s.setdefault("cert", "certificate.pem")
s.setdefault("priv_key", "privkey.pem")

if "ENDPOINT_USER" in os.environ and os.environ["ENDPOINT_USER"] != "":
    s["endpoint_user"] = esc(os.environ["ENDPOINT_USER"])
else:
    s.setdefault("endpoint_user", "")

if "ENDPOINT_PASS" in os.environ and os.environ["ENDPOINT_PASS"] != "":
    s["endpoint_pass"] = esc(os.environ["ENDPOINT_PASS"])
else:
    s.setdefault("endpoint_pass", "")

require_auth = os.environ.get("REQUIRE_ENDPOINT_AUTH", "true").lower() in ("1", "true", "yes")
if require_auth and (not s.get("endpoint_user") or not s.get("endpoint_pass")):
    raise SystemExit(
        "ERROR: Endpoint authentication is required (REQUIRE_ENDPOINT_AUTH=true). "
        "Set both ENDPOINT_USER and ENDPOINT_PASS environment variables (or configure them in /app/endpoint/data/config.ini)."
    )

with config_path.open("w") as f:
    cfg.write(f)
PY

if [ "${AUTO_UPDATE_REPO:-false}" = "true" ] && [ -x /app/endpoint/updateRepo ]; then
    /app/endpoint/updateRepo || echo "Warning: updateRepo failed; continuing with bundled code."
fi

# Non-interactive container boot (e.g. Railway PID 1) before Apple ID registration:
# Wait instead of crash-looping so `railway ssh` can attach cleanly to place CoreADI.x86_64
# and run `mh-register`.
if [ ! -f "${ADI_AUTH_FILE}" ] && [ ! -f "${LEGACY_AUTH_FILE}" ] && [ ! -t 0 ]; then
    echo "========================================================================"
    echo "Macless-Haystack is waiting for initial Apple ID + 2FA registration."
    echo "Persistent data dir: ${DATA_DIR}"
    if [ ! -f "${COREADI_FILE}" ]; then
        echo "  1) Place the extracted x86_64 CoreADI library at: ${COREADI_FILE}"
    else
        echo "  1) CoreADI.x86_64 detected at: ${COREADI_FILE}"
    fi
    echo "  2) Open an interactive shell (e.g. 'railway ssh') and run: mh-register"
    echo "  3) Once ${ADI_AUTH_FILE} is created, this service will start automatically."
    echo "========================================================================"
    while [ ! -f "${ADI_AUTH_FILE}" ] && [ ! -f "${LEGACY_AUTH_FILE}" ]; do
        sleep 5
    done
    echo "Authentication file detected! Starting Macless-Haystack endpoint..."
fi

exec python -u /app/endpoint/mh_endpoint.py
