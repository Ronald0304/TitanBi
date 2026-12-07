#!/usr/bin/env bash
set -euo pipefail

# Comprime los videos de recursos_proy a 1280 px, sin audio, 12 s máximo, y genera su póster.
# Uso: bash herramientas/comprimir_videos.sh "C:/Users/hp/Downloads/recursos_proy"

ORIGEN="${1:-}"
DESTINO="publico/medios/videos"
FF="node_modules/ffmpeg-static/ffmpeg.exe"

if [[ -z "$ORIGEN" ]]; then
  echo "Error: indique la carpeta de origen. Ejemplo: bash herramientas/comprimir_videos.sh \"C:/Users/hp/Downloads/recursos_proy\"" >&2
  exit 1
fi

if [[ ! -x "$FF" && ! -f "$FF" ]]; then
  echo "Error: no se encontró ffmpeg en $FF" >&2
  exit 1
fi

mkdir -p "$DESTINO"

declare -A LISTA=(
  [tajo-dron]="mixkit-45821-tajo-dron-1.mp4"
  [tajo-dron-2]="mixkit-48993-tajo-dron-2.mp4"
  [cordillera-andes]="mixkit-9645-cordillera-andes.mp4"
  [andes-valle]="mixkit-9719-andes-valle.mp4"
  [lingotes-fabricacion]="mixkit-2861-fabricacion-lingotes-oro.mp4"
  [lingotes-estante]="mixkit-2862-lingotes-oro-estante.mp4"
  [metal-fundido]="mixkit-20906-metal-fundido.mp4"
  [camion-mina]="mixkit-45817-camion-carretera-mina.mp4"
  [interior-mina]="mixkit-46139-interior-mina.mp4"
  [ejecutivos]="mixkit-23243-ejecutivo-ingenieros.mp4"
  [buque-puerto]="mixkit-35869-buque-saliendo-puerto.mp4"
  [puerto-shanghai]="mixkit-31011-puerto-shanghai.mp4"
  [minerales-dorados]="mixkit-32990-cueva-minerales-dorados.mp4"
  [ingenieros-planos]="mixkit-23511-ingenieros-planos.mp4"
  [trabajadores-casco]="mixkit-46753-trabajadores-casco.mp4"
  [excavadoras]="mixkit-49191-excavadoras-mina.mp4"
)

for nombre in "${!LISTA[@]}"; do
  archivo_entrada="$ORIGEN/${LISTA[$nombre]}"
  archivo_video="$DESTINO/$nombre.mp4"
  archivo_poster="$DESTINO/$nombre.jpg"

  if [[ ! -f "$archivo_entrada" ]]; then
    echo "Aviso: no se encontró $archivo_entrada, se omite." >&2
    continue
  fi

  "$FF" -y -loglevel error \
    -ss 0.5 -t 12 -i "$archivo_entrada" \
    -vf "scale=1280:-2,fps=30" \
    -c:v libx264 -preset veryfast -crf 30 -pix_fmt yuv420p \
    -an -movflags +faststart \
    "$archivo_video"

  "$FF" -y -loglevel error \
    -ss 1.5 -i "$archivo_video" \
    -frames:v 1 -q:v 4 \
    "$archivo_poster"

  echo "listo: $nombre"
done