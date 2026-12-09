# App de estoque e etiquetas · Lapolitália (versão independente)

- `public/` – o app (site estático, instalável no celular). Publicado no GitHub Pages (https://lapolitalia.github.io/estoque-lapolitalia/).
- `apps-script/Codigo.gs` – servidor colado na planilha Google da empresa (Extensões > Apps Script). Guarda os dados e faz backup diário (30 dias) e semanal (26 semanas) na pasta "Backups Estoque Lapolitália" do Google Drive.
- `test/` – teste local: `node test/mock-server.js` e depois `node test/e2e.js <link de conexão>`.

Acesso: um link/QR de conexão da empresa liga cada aparelho uma vez. Para cortar o acesso de um aparelho perdido, rode `trocarChave` no Apps Script e reconecte os aparelhos.
