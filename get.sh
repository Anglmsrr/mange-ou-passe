#!/usr/bin/env bash
# One-line install for macOS / Linux:
#   curl -fsSL https://raw.githubusercontent.com/Anglmsrr/mange-ou-passe/main/get.sh | bash
#   curl -fsSL https://raw.githubusercontent.com/Anglmsrr/mange-ou-passe/main/get.sh | bash -s -- --no-app
# Downloads the project into ./mange-ou-passe (or $MOP_DIR), or updates it, then runs install.sh
# (which asks what to do; options such as --yes, --no-app, --test are passed to it).
set -euo pipefail
REPO="Anglmsrr/mange-ou-passe"
DIR="${MOP_DIR:-mange-ou-passe}"

if [ -d "$DIR/.git" ]; then
  echo "→ mise à jour de $DIR"
  git -C "$DIR" pull --ff-only
elif [ -f "$DIR/install.sh" ]; then
  echo "→ $DIR existe déjà : l'installeur va le mettre à jour"
  cd "$DIR"; exec bash ./install.sh --update "$@"
elif [ -e "$DIR" ]; then
  echo "✘ $DIR existe déjà (choisis un autre dossier : MOP_DIR=autre-nom)"; exit 1
elif command -v git >/dev/null; then
  echo "→ téléchargement dans $DIR"
  git clone --depth 1 "https://github.com/$REPO.git" "$DIR"
else
  echo "→ téléchargement dans $DIR (archive, git absent)"
  SHA="$(curl -fsSL -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$REPO/commits/main")"
  mkdir -p "$DIR"
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$SHA" | tar -xz --strip-components=1 -C "$DIR"
  echo "$SHA" > "$DIR/.mop-version"   # lets the installer and the app know which version this is
fi

cd "$DIR"
chmod +x install.sh
exec ./install.sh "$@"
