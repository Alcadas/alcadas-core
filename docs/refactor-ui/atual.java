Contexto e Objetivo:
Precisamos realizar uma refatoração completa de UI/UX e padronização visual no sistema Alçadas (plataforma de gestão de orçamentos e fluxos de aprovação). O objetivo é melhorar a legibilidade, a hierarquia da informação, a consistência dos componentes e a usabilidade geral.

1. Diretrizes Globais e Design System

* Padronização: Unifique tipografia, paleta de cores, espaçamentos, bordas e containers (divs/cards) em toda a aplicação para garantir consistência visual.

2. Landing Page e Autenticação

* Landing Page: Adicione mais seções de conteúdo explicativo sobre o produto, implemente micro-interações e animações fluidas, e adicione o link para a Documentação no footer.
* Recuperar Senha: Corrija o layout quebrado da tela de recuperação de senha. Ajuste o espaçamento entre os botões e replique exatamente o mesmo padrão visual e estrutural da tela de Login.

3. Sistema Interno (Visão Geral e Orçamentos)

* Dashboard: Otimize o aproveitamento de espaço, eliminando áreas em branco excessivas. Remova widgets irrelevantes para manter o foco apenas nos indicadores principais.
* Interface de Orçamentos (estilo IDE): Simplifique e limpe a interface atual. Há excesso de informações na tela que prejudica a leitura e o entendimento do usuário; priorize a clareza visual.

4. Solicitações e Aprovações

* Tela de Aprovações (Substituição do Kanban): O formato Kanban atual não funciona bem porque, após sair da coluna "Deliberar", o card perde utilidade por não ser mais editável. Avalie e implemente uma alternativa mais eficiente (como uma lista focada em fila de decisão rápida ou tabela com abas de status: Pendentes, Histórico), mantendo a abertura da barra lateral (sidebar) para aprovar, rejeitar ou pedir revisão com justificativa.
* Tela de Solicitações (Tabela e Sidebar): Mantenha a listagem em tabela, mas reestruture o painel lateral (drawer/sidebar) de detalhes seguindo rigorosamente esta hierarquia visual:
	1. Título da solicitação
	2. Solicitante
	3. Valor
	4. Categoria
	5. Fluxo submetido
	6. Histórico
	7. Link direto para visualizar a trilha de auditoria

5. Fluxos, Trilhas, Regras e Riscos

* Visualização de Fluxos e Auditoria (Trilhas): Transforme a listagem principal de fluxos para o mesmo padrão de tabela usado nas solicitações. Para visualizar a execução do fluxo e a trilha de auditoria dentro das solicitações, crie uma visualização inspirada no GitHub Actions (mostrando as etapas, status de execução e logs de forma visual e linear).
* Editor de Fluxos: Reformule completamente a tela de visualização e edição de fluxos para torná-la mais intuitiva, limpa e fácil de manipular.
* Regras: Mantenha a lógica e estrutura atual de criação de regras (que alimentam os fluxos), aplicando apenas a padronização visual global.
* Gestão de Riscos: Ajuste a exibição de riscos para que funcione como um alerta contextual dentro do sistema de fluxos sempre que um risco for identificado. Melhore essa interface para dar destaque claro e legível aos alertas.