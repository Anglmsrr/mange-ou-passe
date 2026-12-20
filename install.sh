#!/usr/bin/env bash
# Mange ou Passe — installer for macOS and Linux.
#   ./install.sh            install everything
#   ./install.sh --test     install, then render the demo video (needs internet, ~2 min)
set -euo pipefail
cd "$(dirname "$0")"
ROOT="$(pwd)"

bold() { printf '\033[1m%s\033[0m\n' "$*"; }
ok()   { printf '  \033[32m✔\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die()  { printf '  \033[31m✘ %s\033[0m\n' "$*"; exit 1; }

OS="$(uname -s)"
hint() {  # how to install a missing tool on this machine
  case "$OS" in
    Darwin) echo "brew install $1   (https://brew.sh)";;
    Linux)
      if command -v apt-get >/dev/null; then echo "sudo apt-get install -y $2"
      elif command -v dnf >/dev/null; then echo "sudo dnf install -y $3"
      elif command -v pacman >/dev/null; then echo "sudo pacman -S $4"
      else echo "installe $1 avec le gestionnaire de paquets de ta distribution"; fi;;
  esac
}

bold "🍽️  Mange ou Passe — installation ($OS)"

# ---------------------------------------------------------------- prerequisites
# Missing or too old Python / Node are installed automatically, without sudo, inside this folder (.tools/):
#   Python 3.12 through uv (https://docs.astral.sh/uv), Node.js 22 LTS from nodejs.org (checksum verified).
# MOP_FORCE_LOCAL=1 forces those local copies even when suitable versions are already installed.
bold "1/7 Python et Node.js"
TOOLS="$ROOT/.tools"
FORCE="${MOP_FORCE_LOCAL:-}"
command -v curl >/dev/null || die "curl introuvable. $(hint curl curl curl curl)"

ARCH="$(uname -m)"
case "$ARCH" in x86_64|amd64) ARCH=x64;; arm64|aarch64) ARCH=arm64;; *) ARCH="";; esac
case "$OS" in Darwin) PLAT=darwin;; Linux) PLAT=linux;; *) PLAT="";; esac

PY=""
if [ -z "$FORCE" ]; then
  for c in python3.13 python3.12 python3.11 python3.10 python3 python; do
    if command -v "$c" >/dev/null && "$c" -c 'import sys, venv, ensurepip; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then PY="$c"; break; fi
  done
fi
if [ -n "$PY" ]; then
  ok "Python $("$PY" -c 'import platform; print(platform.python_version())') (déjà installé)"
else
  echo "  → installation de Python 3.12 (uv, sans sudo)…"
  if [ ! -x "$TOOLS/uv/uv" ]; then
    curl -LsSf https://astral.sh/uv/install.sh | env UV_INSTALL_DIR="$TOOLS/uv" UV_NO_MODIFY_PATH=1 sh >/dev/null 2>&1 \
      || die "installation de uv impossible. Installe Python 3.10+ toi-même : $(hint python@3.12 'python3 python3-venv' python3 python)"
  fi
  "$TOOLS/uv/uv" python install 3.12 --quiet || die "téléchargement de Python impossible"
  ok "Python 3.12 installé (géré par uv)"
fi

NODE_OK=""
if [ -z "$FORCE" ] && command -v node >/dev/null && command -v npm >/dev/null \
   && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ]; then
  NODE_OK=1
  ok "Node.js $(node -v) (déjà installé)"
fi
if [ -z "$NODE_OK" ]; then
  if [ ! -x "$TOOLS/node/bin/node" ]; then
    [ -n "$ARCH" ] && [ -n "$PLAT" ] || die "Node.js 18+ requis (pas de binaire officiel pour $OS $(uname -m)) : https://nodejs.org"
    echo "  → installation de Node.js 22 LTS (nodejs.org, sans sudo)…"
    BASE="https://nodejs.org/dist/latest-v22.x"
    LINE="$(curl -fsSL "$BASE/SHASUMS256.txt" | grep " node-v[0-9.]*-$PLAT-$ARCH.tar.gz\$")" || die "version de Node introuvable sur nodejs.org"
    SUM="${LINE%% *}"; FILE="${LINE##* }"
    TMP="$(mktemp -d)"
    curl -fsSL "$BASE/$FILE" -o "$TMP/$FILE" || die "téléchargement de Node impossible"
    if command -v shasum >/dev/null; then GOT="$(shasum -a 256 "$TMP/$FILE" | cut -d' ' -f1)"; else GOT="$(sha256sum "$TMP/$FILE" | cut -d' ' -f1)"; fi
    [ "$GOT" = "$SUM" ] || die "somme de contrôle Node invalide (téléchargement corrompu)"
    mkdir -p "$TOOLS/node"
    tar -xzf "$TMP/$FILE" -C "$TOOLS/node" --strip-components=1
    rm -rf "$TMP"
  fi
  export PATH="$TOOLS/node/bin:$PATH"
  ok "Node.js $(node -v) installé dans .tools/node"
