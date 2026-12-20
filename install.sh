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
bold "1/6 Prérequis"
PY=""
for c in python3.13 python3.12 python3.11 python3.10 python3 python; do
  if command -v "$c" >/dev/null && "$c" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then PY="$c"; break; fi
done
[ -n "$PY" ] || die "Python 3.10+ introuvable. $(hint python@3.12 'python3 python3-venv' python3 python)"
ok "Python $("$PY" -c 'import platform; print(platform.python_version())')"
"$PY" -c 'import venv, ensurepip' 2>/dev/null || die "module venv manquant. $(hint python@3.12 python3-venv python3 python)"

command -v node >/dev/null || die "Node.js 18+ introuvable. $(hint node nodejs nodejs nodejs) — ou https://nodejs.org"
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge 18 ] || die "Node.js $NODE_MAJOR trop ancien (18+ requis) — https://nodejs.org"
command -v npm >/dev/null || die "npm introuvable. $(hint node npm npm npm)"
ok "Node.js $(node -v), npm $(npm -v)"

# ---------------------------------------------------------------- python
bold "2/6 Environnement Python (.venv)"
[ -x .venv/bin/python ] || "$PY" -m venv .venv
.venv/bin/python -m pip install --quiet --upgrade pip
.venv/bin/python -m pip install --quiet -r requirements.txt
ok "edge-tts, Pillow, mcp installés"

# ---------------------------------------------------------------- node
bold "3/6 Dépendances Node (Remotion)"
if [ -f package-lock.json ]; then npm ci --no-audit --no-fund --loglevel=error; else npm install --no-audit --no-fund --loglevel=error; fi
ok "Remotion installé"

bold "4/6 Navigateur de rendu (Chrome Headless Shell)"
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

# ---------------------------------------------------------------- config
bold "5/6 Configuration"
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
bold "6/6 Vérification"
.venv/bin/python -c "import edge_tts, PIL, mcp, certifi" && ok "modules Python OK"
node node_modules/typescript/bin/tsc -p . >/dev/null && ok "projet Remotion OK"
.venv/bin/python scripts/build_episode.py --list-categories >/dev/null && ok "dataset OK (504 aliments)"

if [ "${1:-}" = "--test" ]; then
  bold "Rendu de la vidéo de démo…"
  npm run --silent make -- episodes/demo.json
fi

echo
bold "✅ Installation terminée"
cat <<TXT

  Créer une vidéo :      npm run make -- episodes/demo.json
  Vidéo aléatoire :      npm run make -- --random 8 --category desserts
  Éditeur visuel :       npm run studio

  Serveur MCP (agents IA)
    Claude Code :        claude mcp add eat-or-pass -- "$PYBIN" "$ROOT/mcp_server.py"
    Claude Desktop :     "eat-or-pass": { "command": "$PYBIN", "args": ["$ROOT/mcp_server.py"] }

TXT
