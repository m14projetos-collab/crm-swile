#!/bin/sh
# Monta a pasta publicada na Vercel com os MESMOS arquivos do deploy do GitHub Pages
# (.github/workflows/deploy.yml). Testes, docs e scripts não vão para o site.
set -e
rm -rf _site
mkdir -p _site
cp index.html manifest.webmanifest sw.js _site/
cp -r icons vendor supabase _site/
echo "Site montado em _site/"
