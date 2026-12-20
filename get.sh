#!/usr/bin/env bash
# One-line install for macOS / Linux:
#   curl -fsSL https://raw.githubusercontent.com/Anglmsrr/mange-ou-passe/main/get.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/Anglmsrr/mange-ou-passe/main/get.sh | bash -s -- --test
# Downloads the project into ./mange-ou-passe (or $MOP_DIR), then runs install.sh.
set -euo pipefail
REPO="Anglmsrr/mange-ou-passe"
DIR="${MOP_DIR:-mange-ou-passe}"

if [ -d "$DIR/.git" ]; then
  echo "→ mise à jour de $DIR"
  git -C "$DIR" pull --ff-only
elif [ -e "$DIR" ]; then
  echo "✘ $DIR existe déjà (choisis un autre dossier : MOP_DIR=autre-nom)"; exit 1
elif command -v git >/dev/null; then
  echo "→ téléchargement dans $DIR"
  git clone --depth 1 "https://github.com/$REPO.git" "$DIR"
else
  echo "→ téléchargement dans $DIR (archive, git absent)"
  mkdir -p "$DIR"
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/refs/heads/main" | tar -xz --strip-components=1 -C "$DIR"
fi

cd "$DIR"
chmod +x install.sh
exec ./install.sh "$@"
