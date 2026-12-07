# Casa di Roma · Guia do cardápio

Cardápio de um restaurante fictício para o Projeto Integrador da UNICSUL. Os clientes montam uma lista no próprio navegador e mostram a tela ao garçom. O site não envia pedidos nem recebe pagamentos.

## Atualizar o cardápio

1. **Abra o painel.** Acrescente `/admin.html` ao endereço do site. Se abriu o painel direto pelo computador, clique em **Abrir cardapio.json** e escolha o arquivo da pasta do site. O painel é uma demonstração sem login e só gera arquivos para baixar.
2. **Troque um preço.** Abra a categoria, clique no prato e digite o novo valor em **Preço em reais**, por exemplo, `24,90`.
3. **Adicione um prato.** Abra a categoria e clique em **Adicionar prato**. Preencha o nome, o preço e a descrição. Marque **Vegetariano**, se for o caso. Para mostrar o prato no carrossel, preencha **Destaque nas sugestões**, por exemplo, `Sugestão do chef`.
4. **Troque uma foto.** Coloque a foto nova na pasta `img`, de preferência em JPG ou WebP, com cerca de 1280 × 720 pixels e até 150 KB. No painel, escreva o caminho em **Caminho da foto**, por exemplo, `img/lasagna-nova.jpg`. Se deixar o campo vazio, aparecerá um desenho de prato.
5. **Marque um prato indisponível.** Selecione **Indisponível hoje**. O prato continua visível, com um aviso. Desmarque quando ele voltar.
6. **Salve e publique a mudança.** Clique em **Baixar cardapio.json**. Substitua o arquivo antigo na branch `main` do GitHub. O nome precisa ser exatamente `cardapio.json`, sem `(1)` ou `.txt`. Envie também as fotos novas para a pasta `img`. A Netlify publica as alterações dessa branch automaticamente quando o repositório está conectado. Abra o cardápio e confira o resultado.

## Publicar na Netlify

1. No [painel da Netlify](https://app.netlify.com/), escolha **Add new project → Import an existing project** e selecione o repositório no GitHub.
2. Selecione a branch `main`, deixe **Build command** vazio e use `.` em **Publish directory**. O arquivo `netlify.toml` já define essa pasta.
3. Clique em **Deploy**. Quando a publicação terminar, abra a URL HTTPS do site e confira também a página `/admin.html`.
4. Se mudar o domínio do cardápio, atualize o endereço completo de `og:image` no `index.html` e gere um novo QR Code.

Consulte o [guia da Netlify para conectar um repositório](https://docs.netlify.com/manage/projects/add-new-project/#import-from-an-existing-repository).

## Criar e imprimir o QR Code

1. Abra a URL pública final do cardápio no Chrome. Use o endereço da página inicial do restaurante.
2. No menu do Chrome, abra **Transmitir, salvar e compartilhar → Criar código QR** e clique em **Fazer download**. Veja a [ajuda do Chrome para compartilhar pelo QR Code](https://support.google.com/chrome/answer/10051760?co=GENIE.Platform%3DDesktop&hl=pt-BR).
3. Imprima o QR em fundo branco com margem ao redor. Teste uma cópia com a câmera do celular e confirme que abre o cardápio antes de imprimir para todas as mesas. Se o endereço permanecer igual, o QR continua funcionando após as atualizações.

## Testar no computador

1. Abra um terminal na pasta que contém o `index.html` e execute `python3 -m http.server 8000`. No Windows, use `python -m http.server 8000` se o comando `python3` não funcionar.
2. No navegador, acesse `http://localhost:8000` para ver o cardápio e `http://localhost:8000/admin.html` para abrir o painel.
3. Ao abrir `index.html` pelo Explorador de Arquivos, o navegador mostra uma cópia de demonstração. Use o endereço com `localhost` para conferir os dados atualizados.
