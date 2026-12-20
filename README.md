<div align="center">

# 🍽️ Mange ou Passe

**Le moteur qui fabrique des vidéos TikTok « Mange ou Passe » en une commande.**
Voix off naturelle, sous-titres live, photos, compte à rebours, fausses stats, imprévus… et un serveur MCP pour que
des agents IA créent les vidéos à ta place.

![macOS](https://img.shields.io/badge/macOS-supporté-111?logo=apple&logoColor=white)
![Linux](https://img.shields.io/badge/Linux-supporté-111?logo=linux&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-supporté-111?logo=windows&logoColor=white)
![Remotion](https://img.shields.io/badge/Remotion-4-0B84F3)
![Python](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![Node](https://img.shields.io/badge/Node.js-18+-339933?logo=node.js&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-16_outils-7C3AED)

<img src="docs/preview.png" alt="Aperçu : intro, aliment, compte à rebours, stats, surprise, fin" width="100%">

</div>

---

## ✨ Ce que ça fait

Un fichier JSON (ou une seule phrase à un agent IA) → une vidéo **MP4 1080×1920** prête à poster.

| | |
|---|---|
| 🎙️ **Voix off humaine** | voix neuronales Microsoft gratuites (edge-tts), timings mot à mot |
| 💬 **Sous-titres live** | 3 à 5 mots à l'écran, le mot prononcé surligné, pop à chaque mot |
| 📸 **Photo de chaque aliment** | recherche automatique (Pexels, Openverse, Wikimedia Commons), cache, ou **tes propres images** |
| ⏱️ **Compte à rebours** | barre animée + tic-tac, boutons MANGE / PASSE qui pulsent |
| 📊 **Fausses statistiques** | « ce qu'ont choisi les autres » : pourcentages crédibles selon l'aliment, couronne 👑 au gagnant |
| 🎲 **Imprévus** | zoom dramatique, pluie d'emojis, fausses stats qui buggent, main qui appuie, sticker, la voix qui réagit |
| 🎬 **Transitions** | slide, wipe, flip, iris, clock-wipe, fondu… + bruitages synthétisés |
| 🗂️ **504 aliments** | 17 catégories prêtes : bizarre, desserts, asie, france, fromages, street-food… |
| 🤖 **Serveur MCP** | 16 outils pour Claude, Cursor ou n'importe quel agent : créer, personnaliser, rendre, prévisualiser |

---

## 🚀 Installation

**Aucun prérequis.** Si Python 3.10+ ou Node.js 18+ manquent, l'installeur les installe tout seul, sans droits
administrateur, dans le dossier du projet (`.tools/`) : Python 3.12 via [uv](https://docs.astral.sh/uv/),
Node.js 22 LTS depuis nodejs.org (somme de contrôle vérifiée). Rien n'est modifié ailleurs sur la machine.
Pas besoin de ffmpeg non plus (Remotion embarque le sien).

### ⚡ En une commande

**macOS / Linux** (Terminal) :

```bash
curl -fsSL https://raw.githubusercontent.com/Anglmsrr/mange-ou-passe/main/get.sh | bash
```

**Windows** (PowerShell) :

```powershell
irm https://raw.githubusercontent.com/Anglmsrr/mange-ou-passe/main/get.ps1 | iex
```

La commande télécharge le projet dans un dossier `mange-ou-passe` (avec git, ou en archive si git est absent),
puis lance l'installeur. Relancée plus tard, elle met le projet à jour.

| Variante | macOS / Linux | Windows |
|---|---|---|
| sans l'app de bureau (scripts + MCP seulement) | `… \| bash -s -- --no-app` | `$env:MOP_ARGS="-NoApp"` avant la commande |
| sans questions | `… \| bash -s -- --yes` | `$env:MOP_ARGS="-Yes"` |
| rendre la vidéo de démo à la fin | `… \| bash -s -- --test` | `$env:MOP_TEST=1` |
| autre dossier | `MOP_DIR=mon-dossier` | `$env:MOP_DIR="mon-dossier"` |

### Ou à la main

<details>
<summary><b>macOS / Linux</b></summary>

```bash
git clone https://github.com/Anglmsrr/mange-ou-passe.git
cd mange-ou-passe
./install.sh            # ou ./install.sh --test pour rendre la vidéo de démo à la fin
```

Sous Linux, installe aussi une police emoji : `sudo apt install fonts-noto-color-emoji`.
</details>

<details>
<summary><b>Windows</b></summary>

```powershell
git clone https://github.com/Anglmsrr/mange-ou-passe.git
cd mange-ou-passe
.\install.cmd           # ou double-clic sur install.cmd ; .\install.cmd -Test pour rendre la démo
```
</details>

### Installer ou mettre à jour, avec ou sans l'app

Lancé dans un terminal, l'installeur demande quoi faire :

```
  1) Installer avec l'app de bureau
  2) Installer sans l'app (scripts + serveur MCP)
  3) Mettre à jour avec l'app
  4) Mettre à jour sans l'app
```

Ou directement, sans menu :

| | macOS / Linux | Windows |
|---|---|---|
| installer | `./install.sh --yes` | `.\install.cmd -Yes` |
| installer sans l'app | `./install.sh --no-app` | `.\install.cmd -NoApp` |
| mettre à jour | `./mop update` ou `./install.sh --update` | `mop update` ou `.\install.cmd -Update` |
| mettre à jour sans l'app | `./mop update --no-app` | `mop update --no-app` |

La mise à jour récupère la dernière version sur GitHub (`git pull`, ou l'archive si le projet n'est pas un dépôt git),
puis ne réinstalle que ce qui a changé (modules Python, Remotion, app). Le choix « sans l'app » est retenu pour les
mises à jour suivantes ; `--app` / `-App` le remet. Tes épisodes, vidéos, images et ton `.env` ne sont pas touchés.

L'installeur crée l'environnement Python (`.venv`), installe Remotion, télécharge le navigateur de rendu, installe
l'app de bureau **Mange ou Passe Studio**, crée `.env` et `.mcp.json`, vérifie tout, puis affiche les commandes MCP
exactes pour ta machine.

> 💡 **Recommandé :** une clé [Pexels](https://www.pexels.com/api/) gratuite dans `.env` (`PEXELS_API_KEY=...`).
> Sans clé, les sources gratuites limitent le nombre de requêtes et les photos d'aliments rares sont moins bonnes.

---

## 🖥️ App de bureau : Mange ou Passe Studio

Une app Electron (macOS, Windows, Linux) au style iOS 26 « liquid glass », installée en même temps que le reste.

- **Studio** : liste des aliments, réglages (voix, rythme, zoom, statistiques, imprévus), aperçu dans un téléphone,
  rendu en un clic avec la progression étape par étape.
- **Bibliothèque** : les 504 aliments du dataset, par catégorie, ajout direct à l'épisode, glisser-déposer de tes
  propres photos, clé Pexels et cache des images.
- **Rendus et agents** : vidéos terminées, serveur MCP HTTP à allumer d'un interrupteur, configuration prête à copier
  pour Claude Desktop / Claude Code, et journal de ce que font les agents IA.

Lancer l'app :

- **macOS** : `~/Applications/Mange ou Passe Studio.app` (Launchpad, Spotlight) ;
- **Windows** : menu Démarrer et raccourci sur le Bureau ;
- **Linux** : menu des applications ;
- partout : `./mop app` (Windows : `mop app`).

Recréer ou retirer les raccourcis : `node app/setup.cjs` / `node app/setup.cjs --remove`.

**Mises à jour automatiques.** L'app vérifie régulièrement le dépôt GitHub (toutes les 6 h par défaut). Quand une
nouvelle version existe, un bouton « Mise à jour disponible » apparaît en bas de la barre latérale, avec la liste des
changements. Dans la fenêtre **Mises à jour** (clic sur la version en bas de la barre latérale) :

- **Installer automatiquement** : la mise à jour s'installe toute seule, puis l'app propose de redémarrer
  (Windows : elle s'installe à la fermeture de l'app) ;
- **Me prévenir** (par défaut) : notification, et tu choisis quand cliquer sur « Mettre à jour » ;
- **Ne pas vérifier** ;
- fréquence : toutes les heures, 6 heures, une fois par jour ou par semaine, et « Vérifier maintenant ».

La mise à jour lance l'installeur en mode mise à jour, avec son journal en direct. Sous Windows, l'app se ferme, la
mise à jour se fait dans une fenêtre à part, puis l'app se rouvre. Une mise à jour n'est jamais lancée pendant un rendu.

---

## 🎬 Utilisation

Dans le dossier du projet, le lanceur `mop` fait tout (Windows : `.\mop` ou `mop`) :

```bash
./mop make episodes/demo.json                       # → out/demo.mp4
./mop make --random 8 --category bizarre            # 8 aliments tirés dans une catégorie
./mop make --random 10 --title "spécial soirée"     # 10 aliments au hasard, titre perso
./mop make episodes/demo.json --force               # refait voix et photos
./mop make episodes/demo.json --no-render           # prépare seulement…
./mop studio                                        # …puis aperçu et retouches en direct
./mop categories                                    # les 17 catégories du dataset
./mop app                                           # ouvre l'app de bureau
./mop mcp                                           # lance le serveur MCP
./mop update                                        # met à jour depuis GitHub
```

`mop` utilise le Node.js installé dans `.tools/` s'il y en a un. Si Node est déjà sur ta machine,
`npm run make -- …` et `npm run studio` marchent aussi.

### Écrire un épisode

```jsonc
{
  "id": "street-food",
  "intro": "Mange ou passe, spécial street food !",
  "outro": "Alors, combien t'en as mangé ? Écris ton score en commentaire !",
  "voice": "fr-FR-DeniseNeural",
  "decisionSeconds": 3,
  "handle": "@moncompte",
  "theme": { "eat": "#16C47F", "pass": "#FF4D4D" },
  "items": [
    "Tacos al pastor",                                          // nom du dataset : photo + emoji auto
    { "name": "Cuisses de grenouille", "query": "frog legs", "pick": 1 },
    { "name": "Mon burger", "image": "photos/burger.png", "imageFit": "contain", "eatPercent": 80 },
    { "name": "Durian", "say": "Le durian, le fruit qui pue", "surprise": "fakeout" }
  ]
}
```

| Champ d'un aliment | Rôle |
|---|---|
| `name` | texte affiché et prononcé (obligatoire) |
| `image` | ta propre image : chemin local, URL ou `data:image/...;base64,...` |
| `imageFit` | `cover` (recadre en carré, défaut) ou `contain` (image entière) |
| `query`, `pick` | recherche photo en anglais, n-ième résultat |
| `say` | phrase prononcée à la place du nom |
| `emoji` | emoji de l'aliment (intro, pluie d'emojis, carte de secours) |
| `eatPercent` | faux pourcentage MANGE (0-100) ; sinon crédible selon la catégorie |
| `surprise` | `zoom`, `rain`, `fakeout`, `tap`, `sticker`, `reaction` ou `false` |
| `reaction`, `sticker` | texte de la réaction vocale / de l'étiquette |

### Tous les réglages vidéo

| Réglage | Défaut | Effet |
|---|---|---|
| `voice`, `rate`, `pitch` | `fr-FR-DeniseNeural`, `+8%`, `+0Hz` | voix, débit, hauteur |
| `fps` | `30` | images par seconde |
| `decisionSeconds`, `revealSeconds` | `3.0`, `1.6` | durée du compteur, durée des stats |
| `surprises`, `surpriseRate` | `true`, `0.45` | imprévus on/off, proportion d'aliments concernés |
| `background` | `#FFFFFF` | couleur de fond |
| `theme` | vert / rouge / jaune / noir | `eat`, `pass`, `highlight`, `ink`, `pattern` (points en fond) |
| `eatLabel`, `passLabel`, `eatEmoji`, `passEmoji` | `MANGE`, `PASSE`, 😋, 🤢 | boutons |
| `statsLabel` | `📊 Ce qu'ont choisi les autres` | texte sous les stats |
| `titleTop`, `titleMid`, `titleBottom`, `outroTitle` | `MANGE`, `ou`, `PASSE ?`, `TON SCORE ?` | titres |
| `handle` | – | @compte affiché à la fin |
| `transitions` | les 6 | liste parmi `slide`, `slide-up`, `wipe`, `flip`, `iris`, `clock`, `fade`, `none` |
| `captionWords` | `4` | mots max à l'écran |
| `showHeader`, `showNumber` | `true`, `true` | barre de progression, pastille #N |
| `zoom` | `0.7` | taille du contenu ; il reste hors de l'interface TikTok (onglets, boutons, légende). `1` = plein cadre |
| `music`, `musicVolume`, `sfxVolume` | –, `0.12`, `1.0` | musique (fichier, URL), volumes |
| `imageFit`, `cutout` | `cover`, `false` | cadrage et détourage des photos |

> 🌍 **Version anglaise :** `"voice": "en-US-AvaMultilingualNeural"`, `"eatLabel": "EAT"`, `"passLabel": "PASS"`,
> `"titleTop": "EAT"`, `"titleBottom": "PASS?"`.

### 🎲 Les imprévus

Environ 45 % des aliments reçoivent un petit moment inattendu, tiré au hasard (le même tirage à chaque rendu d'un épisode) :

| Type | Ce qui se passe |
|---|---|
| `zoom` | zoom dramatique, tremblement et « boum » au début du compteur |
| `rain` | pluie d'emojis au moment des stats |
| `fakeout` | stats absurdes (99 %), bug « 🤖 ERREUR… RECALCUL », puis les vraies |
| `tap` | une main 👆 appuie sur un bouton pendant le compteur |
| `sticker` | une étiquette est collée sur la photo (« 💀 DANGER », « 🔥 VIRAL »…) |
| `reaction` | la voix réagit au résultat (« Sérieux ? », « C'est ultra serré ! ») |

[episodes/surprises-test.json](episodes/surprises-test.json) les montre tous.

---

## 🤖 Serveur MCP (agents IA)

[mcp_server.py](mcp_server.py) donne le moteur à n'importe quel agent compatible MCP. L'installeur écrit `.mcp.json`
(Claude Code le détecte dans ce dossier) et affiche les commandes pour ta machine :

```bash
# Claude Code
claude mcp add eat-or-pass -- /chemin/.venv/bin/python /chemin/mange-ou-passe/mcp_server.py
```

```jsonc
// Claude Desktop : claude_desktop_config.json
{ "mcpServers": { "eat-or-pass": {
    "command": "/chemin/.venv/bin/python",               // Windows : C:\\...\\.venv\\Scripts\\python.exe
    "args": ["/chemin/mange-ou-passe/mcp_server.py"] } } }
```

En HTTP : `.venv/bin/python mcp_server.py --http --port 8765`.

| Outil | Rôle |
|---|---|
| `list_categories`, `search_foods` | explorer les 504 aliments |
| `list_voices`, `get_settings` | voix disponibles, tous les réglages avec leur valeur par défaut |
| `create_episode`, `update_episode`, `get_episode`, `list_episodes` | écrire et modifier un épisode ; `get_episode` donne la timeline |
| `upload_image`, `set_food_image` | envoyer ses images (base64) et remplacer la photo d'un aliment |
| `render_video`, `job_status`, `wait_for_job`, `list_jobs` | rendu en arrière-plan avec progression |
| `make_video` | création + rendu en un appel |
| `preview_frame` | image PNG d'un instant de la vidéo, pour que l'agent vérifie son travail |

Exemple de demande à un agent :

> « Fais une vidéo mange ou passe de 8 desserts, fond crème, boutons MIAM / BEURK, avec ma photo
> `~/Images/tarte.jpg` pour le 3e, puis montre-moi l'image au moment des stats du 3e. »

---

## 🧱 Comment ça marche

```
episodes/*.json ──► scripts/build_episode.py ──► public/episodes/<id>/props.json ──► Remotion ──► out/<id>.mp4
                     voix + timings mot à mot      photos, voix, stats, imprévus        React 1080×1920
```

| Fichier | Rôle |
|---|---|
| `scripts/build_episode.py` | voix edge-tts, photos (recherche, cache, recadrage), bruitages, stats, imprévus, réglages |
| `scripts/make.mjs` | préparation + rendu en une commande |
| `mop`, `mop.cmd`, `scripts/mop.mjs` | lanceur (utilise le Node local de `.tools/` si présent) |
| `install.sh`, `install.ps1`, `get.sh`, `get.ps1` | installeurs (Python et Node inclus) et installation en une commande |
| `src/timing.ts` | toutes les durées (voix, compteur, stats, transitions) |
| `src/components/Scenes.tsx` | intro, aliment, fin, barre de progression |
| `src/components/Captions.tsx` | sous-titres mot à mot |
| `src/components/Surprises.tsx` | animations des imprévus |
| `src/EatOrPass.tsx` | enchaînement des scènes, transitions, musique |
| `mcp_server.py` | serveur MCP et file de rendus |
| `data/foods_fr.json` | le dataset d'aliments |

Tests : `scripts/test_mcp.py --render` et `scripts/test_mcp_custom.py` (à lancer avec le Python de `.venv`).
Timeline d'un épisode préparé : `node scripts/timeline.mjs <id>`.

---

## 🛠️ Dépannage

| Problème | Solution |
|---|---|
| Photo hors sujet | `"pick": 1` (résultat suivant), une meilleure `query`, ou ta propre `image` |
| Carte emoji au lieu d'une photo | aucune photo trouvée ou source limitée : ajoute une clé Pexels, ou relance plus tard |
| `HTTP 429` / `too busy` | les sources gratuites limitent les requêtes ; le cache évite de retélécharger |
| Rendu Linux : bibliothèque manquante | `sudo apt install libnss3 libgbm-dev libasound2 libatk-bridge2.0-0 libcups2 libxkbcommon-dev` |
| Emojis en carrés (Linux) | `sudo apt install fonts-noto-color-emoji` |
| Pas de voix | edge-tts a besoin d'internet |
| Mise à jour refusée par git (fichiers modifiés en conflit) | `git status`, range tes modifs, puis `./mop update` |