fi

# ---------------------------------------------------------------- python
bold "2/7 Environnement Python (.venv)"
if [ ! -x .venv/bin/python ]; then
  if [ -n "$PY" ]; then "$PY" -m venv .venv
  else "$TOOLS/uv/uv" venv --quiet --seed --python 3.12 .venv; fi
fi
.venv/bin/python -m pip install --quiet --upgrade pip
.venv/bin/python -m pip install --quiet -r requirements.txt
ok "edge-tts, Pillow, mcp installés"

# ---------------------------------------------------------------- node
bold "3/7 Dépendances Node (Remotion)"
if [ -f package-lock.json ]; then npm ci --no-audit --no-fund --loglevel=error; else npm install --no-audit --no-fund --loglevel=error; fi
ok "Remotion installé"

bold "4/7 Navigateur de rendu (Chrome Headless Shell)"
if node node_modules/@remotion/cli/remotion-cli.js browser ensure >/dev/null 2>&1; then
  ok "navigateur prêt"
else
  warn "téléchargement du navigateur impossible pour l'instant : il sera retenté au premier rendu"
fi
if [ "$OS" = "Linux" ]; then
  if command -v apt-get >/dev/null; then
    warn "si le rendu échoue (bibliothèque manquante) : sudo apt-get install -y libnss3 libdbus-1-3 libatk1.0-0 libgbm-dev libasound2 libxrandr2 libxkbcommon-dev libxfixes3 libxcomposite1 libxdamage1 libatk-bridge2.0-0 libpango-1.0-0 libcairo2 libcups2"
  fi
  if ! (command -v fc-list >/dev/null && fc-list | grep -qi emoji); then
    warn "aucune police emoji : $(hint '' fonts-noto-color-emoji google-noto-emoji-color-fonts noto-fonts-emoji)"
  fi
fi

# ---------------------------------------------------------------- desktop app
bold "5/7 App de bureau (Mange ou Passe Studio)"
APP_OK=""
if (cd app && if [ -f package-lock.json ]; then npm ci --no-audit --no-fund --loglevel=error; else npm install --no-audit --no-fund --loglevel=error; fi) \
   && node app/node_modules/electron/install.js; then
  # npm 11 may skip Electron's postinstall: install.js above downloads the binary when it is missing
  if node app/setup.cjs; then APP_OK=1; ok "app installée"; else warn "app installée, mais sans raccourci : lance-la avec ./mop app"; APP_OK=1; fi
else
  warn "installation de l'app impossible pour l'instant (réseau ?) : relance ./install.sh plus tard"
fi

# ---------------------------------------------------------------- config
bold "6/7 Configuration"
[ -f .env ] || { cp .env.example .env; ok ".env créé (ajoute une clé Pexels gratuite pour de meilleures photos)"; }
PYBIN="$ROOT/.venv/bin/python"
cat > .mcp.json <<JSON
{
  "mcpServers": {
    "eat-or-pass": {
      "command": "$PYBIN",
      "args": ["$ROOT/mcp_server.py"]
    }
  }
}
JSON
ok ".mcp.json écrit (serveur MCP pour Claude Code ouvert dans ce dossier)"

# ---------------------------------------------------------------- check
bold "7/7 Vérification"
.venv/bin/python -c "import edge_tts, PIL, mcp, certifi" && ok "modules Python OK"
node node_modules/typescript/bin/tsc -p . >/dev/null && ok "projet Remotion OK"
.venv/bin/python scripts/build_episode.py --list-categories >/dev/null && ok "dataset OK (504 aliments)"

if [ "${1:-}" = "--test" ]; then
  bold "Rendu de la vidéo de démo…"
  ./mop make episodes/demo.json
fi

echo
bold "✅ Installation terminée"
cat <<TXT

  Aller dans le dossier : cd "$ROOT"
TXT
if [ -n "$APP_OK" ]; then
  if [ "$OS" = Darwin ]; then echo "  App de bureau :       « Mange ou Passe Studio » dans ~/Applications (ou ./mop app)"
  else echo "  App de bureau :       « Mange ou Passe Studio » dans le menu des applications (ou ./mop app)"; fi
fi
cat <<TXT
  Créer une vidéo :      ./mop make episodes/demo.json
  Vidéo aléatoire :      ./mop make --random 8 --category desserts
  Éditeur visuel :       ./mop studio

  Serveur MCP (agents IA)
    Claude Code :        claude mcp add eat-or-pass -- "$PYBIN" "$ROOT/mcp_server.py"
    Claude Desktop :     "eat-or-pass": { "command": "$PYBIN", "args": ["$ROOT/mcp_server.py"] }

TXT
