# App de estoque e etiquetas · Lapolitália (versão independente)

- `docs/` – o app (site estático, instalável no celular). Publicado no GitHub Pages (https://lapolitalia.github.io/estoque-lapolitalia/).
- `apps-script/Codigo.gs` – servidor colado na planilha Google da empresa (Extensões > Apps Script). Guarda os dados e faz backup diário (30 dias) e semanal (26 semanas) na pasta "Backups Estoque Lapolitália" do Google Drive.
- `test/` – teste local: `node test/mock-server.js` e depois `node test/e2e.js <link de conexão>`.

Acesso: um link/QR de conexão da empresa liga cada aparelho uma vez. Para cortar o acesso de um aparelho perdido, rode `trocarChave` no Apps Script e reconecte os aparelhos.

## Cotações e pedidos de compra

Aba **Cotações** no app: comparar preços por fornecedor (mais barato em destaque, histórico e gráfico), lançar preços passados pelos fornecedores, puxar os preços pagos nas notas fiscais (XML), montar o pedido separado por fornecedor e enviar por WhatsApp ou e-mail.

Para ligar no servidor (uma vez):
1. Cole o `apps-script/Codigo.gs` novo no Apps Script da planilha e salve.
2. Implantar > Gerenciar implantações > editar (lápis) > Versão: **Nova versão** > Implantar. (A URL continua a mesma.)
3. Execute `importarHistoricoNotas`: lê os XMLs do marcador COMPRAS/NFE desde 01/01/2026, cadastra os fornecedores e grava os preços na aba `precos_nf`. Se ele pausar por tempo, execute de novo que continua de onde parou.
4. No app: Cotações > Notas fiscais > ligue cada item da nota ao produto do app (uma vez só). As notas novas entram sozinhas pela leitura automática de 15 em 15 minutos.
