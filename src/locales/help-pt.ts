import type { HelpMessages } from '../i18n-help.ts';
const pt: HelpMessages = {
  title: 'Ajuda',
  breadcrumbs: 'Você está aqui',
  topicsLabel: 'Tópicos de ajuda',
  link: 'Ajuda',
  openFull: 'Abrir na Ajuda',
  onThisPage: 'Nesta página',
  topics: {
    start: {
      title: 'Primeiros passos',
      lead: 'Inicie o Tokenbook na pasta do projeto e escolha a origem dos tokens.',
      blocks: [
        {
          id: 'run',
          title: 'Primeira execução',
          steps: [
            'Execute `npm install --prefix .tokenbook tokenbook` para manter as dependências do aplicativo. Nos comandos a seguir, substitua `npx tokenbook` por `npx --prefix .tokenbook tokenbook`.',
            'Se o projeto ainda não tiver `tokenbook.config.json`, execute `npx --prefix .tokenbook tokenbook init`. Abra a URL exibida no terminal e escolha o idioma e a origem dos tokens. Adicione `--terminal` para responder no terminal.',
            'Se o projeto já estiver configurado, execute `npx --prefix .tokenbook tokenbook dev` e abra a URL exibida no terminal. O endereço padrão é `http://localhost:3000`.',
          ],
        },
        {
          id: 'sources',
          title: 'Escolher a origem dos tokens',
          list: [
            'Em Conjunto inicial, digite uma cor em hexadecimal e escolha se quer incluir um tema escuro. Se o botão Criar conjunto aparecer, clique nele.',
            'Em Arquivos do projeto, selecione os arquivos encontrados ou digite um caminho como `design/*.json`. Escolha os temas de `design/themes/` que deseja incluir. Clique em Conectar. O Tokenbook remove os arquivos não modificados do conjunto inicial.',
            'Em Figma ou Tokens Studio, confira a lista e clique em Gravar arquivos. Se salvou os arquivos separadamente, conecte-os em Arquivos do projeto.',
            'Em Estilos no código, informe as pastas e clique em Buscar valores. Confira a lista e clique em Criar tokens para gravar os valores em `tokens/extracted.json`.',
          ],
          related: {
            topic: 'tokens',
            block: 'import',
            label: 'Conferir e gravar os arquivos importados',
          },
        },
        {
          id: 'folders',
          title: 'Arquivos do projeto',
          list: [
            '`tokenbook.config.json` contém as configurações e os caminhos dos arquivos. Informe os caminhos em relação à pasta desse arquivo.',
            '`tokens/` contém os tokens de origem. O conjunto inicial salva os arquivos de tema em `tokens/themes/`.',
            'Use `rules/` para as diretrizes, `pages/` para as páginas Markdown e `tokenbook-changes/` para o histórico de mudanças.',
          ],
        },
        {
          id: 'result',
          title: 'Buscar um token',
          text: [
            'Pressione `/`, Ctrl+K ou ⌘K. Digite o nome, a variável CSS ou o valor. Confira também cores e tamanhos próximos.',
            'Selecione um resultado com as setas e pressione Enter. No catálogo, clique em uma amostra para abrir o cartão do token.',
            'Compare os valores entre temas e copie o código do cartão. Use ← e → para navegar entre os cartões e Esc para fechar.',
          ],
        },
        {
          id: 'edit',
          title: 'Publicar alterações',
          text: [
            'No modo `dev`, o editor salva as alterações nos arquivos do projeto. Confira as mudanças no Git.',
            'Execute `npx tokenbook build` e envie o conteúdo de `tokenbook-static/` ao servidor. O site publicado é somente leitura.',
          ],
        },
      ],
    },
    tokens: {
      title: 'Tokens',
      lead: 'Crie tokens no editor, conecte arquivos JSON ou importe tokens de outros formatos.',
      blocks: [
        {
          id: 'manage',
          title: 'Criar, editar ou excluir um token',
          text: [
            'Em Tokens, clique em Criar token. Digite um caminho como `space.card.gap` e escolha o tipo, o arquivo e o valor.',
            'Abra o cartão e clique em Editar. O valor base vale para os temas que não definem um valor próprio.',
            'Ao renomear um token, o Tokenbook atualiza as referências nos tokens e nas diretrizes. Procure o nome antigo no código do projeto.',
            'Confira as referências ao token antes de excluí-lo. Se `legacyFill` aponta para `fill`, altere primeiro a referência em `legacyFill`. Atualize as diretrizes e as páginas. Excluir token remove o token da base e de todos os temas.',
          ],
        },
        {
          id: 'format',
          title: 'Formato do token',
          text: [
            'Use JSON no padrão DTCG 2025.10. Informe o valor em `$value`. Defina `$type` por token ou uma vez para o grupo inteiro.',
          ],
          code: '{\n  "color": {\n    "$type": "color",\n    "blue": {\n      "600": {\n        "$value": { "colorSpace": "srgb", "components": [0.145, 0.388, 0.922] }\n      }\n    }\n  }\n}',
        },
        {
          id: 'where',
          title: 'Conectar arquivos JSON',
          text: [
            'Adicione o caminho a `source` em `tokenbook.config.json`. O padrão `tokens/*.json` inclui apenas os arquivos JSON diretamente em `tokens/`, sem as subpastas.',
            'Defina os valores específicos de cada tema em `themes`. Verifique o resultado com `npx tokenbook check`.',
          ],
        },
        {
          id: 'refs',
          title: 'Referenciar outro token',
          text: [
            'Em `$value`, informe um caminho entre chaves, como `{color.blue.600}`. Se a cor mudar no tema escuro, o valor do token que faz referência a ela também mudará.',
            'Use `$ref` com um ponteiro JSON para ler um campo dentro de um valor. Use `$extends` para herdar um grupo. Edite os valores herdados no grupo de origem.',
          ],
        },
        {
          id: 'themes',
          title: 'Adicionar um tema',
          text: [
            'Use os mesmos caminhos do conjunto base. Inclua apenas os valores que mudam neste tema.',
            'Abra Configurações → Aparência → Temas. Clique em Adicionar tema, informe o nome e o caminho do arquivo e salve. Compare os valores no cartão do token.',
          ],
        },
        {
          id: 'foreign',
          title: 'Compatibilidade do formato',
          text: [
            'O Tokenbook lê arquivos do Style Dictionary com `value` e `type` e valores como `#2563eb` e `16px`. O comando `check` verifica a conformidade com o DTCG e pode sinalizar essas entradas.',
            'Para chaves sem hierarquia como `button-primary-hover`, adicione `"nameSeparator": "-"` à configuração. O site agrupa o token e mantém o nome da variável CSS.',
          ],
        },
        {
          id: 'import',
          title: 'Importar tokens',
          steps: [
            'Abra Configurações → Importação. Escolha um formato, envie um arquivo ou cole o conteúdo e clique em Prévia da importação. Para importar diretamente do Figma, clique em Obter do Figma.',
            'Se mudar de pasta, clique em Atualizar prévia. Confira quais arquivos serão criados ou ignorados. Os arquivos existentes não serão alterados.',
            'Mantenha Adicionar ao projeto ativo para incluir arquivos e temas na configuração. Para salvar uma cópia separada, escolha outra pasta e desative a opção.',
            'Clique em Gravar arquivos. Confira o resultado e a pasta de destino.',
          ],
        },
        {
          id: 'check',
          title: 'Validar alterações',
          text: [
            'Execute `npx tokenbook check`. Localize o arquivo e o token no relatório. Corrija o tipo, o valor ou a referência e repita a verificação.',
            'Antes de enviar as alterações, execute `npx tokenbook build --check`. O comando verifica os tokens e o contraste e testa a compilação em uma pasta temporária sem substituir a atual.',
            'Adicione `--strict` a qualquer um dos comandos para que avisos de validação dos tokens também causem falha.',
          ],
        },
      ],
    },
    rules: {
      title: 'Regras',
      lead: 'Use regras para explicar quais tokens usar em cada situação.',
      blocks: [
        {
          id: 'add',
          title: 'Adicionar uma regra',
          text: [
            'Abra Diretrizes ou uma seção de Tokens. Clique em Adicionar regra, escolha uma seção, um grupo ou um token, escreva a regra e salve.',
            'Para adicionar uma regra manualmente, crie um arquivo Markdown em `rules/`.',
          ],
        },
        {
          id: 'names',
          title: 'Nomes dos arquivos',
          list: [
            '`index.md` para as regras gerais da visão geral.',
            '`colors.md` para a seção com o ID `colors`.',
            '`color.text.md` para o grupo ou token com esse ID.',
          ],
        },
        {
          id: 'write',
          title: 'Escrever uma regra',
          text: [
            'Explique quando usar o token e o que pode substituí-lo. Em Markdown, `{color.fg.default}` cria um link para o cartão. Em blocos de código, as referências continuam como texto simples.',
          ],
          code: '## Faça\n\n- Use {color.bg.default} com {color.fg.default}.\n\n## Evite\n\n- Usar cores da paleta diretamente.',
        },
        {
          id: 'pages',
          title: 'Adicionar uma página ao menu',
          steps: [
            'Crie `pages/usage.md` e comece com `# Using tokens`. Esse título aparecerá no menu.',
            'Para criar um link para o cartão, coloque o nome do token entre chaves, por exemplo `{color.text.primary}`.',
            'Abra Configurações → Publicação → Páginas. Verifique se `pages/*.md` inclui seu arquivo. Salve as alterações e teste o link na página.',
          ],
        },
      ],
    },
    audit: {
      title: 'Auditoria',
      lead: 'Verifique o contraste, as escalas e o uso de tokens no código.',
      blocks: [
        {
          id: 'read',
          title: 'Ler o relatório',
          list: [
            'Uma violação indica contraste abaixo do mínimo. Ajuste as cores e repita a verificação.',
            'Quando aparecer Revisar, confira como o token é usado na interface. Mantenha o valor se ele cumprir sua função.',
            'Em ordem indica que a verificação não encontrou problemas.',
          ],
        },
        {
          id: 'text',
          title: 'Contraste do texto',
          text: [
            'O nível AA das WCAG exige no mínimo 4,5:1 para texto comum e 3:1 para texto grande. Confira o par em cada tema.',
            'O Tokenbook combina cores pelos nomes dos tokens. Defina seus próprios pares de texto e fundo em `contrast`.',
          ],
        },
        {
          id: 'nonText',
          title: 'Contraste de bordas e ícones',
          text: [
            'No tema sinalizado, confira se bordas, ícones e indicadores de foco essenciais têm contraste de pelo menos 3:1 com a cor adjacente.',
          ],
        },
        {
          id: 'apca',
          title: 'Comparar APCA e WCAG',
          text: [
            'Compare os resultados de APCA e WCAG para o mesmo par de texto e fundo. Confira os tamanhos de fonte adequados. Se os resultados divergirem, examine o texto na interface real.',
          ],
        },
        {
          id: 'graph',
          title: 'Referências à paleta',
          text: [
            'Veja quais cores da paleta são usadas por outros tokens. Antes de remover uma cor sem referências, verifique se o código a usa diretamente.',
          ],
        },
        {
          id: 'cvd',
          title: 'Cores de status',
          text: [
            'Compare as cores de sucesso, erro e aviso nas simulações de visão de cores. Se for difícil distingui-las, adicione um texto ou ícone.',
          ],
        },
        {
          id: 'scale',
          title: 'Escalas de cores',
          text: [
            'Confira os níveis que quebram a sequência de luminosidade. Compare também os níveis de mesmo número em escalas diferentes.',
          ],
        },
        {
          id: 'grid',
          title: 'Espaçamento e tipografia',
          text: [
            'A auditoria sinaliza espaçamentos fora da grade de 4 px e tamanhos de fonte abaixo de 12 px. Compare os resultados com as regras do seu sistema.',
          ],
        },
        {
          id: 'system',
          title: 'Estados e temas',
          text: [
            'Confira os estados ausentes e as cores ou sombras que não mudam entre temas. A auditoria também sinaliza contornos de foco com menos de 2 px e a falta de variantes com movimento reduzido.',
          ],
        },
        {
          id: 'usage',
          title: 'Encontrar tokens no código',
          text: [
            'Abra Configurações → Auditoria → Uso no código. Informe as pastas em relação ao arquivo de configuração e salve. Para uma análise pontual, execute `npx tokenbook usage ./src`.',
            'O relatório mostra referências a variáveis CSS, cores hexadecimais e tamanhos em pixels que correspondem a tokens. Antes de excluir um token, confira se todas as pastas relevantes foram analisadas.',
            'Se o relatório sugerir `size.8` para `8px`, confira a linha de código e abra o cartão do token. Verifique se ele serve para essa propriedade em todos os temas.',
          ],
        },
        {
          id: 'cli',
          title: 'Executar a auditoria no terminal',
          text: [
            'Execute `npx tokenbook audit`. Se houver violações de contraste, o comando termina com o código 1. Adicione `--json` para obter o resultado em JSON.',
          ],
        },
        {
          id: 'off',
          title: 'Desativar uma verificação',
          text: [
            'Em Configurações → Auditoria → Verificações de auditoria, desative a verificação e salve. O comando `npx tokenbook audit` também vai ignorá-la.',
          ],
        },
      ],
    },
    ai: {
      title: 'Para IA',
      lead: 'Escolha um modelo em Configurações ou compartilhe os arquivos de contexto e o acesso ao MCP com um assistente externo.',
      blocks: [
        {
          id: 'assistant',
          title: 'Conectar o assistente de IA',
          steps: [
            'Abra Configurações → IA. Clique em Conectar IA e escolha o provedor.',
            'Se precisar de uma chave, clique em Obter uma chave de API. Copie o modelo para `.env.local` na pasta de `tokenbook.config.json`. Cole a chave após o sinal de igual. Exclua o arquivo do Git. O exemplo usa a OpenAI.',
            'Para um servidor personalizado, defina `AI_BASE_URL` e `AI_API_KEY`. Para um servidor local, basta `AI_BASE_URL=http://127.0.0.1:11434/v1`.',
            'Salve o arquivo e volte à janela. A mensagem «Chave de API encontrada» indica que o editor leu a chave. A lista de modelos é carregada automaticamente, sem enviar dados do projeto nem gerar uma resposta.',
            'Escolha um modelo. Se disponível, use o controle deslizante para ajustar o nível de raciocínio. Auto adapta o nível à tarefa.',
            'Escolha Sem raciocínio para desativá-lo. Se a opção não aparecer, tente outro modelo. Baixo mantém o raciocínio ativo.',
            'Clique em Salvar. O Tokenbook salva a seleção em `.tokenbook/ai.json`. Clique em Configurar para alterá-la.',
            'Se a lista não estiver disponível, verifique o acesso e clique em Tentar novamente. O modelo salvo continua visível. O acesso ao catálogo não garante uma resposta do modelo.',
            'Use o interruptor do cartão. Desativar o assistente ou trocar de provedor apaga a conversa e o rascunho. A chave permanece no ambiente. Ao reativar o assistente, você volta a usar o modelo e o nível salvos.',
          ],
          code: 'OPENAI_API_KEY=your-openai-key',
        },
        {
          id: 'assistant-chat',
          title: 'Mudar o modelo no chat',
          text: [
            'Clique em Perguntar à IA na parte inferior direita do editor. Digite uma pergunta ou escolha um exemplo para a página atual. Você pode editá-lo antes de enviar.',
            'Na parte inferior do campo, escolha um modelo do mesmo provedor e, se disponível, o nível de raciocínio. A escolha vale a partir da próxima mensagem só neste chat.',
            'Se houver apenas um nível, ele é fixo. Em Padrão do modelo, o provedor decide. Se aparecer Confirmar após a troca de modelo, confira a configuração antes de enviar.',
            'Digite até 4.000 caracteres. Pressione Enter para enviar ou Shift+Enter para pular uma linha. Enquanto espera, você pode escrever outra pergunta. Parar ou tentar de novo mantém o rascunho.',
            'Novo chat limpa a conversa, o rascunho e o assunto anexado e restaura as configurações do projeto. Não será mais possível desfazer as alterações da conversa anterior.',
          ],
        },
        {
          id: 'assistant-data',
          title: 'O que o modelo recebe',
          text: [
            'A solicitação inclui sua pergunta, o idioma e o tipo de página. Para dúvidas sobre o Tokenbook, o assistente inclui um trecho da ajuda local. Um link abaixo da resposta abre a seção. Perguntas sobre um token podem incluir seus valores.',
            'Em tarefas do projeto, o assistente pode incluir até oito mensagens recentes da revisão atual, uma seleção de tokens e regras visíveis, resultados da auditoria e alterações selecionadas. Valem as configurações de publicação e contexto.',
            'Ao gerar textos, o rascunho não salvo também é enviado. Confirme se pode compartilhá-lo. Não cole chaves no chat.',
          ],
        },
        {
          id: 'assistant-use',
          title: 'Revisar uma sugestão',
          steps: [
            'Clique em Perguntar à IA no cartão do token, Sugerir correção na auditoria ou Explicar as alterações no histórico. Revise a pergunta e envie. Para remover o assunto, clique no X ao lado dele.',
            'Se o modelo sugerir um valor, clique em Verificar alteração. Compare os valores, os tokens afetados e os resultados previstos da auditoria. O arquivo ainda não foi alterado.',
            'Aplicar alteração atualiza uma definição. Desfazer alteração restaura o valor anterior no mesmo chat se o projeto não tiver mudado desde então. Se houver conflito, pergunte novamente.',
            'Insira as descrições e regras no formulário, revise e salve. Alterar o texto enquanto aguarda cancela a solicitação.',
          ],
        },
        {
          id: 'files',
          title: 'Arquivos de contexto de IA',
          list: [
            '`llms.txt` contém uma visão geral e links.',
            '`llms-full.txt` reúne o contexto detalhado em um arquivo.',
            '`tokens.md` lista os tokens em Markdown. `tokens.json` contém os dados estruturados.',
            '`DESIGN.md` resume o sistema de design.',
          ],
        },
        {
          id: 'update',
          title: 'Atualizar cópias de arquivos',
          text: [
            'O editor atualiza as cópias ao salvar tokens, diretrizes, configurações ou uma importação. Por padrão, elas ficam na pasta de compilação. Altere o caminho em Contexto para IA ou Configurações → IA.',
            'Se alterou os originais fora do editor, faça um backup das alterações manuais nas cópias. Clique em Atualizar cópias. O Tokenbook sobrescreve os arquivos selecionados e indica quais mudaram.',
            'Se a atualização das cópias falhar, suas alterações já estarão salvas. Verifique o caminho e as permissões de gravação e tente novamente.',
            'Para exportar uma única vez para outra pasta, execute `npx tokenbook context --out docs-context`.',
          ],
        },
        {
          id: 'mcp',
          title: 'Conectar um cliente MCP',
          steps: [
            'Em Configurações → IA → Servidor MCP, ative o servidor e escolha as ferramentas. Para testar localmente, execute `npx tokenbook mcp --port 3100`.',
            'Insira a URL do terminal em um cliente com suporte a MCP por HTTP. Abra Contexto para IA → Servidor MCP no editor. Copie um exemplo de O que perguntar para o cliente. Os exemplos dependem das ferramentas ativas.',
            'Expanda um cenário em Tarefas do agente. O agente precisa de acesso ao projeto local para executar comandos e comparar alterações com o Git.',
            'Para publicar, execute `npx tokenbook build` e depois `npx tokenbook start --port 8080` em um servidor com Node.js. Mantenha a configuração e os arquivos de origem no servidor. Restrinja o acesso se os dados forem privados.',
          ],
        },
      ],
    },
    settings: {
      title: 'Configurações e publicação',
      lead: 'Configure a documentação da equipe e escolha o que publicar.',
      blocks: [
        {
          id: 'project',
          title: 'Nome do site, idiomas e temas',
          text: [
            'Em Geral, informe o nome, a descrição e os links. Em Idiomas, escolha o idioma padrão e ative os demais. Configure os temas em Aparência.',
            'Para adicionar uma tradução, baixe o modelo, traduza os valores e envie o arquivo. Mantenha os nomes das variáveis e o sinal `#`. Exemplo em inglês: `{count, plural, one {# token} other {# tokens}}`.',
          ],
        },
        {
          id: 'assistant',
          title: 'Assistente de IA',
          text: [
            'Na aba IA, conecte um modelo ou altere as configurações. Abra o chat no canto inferior direito do editor.',
          ],
          related: {
            topic: 'ai',
            block: 'assistant',
            label: 'Conectar e usar o assistente',
          },
        },
        {
          id: 'generate',
          title: 'Salvar arquivos de estilo',
          steps: [
            'Abra CSS e escolha os formatos. Use as abas para conferir a prévia de cada arquivo.',
            'Informe caminhos relativos a `tokenbook.config.json`, como `src/styles/tokens.swift` para SwiftUI e `src/styles/tokens.xml` para Android. Se deixar o campo vazio, o arquivo será ignorado mesmo que apareça um caminho de exemplo.',
            'Clique em Salvar na página CSS para gravar os arquivos. Em Configurações → Publicação, só são salvos os formatos e caminhos.',
          ],
        },
        {
          id: 'show',
          title: 'Escolher o que os visitantes veem',
          text: [
            'Em Publicação, escolha as seções de tokens e as páginas. Configure o menu e o cartão do token em Aparência. Salve e gere o site novamente.',
          ],
        },
        {
          id: 'import',
          title: 'Importar variáveis do Figma',
          text: [
            'Defina `FIGMA_TOKEN` com a permissão `file_variables:read` em `.env.local` na mesma pasta de `tokenbook.config.json`. Reinicie `npx tokenbook dev`.',
            'Em Importação, informe a URL ou a chave do arquivo do Figma. Salve as configurações e clique em Obter do Figma. Se não tiver acesso à API, envie as variáveis em um arquivo JSON.',
          ],
        },
        {
          id: 'agents',
          title: 'Auditoria e contexto de IA',
          text: [
            'Em Auditoria, escolha as verificações e as pastas para análise. Em IA, escolha os arquivos de contexto, os dados a incluir e as ferramentas MCP a ativar.',
          ],
        },
        {
          id: 'save',
          title: 'Salvar as alterações',
          text: [
            'Clique em Salvar. Se a validação falhar, corrija o campo indicado e tente novamente.',
            'Se o arquivo mudou, expanda Comparar com o arquivo. Clique em Redefinir para descartar o rascunho e carregar as configurações do disco.',
            'Clique em Continuar com minhas alterações para aplicá-las à versão mais recente. Confira as listas. Cada lista editada substituirá toda a lista correspondente no arquivo. Nada será gravado até você clicar em Salvar.',
            'Se não conseguir comparar as versões, copie o rascunho, reabra o formulário e reaplique as alterações.',
          ],
        },
        {
          id: 'build',
          title: 'Gerar e servir o site',
          text: [
            'Execute `npx tokenbook build` e envie o conteúdo de `tokenbook-static/` para uma hospedagem estática. Para usar outra pasta, defina `output` ou passe `--out`.',
            'Comece com uma pasta vazia ou que contenha as cópias de contexto e `.tokenbook-context`. Novas compilações preservam os arquivos adicionados, como `CNAME`. Em caso de conflito de caminhos, mova seu arquivo e tente novamente.',
            'Para visualizar localmente, execute `npx tokenbook start --host 127.0.0.1 --no-mcp`. Se usou `--out` ou `--base-path` na compilação, passe as mesmas opções ao iniciar o servidor.',
          ],
        },
        {
          id: 'github',
          title: 'GitHub Pages',
          steps: [
            'Em um projeto novo, execute `npx tokenbook init --github`. O comando adiciona um fluxo de trabalho e define `basePath` com o nome da pasta. Se já houver uma configuração, adicione o fluxo manualmente.',
            'Se a pasta e o repositório tiverem nomes diferentes, ajuste `basePath`. No GitHub, selecione Settings → Pages → Source → GitHub Actions.',
            'O fluxo verifica os tokens nos pull requests e publica o site ao enviar alterações para `main`.',
          ],
        },
        {
          id: 'hidden',
          title: 'Conteúdo oculto',
          text: [
            'Em `dev`, as seções ocultas e as páginas integradas desativadas continuam visíveis. A compilação as exclui. Escolha as páginas Markdown separadamente em Páginas. Para limitar o acesso, configure a hospedagem.',
          ],
        },
        {
          id: 'versions',
          title: 'Versões do site e histórico de mudanças',
          text: [
            'Gere cada versão em uma pasta própria, por exemplo com `npx tokenbook build --base-path /v1.2.0 --out tokenbook-static-v1.2.0`. Publique a versão nesse caminho e adicione a URL em Configurações → Geral → Versões do site.',
            'Abra Histórico de mudanças → Cópia de trabalho e clique em Mudar versão. Informe uma branch, tag ou commit do Git e clique em Comparar. Filtre por tema para ver os valores alterados e as novas violações de contraste. O Histórico mostra os registros salvos.',
            'No celular, abra Filtros. Selecione Por referência para ver os tokens que herdaram um novo valor. Se a lista estiver vazia, toque em Redefinir filtros.',
            'Em Comparar componentes, escolha um exemplo, a largura e o estado. Configure `playground` para ativar o painel. O link mantém a revisão do Git e as opções da prévia. Abra o link no mesmo projeto com os mesmos arquivos para reproduzir a comparação.',
          ],
        },
        {
          id: 'snapshots',
          title: 'Capturar prévias de componentes',
          text: [
            'Instale o Playwright e o Chromium. Copie o link do exemplo e substitua `URL` em `npx tokenbook snapshots "URL" --out shots-01` por esse link. Use uma pasta nova.',
          ],
        },
        {
          id: 'history',
          title: 'Registrar alterações e verificar a compilação',
          text: [
            'Edições e importações que alteram os tokens do site criam registros em `tokenbook-changes/`. Para alterações manuais, execute `npx tokenbook diff --git HEAD --record` antes do commit. Adicione `--name 1.2.0` para nomear o registro.',
            'Na CI, busque a branch de destino do pull request. Para `origin/main`, execute `npx tokenbook diff --git origin/main --impact --fail-on-new-warnings`. Substitua `origin/main` se a branch de destino for outra. Novos avisos fazem a verificação falhar.',
          ],
          related: {
            topic: 'tokens',
            block: 'check',
            label: 'Verificar a compilação antes de publicar',
          },
        },
      ],
    },
  },
};
export default pt;
