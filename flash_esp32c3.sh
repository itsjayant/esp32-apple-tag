#!/usr/bin/env bash
set -euo pipefail

# Flash Macless-Haystack firmware + keyfile to ESP32-C3 SuperMini (V1601, 4MB Flash)
#
# Verified offsets for ESP32-C3 (4MB) with firmware/ESP32/with_key.csv:
#   0x0       bootloader.bin  (ESP32-C3 ROM bootloader offset; classic ESP32 uses 0x1000)
#   0x8000    partitions.bin  (ESP-IDF partition table)
#   0x10000   firmware.bin    (factory app partition, 1M)
#   0x110000  *_keyfile       (key data partition, 1M)

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
ESPTOOL="${SCRIPT_DIR}/.venv/bin/esptool"
FIRMWARE_DIR="${1:-${SCRIPT_DIR}/output/esp32c3-firmware}"
KEYFILE="${2:-${SCRIPT_DIR}/output/ESP32C3_keyfile}"
PORT="${ESP_PORT:-}"
BAUD="${ESP_BAUD:-460800}"
ERASE="${ERASE_FIRST:-0}"

if [[ ! -x "${ESPTOOL}" ]]; then
    echo "Error: esptool not found at ${ESPTOOL}" >&2
    exit 1
fi

for f in bootloader.bin partitions.bin firmware.bin; do
    if [[ ! -f "${FIRMWARE_DIR}/${f}" ]]; then
        echo "Error: Missing ${FIRMWARE_DIR}/${f}" >&2
        echo "Note: Upstream dchristl/macless-haystack releases only bundle classic ESP32 and ESP32-S3 binaries." >&2
        echo "Build ESP32-C3 binaries with PlatformIO first (see README / instructions), then pass the build dir as \$1." >&2
        exit 1
    fi
done

if [[ ! -f "${KEYFILE}" ]]; then
    echo "Error: Keyfile not found at ${KEYFILE}" >&2
    exit 1
fi

if [[ -z "${PORT}" ]]; then
    PORT="$(ls /dev/cu.usbmodem* 2>/dev/null | head -n 1 || true)"
fi

if [[ -z "${PORT}" ]]; then
    echo "Error: No ESP32-C3 USB serial port detected (/dev/cu.usbmodem*)." >&2
    echo "Plug in the ESP32-C3 SuperMini (hold BOOT, tap RST, release BOOT if needed) or set ESP_PORT=/dev/cu.usbmodemXXXX." >&2
    exit 1
fi

echo "Chip:         esp32c3 (4MB, DIO)"
echo "Port:         ${PORT}"
echo "Baud:         ${BAUD}"
echo "Firmware dir: ${FIRMWARE_DIR}"
echo "Keyfile:      ${KEYFILE}"

if [[ "${ERASE}" == "1" ]]; then
    echo "Erasing flash..."
    "${ESPTOOL}" --chip esp32c3 --port "${PORT}" --baud "${BAUD}" erase-flash
fi

echo "Flashing bootloader, partition table, firmware, and keyfile..."
"${ESPTOOL}" \
    --chip esp32c3 \
    --port "${PORT}" \
    --baud "${BAUD}" \
    --before default-reset \
    --after hard-reset \
    write-flash \
    --flash-mode dio \
    --flash-freq 80m \
    --flash-size 4MB \
    0x0      "${FIRMWARE_DIR}/bootloader.bin" \
    0x8000   "${FIRMWARE_DIR}/partitions.bin" \
    0x10000  "${FIRMWARE_DIR}/firmware.bin" \
    0x110000 "${KEYFILE}"

echo "Done! Tap the RST button on the ESP32-C3 SuperMini to start BLE Find My advertisements."
