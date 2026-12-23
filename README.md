# App de estoque e etiquetas · Lapolitália (versão independente)

- `docs/` – o app (site estático, instalável no celular). Publicado no GitHub Pages (https://lapolitalia.github.io/estoque-lapolitalia/).
- `apps-script/Codigo.gs` – servidor colado na planilha Google da empresa (Extensões > Apps Script). Guarda os dados e faz backup diário (30 dias) e semanal (26 semanas) na pasta "Backups Estoque Lapolitália" do Google Drive.
- `test/` – teste local: `node test/mock-server.js` e depois `node test/e2e.js <link de conexão>`.

Acesso: um link/QR de conexão da empresa liga cada aparelho uma vez. Para cortar o acesso de um aparelho perdido, rode `trocarChave` no Apps Script e reconecte os aparelhos.

## Os 5 estoques (locais)

Sala Insumos secos, Câmara Fria de Resfriamento, Câmara Fria de Congelamento, Sala Embalagens e Sala Material de Limpeza. O app descobre o
local sozinho: grupo "Material de Limpeza" ou "Embalagens" vai para a sala do mesmo nome; o resto vai pela conservação da
etiqueta (congelado, resfriado/descongelando, ambiente). Nada é gravado na etiqueta, então o que já estava no estoque também
aparece no local certo. Para um produto que fica em outro lugar, use **Produtos > Onde fica guardado**.
Teste: `node test/locais-e2e.js <link de conexão> <chave>`.

A tela Estoque separa insumos comprados de manipulados na cozinha pelo campo Tipo do produto (Insumo x Pré-preparo e Pronto da cozinha). Os botões de grupo (Hortifrúti, Carnes…) mostram só os produtos daquele grupo e somam com tipo, local e busca.

Os grupos Material de Limpeza e Embalagens não exigem validade (etiqueta e nota). Sem data, o item nunca conta como vencido.
Teste: `node test/sem-validade-e2e.js <link de conexão> <chave>`.

Os prazos do cadastro valem só para o que é aberto ou manipulado na empresa. No recebimento (manual ou por nota), o produto fechado usa a data da embalagem, e hortifrúti inteiro, inclusive ovo, pode ficar sem validade. Para etiquetar um insumo aberto, escolha Recebimento > "Aberto ou manipulado aqui".
Teste: `node test/fechado-e2e.js <link de conexão> <chave>`.

Revisão geral de 22/12/2026 (toque duplo, etiqueta em gramas, nota recebida duas vezes, validade vencida e outros): `node test/revisao-e2e.js <link de conexão> <chave>`.

## Cotações e pedidos de compra

Aba **Cotações** no app: comparar preços por fornecedor (mais barato em destaque, histórico e gráfico), lançar preços passados pelos fornecedores, puxar os preços pagos nas notas fiscais (XML), montar o pedido separado por fornecedor e enviar por WhatsApp ou e-mail.

Para ligar no servidor (uma vez):
1. Cole o `apps-script/Codigo.gs` novo no Apps Script da planilha e salve.
2. Implantar > Gerenciar implantações > editar (lápis) > Versão: **Nova versão** > Implantar. (A URL continua a mesma.)
3. Execute `importarHistoricoNotas`: lê os XMLs do marcador COMPRAS/NFE desde 01/01/2026, cadastra os fornecedores e grava os preços na aba `precos_nf`. Se ele pausar por tempo, execute de novo que continua de onde parou.
4. No app: Cotações > Notas fiscais > ligue cada item da nota ao produto do app (uma vez só). As notas novas entram sozinhas pela leitura automática de 15 em 15 minutos.

O nome do fornecedor nas notas, nos itens das notas e na etiqueta é o do cadastro (Cotações > Cadastros > Fornecedores), achado pelo CNPJ.
Sem cadastro, vale o nome fantasia da nota, ou a razão social quando o fantasia não diz quem é ("170", "********", "MATRIZ").
Teste: `node test/nome-fornecedor-e2e.js <link de conexão> <chave>`.

### Cotação da semana (link para o fornecedor)

Em **Cotações > Cotação da semana** você monta a lista do que quer comprar (o app sugere o que está abaixo do mínimo),
escolhe os fornecedores e manda pelo WhatsApp um link só de cada um. O fornecedor abre `cotacao.html` no celular,
sem senha, preenche os preços e envia. As respostas ficam na aba `respostas` da planilha e aparecem sozinhas no app,
lado a lado, com o mais barato em verde. Em **Fechar pedido**, os itens vão para **Fazer pedido** já separados por fornecedor
e os preços entram no histórico.

O link só dá acesso àquela cotação e àquele fornecedor (código aleatório por fornecedor). Depois do prazo, ou quando o
pedido é fechado, o link deixa de aceitar preços. Para funcionar, o servidor precisa do `Codigo.gs` desta versão.
