#!/usr/bin/env bash
# Construit la version d'essai de Hune pour Windows (package agent/internal/trial), sans rien
# publier ni pousser. Résultat : dist/Hune-Essai.exe, à donner au propriétaire du projet.
# Usage : scripts/build-essai.sh
set -euo pipefail
cd "$(dirname "$0")/.."

# Heure de Paris : c'est ce nom que Hune affiche en haut, à côté du logo.
VERSION="essai-$(TZ=Europe/Paris date +%d.%m-%Hh%M)" scripts/build.sh windows/amd64
mv dist/hune-windows-amd64.exe dist/Hune-Essai.exe
ls -lh dist/Hune-Essai.exe
