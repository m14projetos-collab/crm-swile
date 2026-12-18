# Bibliotecas de terceiros servidas daqui (sem CDN)

Cópias byte a byte dos pacotes do npm, para o app não depender do cdn.jsdelivr.net (risco de cadeia de fornecimento).

| Arquivo | Pacote npm | Licença |
|---|---|---|
| chart-4.4.1.umd.js | chart.js@4.4.1 `dist/chart.umd.js` | MIT (c) Chart.js Contributors |
| supabase-js-2.45.4.umd.js | @supabase/supabase-js@2.45.4 `dist/umd/supabase.js` | MIT (c) Supabase |
| xlsx-0.18.5.full.min.js | xlsx@0.18.5 `dist/xlsx.full.min.js` (só gera planilhas; o app não lê arquivos .xlsx, onde ficam as falhas conhecidas desta versão) | Apache-2.0 (c) SheetJS |

Para atualizar: `npm pack <pacote>@<versão>`, copie o arquivo e troque o nome aqui, no index.html e no sw.js.
