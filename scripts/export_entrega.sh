#!/usr/bin/env bash
# Exportación limpia para la entrega de la Hackatón: el árbol de un commit, sin historial de git.
#
# Uso: scripts/export_entrega.sh [ref] [carpeta_salida]
#   ref             commit o rama a exportar (por defecto HEAD)
#   carpeta_salida  dónde dejar los archivos (por defecto ./entrega)
#
# Genera:
#   <salida>/dropipilot-mcp/          código sin historial (para subir a un repositorio nuevo)
#   <salida>/dropipilot-mcp.zip       el mismo código en .zip
#   <salida>/torre-de-entregas.zip    la Skill de Claude, lista para subir a Claude
#
# Se detiene si encuentra referencias a sistemas internos que no se entregan.
set -euo pipefail

REF="${1:-HEAD}"
OUT="${2:-entrega}"
ROOT="$(git rev-parse --show-toplevel)"
cd "$ROOT"

# Lo que no se entrega: notas internas de la entrega y este mismo script.
EXCLUDE=(
  ":(exclude)docs/entrega-hackaton.md"
  ":(exclude)scripts/export_entrega.sh"
)
# Términos que no pueden aparecer en lo entregado (sin distinguir mayúsculas).
FORBIDDEN='marketia|market-ia|qilian|organization_id|dropi_mcp_conexiones|dropi_mcp_productos|dropi_mcp_cobertura|cod_orders|shipment_events|psycopg|software privado'

git rev-parse --verify --quiet "$REF^{commit}" >/dev/null || { echo "No existe el commit o rama: $REF" >&2; exit 1; }

STAGE="$(mktemp -d)"
trap 'rm -rf "$STAGE"' EXIT
git archive --format=tar "$REF" -- . "${EXCLUDE[@]}" | tar -x -C "$STAGE"

if hits="$(grep -rIniE "$FORBIDDEN" "$STAGE" | sed "s#^$STAGE/##")" && [ -n "$hits" ]; then
  echo "Exportación detenida: hay referencias que no se pueden entregar:" >&2
  echo "$hits" >&2
  exit 2
fi
if [ ! -f "$STAGE/skills/torre-de-entregas/SKILL.md" ]; then
  echo "Falta skills/torre-de-entregas/SKILL.md en $REF" >&2
  exit 3
fi

mkdir -p "$OUT"
OUT="$(cd "$OUT" && pwd)"
rm -rf "$OUT/dropipilot-mcp" "$OUT/dropipilot-mcp.zip" "$OUT/torre-de-entregas.zip"
cp -R "$STAGE" "$OUT/dropipilot-mcp"
(cd "$OUT" && zip -qr dropipilot-mcp.zip dropipilot-mcp)
(cd "$OUT/dropipilot-mcp/skills" && zip -qr "$OUT/torre-de-entregas.zip" torre-de-entregas)

echo "Exportado $(git rev-parse --short "$REF") sin historial en $OUT:"
echo "  dropipilot-mcp/  ($(find "$OUT/dropipilot-mcp" -type f | wc -l | tr -d ' ') archivos)"
echo "  dropipilot-mcp.zip  $(du -h "$OUT/dropipilot-mcp.zip" | cut -f1)"
echo "  torre-de-entregas.zip  $(du -h "$OUT/torre-de-entregas.zip" | cut -f1)"
echo "Para un repositorio nuevo: cd $OUT/dropipilot-mcp && git init && git add -A && git commit -m 'DropiPilot para la Hackatón Dropi 2026'"
