import { Component, ElementRef, HostListener, computed, effect, inject, signal, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import {
  CategoriaRegraAlcada,
  ErroFaixaRegra,
  FaixaRegraAlcada,
  MODELOS_REGRAS_ALCADA,
  ModeloRegraAlcada,
  PAPEIS_APROVADOR_REGRA,
  PapelAprovadorRegra,
  QUORUNS_REGRA,
  QuorumRegra,
  proximaFaixaRegra,
  rotuloPapelAprovador,
  validarFaixasRegra,
} from '@alcadas-core/models';
import { mensagemDeErroDaApi } from '../../../../core/http/api-error';
import { PageHeaderComponent, PageHeaderTab } from '../../../../shared/components/page-header/page-header.component';
import { RuleTemplateItem } from '../../limits.models';
import { LimitsService } from '../../services/limits.service';
import { modeloExemploDaRegra } from './rule-template-examples';
import {
  AbaGaleria,
  CartaoModelo,
  FiltroCategoria,
  cartaoDoModelo,
  contarPorCategoria,
  filtrarCartoes,
  formatarMoeda,
  lerMoeda,
  papelCurto,
  passosDoFluxo,
  quorumCurto,
} from './template-gallery';

export type RuleCategoryType = CategoriaRegraAlcada;
export type CreationMethodType = 'prompt' | 'manual' | 'document';
export type CatalogSubTab = 'rules' | 'templates' | 'editor';
/** Tela da aba de modelos (#121): galeria (frame 8:2) ou "Ajuste a regra" (frame 10:403). */
export type EtapaGaleria = 'galeria' | 'ajustar';
/** Passos do wizard de criação: escolha → (modelo → configuração) | do zero. */
export type WizardStep = 'choose' | 'template' | 'configure' | 'scratch';

const CATEGORY_META: Record<
  RuleCategoryType,
  { label: string; icon: string; variant: RuleListItem['typeVariant'] }
> = {
  CAPEX: { label: 'Capex & TI', icon: 'sensors', variant: 'live' },
  OPERATIONAL: { label: 'Operacional', icon: 'calendar_today', variant: 'event' },
  GOVERNANCE: { label: 'Governança & Jurídico', icon: 'workspace_premium', variant: 'tournament' },
  CONTRACTS: { label: 'Contratos & Viagens', icon: 'link', variant: 'link' },
  AUDIT: { label: 'Auditoria & Risco', icon: 'article', variant: 'neutral' },
};

export interface RuleListItem {
  id: string;
  name: string;
  type: RuleCategoryType;
  typeLabel: string;
  typeIcon: string;
  typeVariant: 'live' | 'event' | 'tournament' | 'link' | 'neutral';
  propertyScope: string;
  isActive: boolean;
  creationMethod: CreationMethodType;
  ceilingAmount?: number;
  approverRole?: string;
  quorum?: string;
  slaHours?: number;
  description?: string;
  /** Preenchidos quando a regra é criada pelo construtor a partir de um modelo (#69). */
  modeloId?: string;
  centroCusto?: string;
  faixas?: FaixaRegraAlcada[];
}

@Component({
  selector: 'app-rules-catalog',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './rules-catalog.component.html',
  styleUrl: './rules-catalog.component.scss',
})
export class RulesCatalogComponent {
  private readonly router = inject(Router);
  protected readonly limitsService = inject(LimitsService);

  // Sub-abas principais: Lista de Regras (Imagem 2), Modelos Predefinidos, Editor da Regra Selecionada
  readonly activeCatalogTab = signal<CatalogSubTab>('rules');

  readonly headerTabs = computed<PageHeaderTab[]>(() => [
    {
      id: 'rules',
      label: 'Regras Cadastradas',
      icon: 'rule',
      badge: this.filteredRulesList().length,
      badgeVariant: 'primary',
    },
    {
      id: 'templates',
      label: 'Modelos Predefinidos',
      icon: 'auto_awesome',
      badge: this.cartoesOficiais.length + this.cartoesMeus().length,
      badgeVariant: 'neutral',
    },
  ]);

  // Filtros da barra de ferramentas (Imagem 2)
  readonly seeOnlyActive = signal<boolean>(false);
  readonly searchQuery = signal<string>('');
  readonly selectedScopeFilter = signal<string>('TODOS');

  // Lista de Regras Cadastradas (inicia vazia e sincroniza com o Firestore)
  readonly rulesList = signal<RuleListItem[]>([]);

  seedForTesting(): void {
    this.rulesList.set([
      {
        id: 'rule-01',
      name: 'Alçada de Capex & TI e Infraestrutura Cloud',
      type: 'CAPEX',
      typeLabel: 'Capex & TI',
      typeIcon: 'sensors',
      typeVariant: 'live',
      propertyScope: 'TI & Engenharia',
      isActive: true,
      creationMethod: 'prompt',
      ceilingAmount: 85000,
      approverRole: 'Diretor de Tecnologia & CTO',
      quorum: 'Quórum Duplo',
      slaHours: 24,
      description: 'Compras de servidores, licenças cloud e hardware corporativo acima de R$ 50.000.',
    },
    {
      id: 'rule-02',
      name: 'Compras Operacionais & Suprimentos Contínuos',
      type: 'OPERATIONAL',
      typeLabel: 'Operacional',
      typeIcon: 'calendar_today',
      typeVariant: 'event',
      propertyScope: 'Todos os Departamentos',
      isActive: true,
      creationMethod: 'manual',
      ceilingAmount: 15000,
      approverRole: 'Gerente Administrativo',
      quorum: 'Aprovador Único',
      slaHours: 12,
      description: 'Aquisição de materiais de consumo, expediente e insumos operacionais.',
    },
    {
      id: 'rule-03',
      name: 'Contratação de Consultoria Especializada & Jurídico',
      type: 'GOVERNANCE',
      typeLabel: 'Governança & Jurídico',
      typeIcon: 'workspace_premium',
      typeVariant: 'tournament',
      propertyScope: 'Financeiro & Jurídico',
      isActive: true,
      creationMethod: 'prompt',
      ceilingAmount: 150000,
      approverRole: 'Diretoria Executiva & CFO',
      quorum: 'Quórum Unânime',
      slaHours: 48,
      description: 'Auditorias externas, assessorias jurídicas e pareceres regulatórios da ANS/CVM.',
    },
    {
      id: 'rule-04',
      name: 'Despesas de Viagens, Hospedagem e Representação',
      type: 'CONTRACTS',
      typeLabel: 'Contratos & Viagens',
      typeIcon: 'link',
      typeVariant: 'link',
      propertyScope: 'Todos os Departamentos',
      isActive: false,
      creationMethod: 'document',
      ceilingAmount: 12000,
      approverRole: 'Gerente da Unidade',
      quorum: 'Aprovador Único',
      slaHours: 24,
      description: 'Passagens aéreas, estadias e deslocamentos corporativos para congressos.',
    },
    {
      id: 'rule-05',
      name: 'Manutenção Predial & Calibração Hospitalar',
      type: 'OPERATIONAL',
      typeLabel: 'Operacional',
      typeIcon: 'calendar_today',
      typeVariant: 'event',
      propertyScope: 'Operações Médicas',
      isActive: true,
      creationMethod: 'manual',
      ceilingAmount: 25000,
      approverRole: 'Supervisor de Operações',
      quorum: 'Aprovador Único',
      slaHours: 8,
      description: 'Calibração semestral de tomografia, raio-X e reparos estruturais em clínicas.',
    },
    {
      id: 'rule-06',
      name: 'Verba Emergencial de TI & Resposta a Incidentes',
      type: 'CAPEX',
      typeLabel: 'Capex & TI',
      typeIcon: 'sensors',
      typeVariant: 'live',
      propertyScope: 'TI & Engenharia',
      isActive: true,
      creationMethod: 'prompt',
      ceilingAmount: 50000,
      approverRole: 'Head de Infraestrutura',
      quorum: 'Aprovador Único',
      slaHours: 4,
      description: 'Fast-track para restauração de backups e contenção de incidentes de segurança.',
    },
    {
      id: 'rule-07',
      name: 'Aquisição de Imobilizado & Maquinário Fabril',
      type: 'AUDIT',
      typeLabel: 'Auditoria & Risco',
      typeIcon: 'article',
      typeVariant: 'neutral',
      propertyScope: 'Engenharia & Produção',
      isActive: false,
      creationMethod: 'document',
      ceilingAmount: 350000,
      approverRole: 'Conselho de Administração',
      quorum: 'Quórum Qualificado',
      slaHours: 72,
        description: 'Aquisição de máquinas pesadas e investimentos de capital (Capex fabril).',
      },
    ]);
  }

  // Lista Filtrada reativa para a tabela da Imagem 2
  readonly filteredRulesList = computed(() => {
    let list = this.rulesList();
    const onlyActive = this.seeOnlyActive();
    const query = this.searchQuery().trim().toLowerCase();
    const scope = this.selectedScopeFilter();

    if (onlyActive) {
      list = list.filter((r) => r.isActive);
    }

    if (scope !== 'TODOS') {
      list = list.filter((r) => r.propertyScope.includes(scope));
    }

    if (query) {
      list = list.filter(
        (r) =>
          r.name.toLowerCase().includes(query) ||
          r.typeLabel.toLowerCase().includes(query) ||
          r.propertyScope.toLowerCase().includes(query)
      );
    }

    return list;
  });

  readonly activeRulesCount = computed(() => this.rulesList().filter((r) => r.isActive).length);
  readonly totalRulesCount = computed(() => this.rulesList().length);

  // =========================================================================
  // ESTADO DO MODAL DE CRIAÇÃO (IMAGEM 1 DE REFERÊNCIA)
  // =========================================================================
  readonly isCreateModalOpen = signal<boolean>(false);
  readonly modalScope = signal<'global' | 'department'>('global');
  readonly modalCreationMethod = signal<CreationMethodType>('prompt');
  readonly modalRuleName = signal<string>('');
  readonly modalActivateImmediately = signal<boolean>(true);
  readonly modalErrorMessage = signal<string | null>(null);

  // =========================================================================
  // WIZARD: CRIAR A PARTIR DE MODELO PRÉ-DEFINIDO (#69)
  // =========================================================================
  readonly modelos = MODELOS_REGRAS_ALCADA;
  readonly papeisAprovador = PAPEIS_APROVADOR_REGRA;
  readonly quoruns = QUORUNS_REGRA;
  readonly categoryMeta = CATEGORY_META;
  readonly rotuloPapel = rotuloPapelAprovador;

  // =========================================================================
  // GALERIA DE MODELOS (#121) — aba "Modelos Predefinidos"
  // =========================================================================
  /** Aba ativa da galeria: modelos da Alçadas ou modelos da organização. */
  readonly abaGaleria = signal<AbaGaleria>('alcadas');
  readonly buscaGaleria = signal<string>('');
  readonly categoriaGaleria = signal<FiltroCategoria>('TODOS');

  /** Modelos oficiais do produto (MODELOS_REGRAS_ALCADA) já no formato de cartão. */
  readonly cartoesOficiais: readonly CartaoModelo[] = MODELOS_REGRAS_ALCADA.map((m) =>
    cartaoDoModelo(m),
  );

  /** Modelos personalizados da organização (criados por IA, documento ou manualmente). */
  readonly cartoesMeus = computed<CartaoModelo[]>(() =>
    this.limitsService
      .ruleTemplatesState()
      .filter((t) => t.category === 'CUSTOM')
      .map((t) =>
        cartaoDoModelo(
          modeloExemploDaRegra(t.title) ?? this.toModeloRegra(t),
          { titulo: t.title, resumo: t.description },
          t,
        ),
      ),
  );

  private readonly cartoesDaAba = computed(() =>
    this.abaGaleria() === 'alcadas' ? this.cartoesOficiais : this.cartoesMeus(),
  );

  /** Filtros de categoria com contagem, calculados sobre a aba atual. */
  readonly filtrosGaleria = computed(() => contarPorCategoria(this.cartoesDaAba()));

  /** Cartões exibidos depois da busca e do filtro de categoria. */
  readonly cartoesVisiveis = computed(() =>
    filtrarCartoes(
      this.cartoesDaAba(),
      this.buscaGaleria(),
      this.categoriaGaleria(),
      (c) => CATEGORY_META[c].label,
    ),
  );

  /** Galeria ou página "Ajuste a regra" (o modelo escolhido pré-preenche o formulário). */
  readonly etapaGaleria = signal<EtapaGaleria>('galeria');
  /** Cartão aberto na prévia (modal "Prévia do modelo", frame 9:190). */
  readonly previa = signal<CartaoModelo | null>(null);
  readonly detalhesTecnicosAbertos = signal<boolean>(false);
  /** Nome curto do modelo escolhido, no breadcrumb da página de ajuste. */
  readonly tituloDoModeloEscolhido = signal<string>('Regra em branco');
  private readonly botaoFecharPrevia = viewChild<ElementRef<HTMLButtonElement>>('fecharPreviaBtn');
  private elementoAntesDaPrevia: HTMLElement | null = null;
  readonly passosDaPrevia = computed(() => passosDoFluxo(this.previa()?.modelo.faixas ?? []));
  readonly papelCurto = papelCurto;
  readonly quorumCurto = quorumCurto;
  readonly formatarMoeda = formatarMoeda;

  readonly wizardStep = signal<WizardStep>('choose');
  readonly selectedModelo = signal<ModeloRegraAlcada | null>(null);
  readonly wizardName = signal<string>('');
  readonly wizardCostCenter = signal<string>('');
  readonly wizardQuorum = signal<QuorumRegra>('Aprovador Único');
  readonly wizardSlaHours = signal<number | null>(24);
  readonly wizardDescription = signal<string>('');
  readonly wizardFaixas = signal<FaixaRegraAlcada[]>([]);
  /**
   * IDs das faixas cujo "Máximo" foi apagado pelo usuário. No modelo, `valorMaximo: null`
   * significa "sem limite"; este conjunto distingue o campo em branco (continua editável)
   * do "sem limite" marcado de propósito no checkbox.
   */
  readonly faixasMaximoEmBranco = signal<ReadonlySet<string>>(new Set());
  readonly wizardSaving = signal<boolean>(false);
  readonly wizardSaveError = signal<string | null>(null);
  private faixaSeq = 0;

  readonly costCenterSuggestions = computed(() => {
    const fromOrg = this.limitsService
      .departments()
      .map((d) => (d.costCenter ? `${d.costCenter} · ${d.name}` : d.name));
    const fromModels = this.modelos.map((m) => m.centroCustoSugerido);
    return Array.from(new Set([...fromOrg, ...fromModels]));
  });

  readonly wizardFaixaErrors = computed<ErroFaixaRegra[]>(() => {
    const faixas = this.wizardFaixas();
    const emBranco = this.faixasMaximoEmBranco();
    const indicesEmBranco = new Set(
      faixas
        .map((f, i) => (f.valorMaximo === null && emBranco.has(f.id) ? i : -1))
        .filter((i) => i >= 0),
    );
    // Para o campo em branco, troca o erro de "sem limite" por um pedido de preenchimento
    const erros = validarFaixasRegra(faixas).filter(
      (e) => !(e.campo === 'valorMaximo' && e.indice !== null && indicesEmBranco.has(e.indice)),
    );
    const errosEmBranco = [...indicesEmBranco].map(
      (indice) =>
        ({ indice, campo: 'valorMaximo', mensagem: 'Informe o valor máximo.' }) as ErroFaixaRegra,
    );
    return [...erros, ...errosEmBranco];
  });

  readonly wizardNameError = computed(() =>
    this.wizardName().trim() ? null : 'Informe o nome da regra.',
  );

  readonly wizardSlaError = computed(() => {
    const sla = this.wizardSlaHours();
    return typeof sla === 'number' && sla > 0 ? null : 'O SLA deve ser maior que zero.';
  });

  readonly canSaveWizard = computed(
    () =>
      !this.wizardNameError() &&
      !this.wizardSlaError() &&
      this.wizardFaixaErrors().length === 0 &&
      !this.wizardSaving(),
  );

  /** Maior teto finito entre as faixas (usado como teto de referência da regra). */
  readonly wizardCeiling = computed(() => {
    const maximos = this.wizardFaixas()
      .map((f) => f.valorMaximo)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    return maximos.length ? Math.max(...maximos) : 0;
  });

  /** Passos do "Resumo da regra" na página de ajuste, recalculados a cada edição das faixas. */
  readonly passosDoAjuste = computed(() => passosDoFluxo(this.wizardFaixas()));

  /** "Reembolso de despesas · CC-ADM": nome e código do centro de custo (antes do " · "). */
  readonly resumoDoAjuste = computed(() => {
    const codigo = this.wizardCostCenter().split(' · ')[0].trim();
    return [this.wizardName().trim() || 'Regra sem nome', codigo || 'Todos os departamentos'].join(' · ');
  });

  /** Primeira mensagem de erro do formulário de ajuste (nome, prazo ou faixas). */
  readonly erroDoAjuste = computed(
    () => this.wizardNameError() ?? this.wizardSlaError() ?? this.wizardFaixaErrors()[0]?.mensagem ?? null,
  );

  // =========================================================================
  // ESTADO DO EDITOR DA REGRA (ABA DEPOIS QUE CRIA OU EDITA)
  // =========================================================================
  readonly editingRule = signal<RuleListItem | null>(null);
  readonly editingMode = signal<CreationMethodType>('prompt');

  // Estado do Editor: Chat / IA (Prompt)
  readonly chatPrompt = signal<string>('');
  readonly isAiThinking = signal<boolean>(false);
  readonly chatMessages = signal<
    Array<{ sender: 'user' | 'assistant'; text: string; generatedRule?: Partial<RuleListItem> }>
  >([
    {
      sender: 'assistant',
      text: 'Olá! Sou o assistente de governança por IA. Descreva a regra em linguagem natural (ex: "Compras de TI acima de R$ 30.000 precisam de aprovação do Diretor de TI em até 24h") e eu estruturo as alçadas automaticamente.',
    },
  ]);

  // Estado do Editor: Manual
  readonly manualType = signal<RuleCategoryType>('OPERATIONAL');
  readonly manualRole = signal<string>('GERENTE');
  readonly manualAmount = signal<number>(25000);
  readonly manualQuorum = signal<string>('Aprovador Único');
  readonly manualSlaHours = signal<number>(24);
  readonly manualScope = signal<string>('Todos os Departamentos');
  readonly manualDescription = signal<string>('');

  // Estado do Editor: Documento
  readonly isDocUploading = signal<boolean>(false);
  readonly uploadedDocName = signal<string | null>(null);
  readonly extractedClauses = signal<
    Array<{ clause: string; ceiling: number; approver: string; sla: number }>
  >([]);

  // Toast de feedback
  readonly toast = signal<{ title: string; message: string; type: 'success' | 'info' | 'warning' } | null>(null);

  constructor() {
    // Ao abrir a prévia, o foco vai para o botão "Fechar" (modal acessível, #121).
    effect(() => this.botaoFecharPrevia()?.nativeElement.focus());
    this.limitsService.loadFromBackend((catalog) => {
      this.rulesList.set(catalog as RuleListItem[]);
    });
  }

  // =========================================================================
  // AÇÕES DO MODAL (IMAGEM 1)
  // =========================================================================
  openCreateModal(): void {
    this.modalRuleName.set('');
    this.modalCreationMethod.set('manual');
    this.modalScope.set('global');
    this.modalActivateImmediately.set(true);
    this.modalErrorMessage.set(null);
    this.wizardStep.set('choose');
    this.selectedModelo.set(null);
    this.wizardSaveError.set(null);
    this.isCreateModalOpen.set(true);
  }

  // --- Wizard (#69) ---------------------------------------------------------
  startFromTemplate(): void {
    this.wizardStep.set('template');
  }

  startFromScratch(): void {
    this.wizardStep.set('scratch');
  }

  /** Pré-preenche valores, centro de custo e alçadas a partir do modelo escolhido. */
  selectTemplate(modelo: ModeloRegraAlcada): void {
    this.selectedModelo.set(modelo);
    this.wizardName.set(modelo.nome);
    this.wizardCostCenter.set(modelo.centroCustoSugerido);
    this.wizardQuorum.set(modelo.quorum);
    this.wizardSlaHours.set(modelo.slaHoras);
    this.wizardDescription.set(modelo.descricao);
    this.wizardFaixas.set(modelo.faixas.map((f) => ({ ...f, id: this.nextFaixaId() })));
    this.faixasMaximoEmBranco.set(new Set());
    this.wizardSaveError.set(null);
    this.wizardStep.set('configure');
  }

  /** Usa um dos modelos predefinidos (catálogo do LimitsService) e abre o passo de configuração. */
  useRuleTemplate(template: RuleTemplateItem): void {
    if (!this.isCreateModalOpen()) {
      this.openCreateModal();
    }
    this.selectTemplate(modeloExemploDaRegra(template.title) ?? this.toModeloRegra(template));
  }

  // --- Galeria de modelos (#121) --------------------------------------------
  /** "Usar modelo": pré-preenche a regra e abre a página "Ajuste a regra" (frame 10:403). */
  usarCartao(cartao: CartaoModelo): void {
    this.tituloDoModeloEscolhido.set(cartao.titulo);
    this.modalActivateImmediately.set(true);
    this.selectTemplate(cartao.modelo);
    // O protótipo usa o nome curto do cartão ("Reembolso de despesas") como nome da regra.
    this.wizardName.set(cartao.titulo);
    this.previa.set(null);
    this.etapaGaleria.set('ajustar');
  }

  /** Clique no cartão ou em "Ver detalhes": abre a prévia do modelo (frame 9:190). */
  abrirPrevia(cartao: CartaoModelo): void {
    this.elementoAntesDaPrevia =
      typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;
    this.detalhesTecnicosAbertos.set(false);
    this.previa.set(cartao);
  }

  fecharPrevia(): void {
    this.previa.set(null);
    this.elementoAntesDaPrevia?.focus?.();
    this.elementoAntesDaPrevia = null;
  }

  /** Mantém o foco do teclado dentro da prévia enquanto ela está aberta (Tab / Shift+Tab). */
  prenderFoco(evento: Event): void {
    const teclado = evento as KeyboardEvent;
    const dialogo = (teclado.currentTarget as HTMLElement | null) ?? null;
    if (!dialogo) return;
    const focaveis = Array.from(
      dialogo.querySelectorAll<HTMLElement>('button:not([disabled]), [href], input, select, textarea'),
    );
    if (focaveis.length === 0) return;
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    const ativo = document.activeElement;
    if (teclado.shiftKey && ativo === primeiro) {
      teclado.preventDefault();
      ultimo.focus();
    } else if (!teclado.shiftKey && ativo === ultimo) {
      teclado.preventDefault();
      primeiro.focus();
    }
  }

  /** "Trocar de modelo": volta para a galeria sem salvar nada. */
  voltarParaGaleria(): void {
    this.etapaGaleria.set('galeria');
  }

  /** `Esc` fecha a prévia (acessibilidade do modal). */
  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.previa()) this.fecharPrevia();
  }

  /** "Quantos aprovam": um aprovador ou dois aprovadores. */
  definirQuorumAjuste(quorum: QuorumRegra): void {
    this.wizardQuorum.set(quorum);
  }

  /**
   * Campos De/Até da página de ajuste, em reais ("R$ 2.000,01"). Na última faixa, o "Até"
   * vazio significa "Sem limite"; nas demais, vazio é erro ("Informe o valor máximo").
   */
  atualizarValorAjuste(index: number, campo: 'valorMinimo' | 'valorMaximo', texto: string): void {
    const valor = lerMoeda(texto);
    const ultima = index === this.wizardFaixas().length - 1;
    if (campo === 'valorMaximo' && valor === null && ultima) {
      const id = this.wizardFaixas()[index]?.id;
      if (id) this.marcarMaximoEmBranco(id, false);
      this.updateFaixa(index, { valorMaximo: null });
      return;
    }
    this.updateFaixaValor(index, campo, valor ?? '');
  }

  /** Troca a aba da galeria e limpa o filtro de categoria (as contagens mudam). */
  trocarAbaGaleria(aba: AbaGaleria): void {
    this.abaGaleria.set(aba);
    this.categoriaGaleria.set('TODOS');
  }

  /** "Ou comece do zero": regra em branco (manual), descrita com IA (prompt) ou importada (document). */
  comecarDoZero(metodo: CreationMethodType): void {
    if (metodo === 'manual') {
      this.iniciarRegraEmBranco();
      return;
    }
    // IA e documento usam os editores existentes (chat / extração de cláusulas).
    this.openCreateModal();
    this.modalCreationMethod.set(metodo);
    this.modalRuleName.set(metodo === 'prompt' ? 'Nova regra descrita com IA' : 'Nova regra importada');
    this.confirmCreateRule();
  }

  /** "Regra em branco": abre a página de ajuste com uma única faixa, sem modelo. */
  private iniciarRegraEmBranco(): void {
    this.tituloDoModeloEscolhido.set('Regra em branco');
    this.selectedModelo.set(null);
    this.wizardName.set('');
    this.wizardCostCenter.set('');
    this.wizardQuorum.set('Aprovador Único');
    this.wizardSlaHours.set(24);
    this.wizardDescription.set('');
    this.wizardFaixas.set([
      { id: this.nextFaixaId(), valorMinimo: 0, valorMaximo: null, papelAprovador: 'GERENTE' },
    ]);
    this.faixasMaximoEmBranco.set(new Set());
    this.wizardSaveError.set(null);
    this.modalActivateImmediately.set(true);
    this.previa.set(null);
    this.etapaGaleria.set('ajustar');
  }

  /** Converte um modelo do catálogo de regras no formato do wizard (faixas, quórum, SLA). */
  private toModeloRegra(template: RuleTemplateItem): ModeloRegraAlcada {
    const cfg: RuleTemplateItem['defaultConfig'] = template.defaultConfig ?? {};
    const papeisValidos = PAPEIS_APROVADOR_REGRA.map((p) => p.id) as string[];
    const papel = (
      cfg.approverRole && papeisValidos.includes(cfg.approverRole) ? cfg.approverRole : 'GERENTE'
    ) as PapelAprovadorRegra;
    const categoriaPorTipo: Record<string, CategoriaRegraAlcada> = {
      CONDITION_VALUE: 'OPERATIONAL',
      APPROVER: 'GOVERNANCE',
      SLA_TIMER: 'OPERATIONAL',
      RISK_CHECK: 'AUDIT',
      TRIGGER: 'CONTRACTS',
    };
    const teto = typeof cfg.valueMax === 'number' && cfg.valueMax > 0 ? cfg.valueMax : null;

    return {
      id: template.id ?? template.title,
      nome: template.title,
      descricao: template.description,
      icone: template.icon,
      categoria: categoriaPorTipo[template.type] ?? 'OPERATIONAL',
      centroCustoSugerido: cfg.costCenter ?? '',
      quorum: cfg.quorum === 'DUPLO' ? 'Quórum Duplo' : 'Aprovador Único',
      slaHoras: cfg.slaHours ?? 24,
      faixas: teto
        ? [
            { id: 'f1', valorMinimo: cfg.valueMin ?? 0, valorMaximo: teto, papelAprovador: papel },
            { id: 'f2', valorMinimo: teto + 0.01, valorMaximo: null, papelAprovador: 'DIRETOR' },
          ]
        : [{ id: 'f1', valorMinimo: 0, valorMaximo: null, papelAprovador: papel }],
    };
  }

  wizardBack(): void {
    const step = this.wizardStep();
    this.wizardStep.set(step === 'configure' ? 'template' : 'choose');
  }

  updateFaixa(index: number, patch: Partial<FaixaRegraAlcada>): void {
    this.wizardFaixas.update((list) =>
      list.map((f, i) => (i === index ? { ...f, ...patch } : f)),
    );
  }

  /** Converte o valor do input numérico (vazio vira null). */
  updateFaixaValor(index: number, campo: 'valorMinimo' | 'valorMaximo', raw: unknown): void {
    const valor = raw === '' || raw === null || raw === undefined ? null : Number(raw);
    if (campo === 'valorMaximo') {
      const id = this.wizardFaixas()[index]?.id;
      if (id) this.marcarMaximoEmBranco(id, valor === null);
    }
    this.updateFaixa(index, { [campo]: valor } as Partial<FaixaRegraAlcada>);
  }

  /** O máximo está vazio porque o usuário apagou o valor (não porque marcou "sem limite"). */
  isMaximoEmBranco(faixa: FaixaRegraAlcada): boolean {
    return faixa.valorMaximo === null && this.faixasMaximoEmBranco().has(faixa.id);
  }

  private marcarMaximoEmBranco(id: string, emBranco: boolean): void {
    this.faixasMaximoEmBranco.update((atual) => {
      if (atual.has(id) === emBranco) return atual;
      const novo = new Set(atual);
      if (emBranco) novo.add(id);
      else novo.delete(id);
      return novo;
    });
  }

  toggleSemLimite(index: number): void {
    const faixa = this.wizardFaixas()[index];
    if (!faixa) return;
    if (this.isMaximoEmBranco(faixa)) {
      // Campo apagado + checkbox marcado: vira "sem limite" de verdade
      this.marcarMaximoEmBranco(faixa.id, false);
      return;
    }
    if (faixa.valorMaximo === null) {
      const base = typeof faixa.valorMinimo === 'number' ? faixa.valorMinimo : 0;
      this.updateFaixa(index, { valorMaximo: base + 1000 });
    } else {
      this.updateFaixa(index, { valorMaximo: null });
    }
  }

  addFaixa(): void {
    this.wizardFaixas.update((list) => {
      // A faixa que era "sem limite" deixa de ser a última: recebe um teto para não invalidar
      const ajustada = list.map((f, i) =>
        i === list.length - 1 && f.valorMaximo === null
          ? { ...f, valorMaximo: (typeof f.valorMinimo === 'number' ? f.valorMinimo : 0) + 1000 }
          : f,
      );
      return [...ajustada, proximaFaixaRegra(ajustada, this.nextFaixaId())];
    });
  }

  removeFaixa(index: number): void {
    this.wizardFaixas.update((list) => list.filter((_, i) => i !== index));
  }

  faixaError(index: number, campo: ErroFaixaRegra['campo']): string | null {
    return (
      this.wizardFaixaErrors().find((e) => e.indice === index && e.campo === campo)?.mensagem ??
      null
    );
  }

  faixaErrors(index: number): string[] {
    return this.wizardFaixaErrors()
      .filter((e) => e.indice === index)
      .map((e) => e.mensagem);
  }

  saveRuleFromTemplate(): void {
    if (!this.canSaveWizard()) return;

    const modelo = this.selectedModelo();
    const categoria: RuleCategoryType = modelo?.categoria ?? 'OPERATIONAL';
    const meta = CATEGORY_META[categoria];
    const faixas = this.wizardFaixas().map((f) => ({ ...f }));
    const topo = faixas[faixas.length - 1];
    const centroCusto = this.wizardCostCenter().trim();

    const newRule: RuleListItem = {
      id: `rule-${Date.now()}`,
      name: this.wizardName().trim(),
      type: categoria,
      typeLabel: meta.label,
      typeIcon: meta.icon,
      typeVariant: meta.variant,
      propertyScope: centroCusto || 'Todos os Departamentos',
      isActive: this.modalActivateImmediately(),
      creationMethod: 'manual',
      ceilingAmount: this.wizardCeiling(),
      approverRole: rotuloPapelAprovador(topo?.papelAprovador ?? ''),
      quorum: this.wizardQuorum(),
      slaHours: this.wizardSlaHours() ?? 24,
      description: this.wizardDescription().trim(),
      ...(modelo ? { modeloId: modelo.id } : {}),
      centroCusto,
      faixas,
    };

    this.wizardSaving.set(true);
    this.wizardSaveError.set(null);
    this.limitsService.saveRuleCatalogEntry(newRule).subscribe({
      next: () => {
        this.wizardSaving.set(false);
        this.rulesList.update((list) => [newRule, ...list]);
        this.closeCreateModal();
        this.etapaGaleria.set('galeria');
        this.activeCatalogTab.set('rules');
        this.triggerToast(
          'Regra Criada a partir do Modelo',
          `A regra "${newRule.name}" foi salva com ${faixas.length} faixa(s) de alçada.`,
          'success',
        );
      },
      error: (erro: unknown) => {
        this.wizardSaving.set(false);
        this.wizardSaveError.set(mensagemDeErroDaApi(erro));
      },
    });
  }

  private nextFaixaId(): string {
    this.faixaSeq += 1;
    return `faixa-${this.faixaSeq}`;
  }

  closeCreateModal(): void {
    this.isCreateModalOpen.set(false);
  }

  selectModalMethod(method: CreationMethodType): void {
    this.modalCreationMethod.set(method);
  }

  selectModalScope(scope: 'global' | 'department'): void {
    this.modalScope.set(scope);
  }

  confirmCreateRule(): void {
    const name = this.modalRuleName().trim();
    if (!name) {
      this.modalErrorMessage.set('Por favor, informe o nome para esta regra.');
      return;
    }

    const method = this.modalCreationMethod();
    const scopeLabel =
      this.modalScope() === 'global' ? 'Todos os Departamentos' : 'Departamento Específico';

    // Cria a nova regra na lista
    const newRule: RuleListItem = {
      id: `rule-${Date.now()}`,
      name,
      type: method === 'prompt' ? 'GOVERNANCE' : method === 'document' ? 'AUDIT' : 'OPERATIONAL',
      typeLabel: method === 'prompt' ? 'Governança IA' : method === 'document' ? 'Documento' : 'Operacional',
      typeIcon: method === 'prompt' ? 'auto_awesome' : method === 'document' ? 'article' : 'tune',
      typeVariant: method === 'prompt' ? 'tournament' : method === 'document' ? 'neutral' : 'event',
      propertyScope: scopeLabel,
      isActive: this.modalActivateImmediately(),
      creationMethod: method,
      ceilingAmount: 50000,
      approverRole: 'Gerência / Diretoria',
      quorum: 'Quórum Duplo',
      slaHours: 24,
      description: `Regra criada via método ${method.toUpperCase()} com governança integrada.`,
    };

    this.rulesList.update((list) => [newRule, ...list]);
    this.limitsService.persistWorkflowsToBackend(this.rulesList());
    this.closeCreateModal();

    // Abre a aba de edição da regra conforme a opção selecionada!
    this.openEditorForRule(newRule);
    this.triggerToast(
      'Regra Criada com Sucesso',
      `A regra "${name}" foi criada. Configure agora os parâmetros na aba de edição.`,
      'success'
    );
  }

  openInFlowEditor(rule: RuleListItem): void {
    const existing = this.limitsService.getRuleById(rule.id);
    if (!existing) {
      this.limitsService.createRule({
        id: rule.id,
        title: rule.name,
        department: rule.propertyScope,
        locationOrCenter: rule.centroCusto || rule.propertyScope,
        ceilingAmount: rule.ceilingAmount || 20000,
        quorumLabel: rule.quorum || '1 Aprovador',
        slaHours: rule.slaHours || 24,
        status: rule.isActive ? 'ACTIVE' : 'DRAFT',
        statusLabel: rule.isActive ? 'Ativo' : 'Rascunho',
        modeloId: rule.modeloId,
        faixas: rule.faixas,
      });
    }
    this.router.navigate(['/alcadas/editor', rule.id]);
  }

  // =========================================================================
  // AÇÕES DE EDIÇÃO & ABAS
  // =========================================================================
  openEditorForRule(rule: RuleListItem): void {
    this.editingRule.set(rule);
    this.editingMode.set(rule.creationMethod);

    // Carrega valores no modo manual
    this.manualType.set(rule.type);
    this.manualAmount.set(rule.ceilingAmount || 30000);
    this.manualRole.set(rule.approverRole || 'GERENTE');
    this.manualQuorum.set(rule.quorum || 'Aprovador Único');
    this.manualSlaHours.set(rule.slaHours || 24);
    this.manualScope.set(rule.propertyScope);
    this.manualDescription.set(rule.description || '');

    // Carrega mensagens no modo chat se estiver vazio
    if (this.chatMessages().length <= 1) {
      this.chatMessages.set([
        {
          sender: 'assistant',
          text: `Você está editando a regra "${rule.name}". Como deseja ajustar as faixas de valor, aprovadores e prazos de resposta?`,
        },
      ]);
    }
  }

  closeEditor(): void {
    this.activeCatalogTab.set('rules');
    this.editingRule.set(null);
  }

  saveEditorChanges(): void {
    const current = this.editingRule();
    if (!current) return;

    const mode = this.editingMode();
    let updatedCeiling = current.ceilingAmount;
    let updatedRole = current.approverRole;
    let updatedDesc = current.description;

    if (mode === 'manual') {
      updatedCeiling = this.manualAmount();
      updatedRole = this.manualRole();
      updatedDesc = this.manualDescription();
    }

    this.rulesList.update((list) =>
      list.map((r) =>
        r.id === current.id
          ? {
              ...r,
              ceilingAmount: updatedCeiling,
              approverRole: updatedRole,
              description: updatedDesc,
            }
          : r
      )
    );
    this.limitsService.persistWorkflowsToBackend(this.rulesList());

    this.triggerToast(
      'Alterações Salvas',
      `A regra "${current.name}" foi atualizada com sucesso no catálogo corporativo.`,
      'success'
    );
    this.closeEditor();
  }

  // Toggle do switch na lista da Imagem 2
  toggleRuleActive(ruleId: string, event?: Event): void {
    if (event) {
      event.stopPropagation();
    }
    this.rulesList.update((list) =>
      list.map((r) => (r.id === ruleId ? { ...r, isActive: !r.isActive } : r))
    );
    const rule = this.rulesList().find((r) => r.id === ruleId);
    if (rule) {
      this.triggerToast(
        rule.isActive ? 'Regra Ativada' : 'Regra Desativada',
        `A regra "${rule.name}" está agora ${rule.isActive ? 'ativa em produção' : 'inativa'}.`,
        'info'
      );
    }
  }

  // Ações do chat por IA
  sendChatMessage(suggestion?: string): void {
    const text = (suggestion || this.chatPrompt()).trim();
    if (!text) return;

    this.chatMessages.update((msgs) => [...msgs, { sender: 'user', text }]);
    this.chatPrompt.set('');
    this.isAiThinking.set(true);

    setTimeout(() => {
      this.isAiThinking.set(false);
      this.chatMessages.update((msgs) => [
        ...msgs,
        {
          sender: 'assistant',
          text: `Analisei sua instrução de governança corporativa. Estruturei os seguintes parâmetros para a regra:
• Teto de Valor: R$ 45.000,00
• Quórum: Dupla Aprovação (Gerente da Unidade + Diretor)
• SLA Máximo: 24 Horas
• Regra SoD (Segregação de Funções): Ativada`,
          generatedRule: {
            ceilingAmount: 45000,
            approverRole: 'Gerente da Unidade + Diretor',
            quorum: 'Quórum Duplo',
            slaHours: 24,
          },
        },
      ]);
    }, 900);
  }

  // Upload simulado de documento
  simulateDocUpload(event: Event): void {
    const target = event.target as HTMLInputElement;
    if (target.files && target.files.length > 0) {
      const file = target.files[0];
      this.uploadedDocName.set(file.name);
      this.isDocProcessing();
    }
  }

  isDocProcessing(): void {
    this.isDocUploading.set(true);
    setTimeout(() => {
      this.isDocUploading.set(false);
      this.extractedClauses.set([
        {
          clause: 'Cláusula 4.1: Despesas de TI acima de R$ 20.000 exigem chancela do CTO.',
          ceiling: 20000,
          approver: 'CTO / Diretor de Tecnologia',
          sla: 12,
        },
        {
          clause: 'Cláusula 5.2: Despesas entre R$ 20.000 e R$ 80.000 requerem parecer do CFO.',
          ceiling: 80000,
          approver: 'CFO / Controladoria',
          sla: 24,
        },
      ]);
    }, 800);
  }

  // Barra flutuante de salvar/publicar (Imagem 2)
  revertChanges(): void {
    this.triggerToast('Alterações Descartadas', 'Os estados originais das regras foram restaurados.', 'info');
  }

  saveAsDraft(): void {
    this.triggerToast('Rascunho Salvo', 'As regras foram salvas como rascunho de trabalho.', 'info');
  }

  publishRules(): void {
    this.limitsService.persistWorkflowsToBackend(this.rulesList());
    this.triggerToast(
      'Políticas Publicadas no Firestore',
      'Todas as regras ativas foram sincronizadas com o backend e motor de alçadas.',
      'success'
    );
  }

  // Navegação
  goBack(): void {
    this.router.navigate(['/alcadas/minhas-alcadas']);
  }

  goToEditor(): void {
    this.router.navigate(['/alcadas/novo']);
  }

  private triggerToast(
    title: string,
    message: string,
    type: 'success' | 'info' | 'warning'
  ): void {
    this.toast.set({ title, message, type });
    setTimeout(() => {
      this.toast.set(null);
    }, 4500);
  }
}
