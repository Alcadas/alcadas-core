import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { Component, computed, inject, LOCALE_ID, signal } from '@angular/core';
import { CommonModule, formatCurrency, getCurrencySymbol } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { FilterBarComponent } from '../../shared/components/filter-bar/filter-bar.component';
import {
  RequestBarChartComponent,
  RequestChartDataPoint,
} from './components/request-bar-chart/request-bar-chart.component';
import { RequestsService } from '../requests/services/requests.service';
import { SettingsService } from '../settings/services/settings.service';
import { LimitsService } from '../limits/services/limits.service';
import { PainelSolicitanteComponent } from './components/painel-solicitante/painel-solicitante.component';
import { montarPainel } from './components/painel-solicitante/painel-solicitante';

export interface QuickActionCard {
  id: string;
  title: string;
  description: string;
  icon: string;
  tag?: string;
  tagColor?: string;
}

export interface BudgetSegment {
  name: string;
  valueFormatted: string;
  value: number;
  percentage: number;
  color: string;
  departmentCode: string;
}

export interface ApprovalRequest {
  id: string;
  code: string;
  description: string;
  category: string;
  department: string;
  deptCode: string;
  author: string;
  value: number;
  valueFormatted: string;
  requiredTier: string;
  status: 'PENDENTE' | 'APROVADA' | 'EM_AJUSTE';
  date: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule, FormsModule, PageHeaderComponent, RequestBarChartComponent,
    PainelSolicitanteComponent, StatusBadgeComponent, FilterBarComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  protected readonly authService = inject(AuthService);
  protected readonly requestsService = inject(RequestsService);
  protected readonly settingsService = inject(SettingsService);
  protected readonly limitsService = inject(LimitsService);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);

  readonly welcomeDisplayName = computed(() => {
    const profileName = this.settingsService.userProfile().displayName?.trim();
    const authName =
      typeof this.authService.currentUser === 'function'
        ? this.authService.currentUser()?.name?.trim()
        : undefined;
    return profileName || authName || 'Gestor';
  });

  // Os atalhos do banner só aparecem para quem pode abrir o destino; antes o guard de rota
  // devolvia o usuário ao dashboard sem aviso (#167, ADR-007).
  readonly insightsView = signal<'chart' | 'usage'>('chart');

  readonly podeVerAprovacoes = computed(() =>
    this.settingsService.canCurrentUserAccessUrl('/aprovacoes'),
  );
  readonly podeCriarSolicitacao = computed(() =>
    this.settingsService.canCurrentUserAccessUrl('/solicitacoes'),
  );

  /** Quem só solicita (não aprova) vê o painel dos próprios pedidos, sem gestão (#200). */
  readonly mostrarPainelDoSolicitante = computed(
    () => this.podeCriarSolicitacao() && !this.podeVerAprovacoes(),
  );

  readonly podeVerFluxos = computed(() =>
    this.settingsService.canCurrentUserAccessUrl('/alcadas/minhas-alcadas'),
  );

  /**
   * Os pedidos da própria pessoa: o `GET /solicitacoes` devolve todos os do tenant, então o
   * banner de quem só solicita não pode contar pelos indicadores gerais (#200).
   */
  readonly meusPedidos = computed(() => {
    const usuario =
      typeof this.authService.currentUser === 'function' ? this.authService.currentUser() : null;
    const painel = montarPainel(this.requestsService.requests(), usuario?.id);
    return { ajustes: painel.precisaDeVoce.length, pendentes: painel.emAnalise.length };
  });

  readonly welcomeSubtitle = computed(() => {
    const stats = this.requestsService.stats();
    if (this.podeVerAprovacoes()) {
      if (stats.pendentes > 0) {
        const pedido = stats.pendentes === 1 ? 'solicitação aguardando aprovação' : 'solicitações aguardando aprovação';
        const ajuste = stats.ajustes > 0 ? ` e ${stats.ajustes} em ajuste.` : '.';
        return `Você tem ${stats.pendentes} ${pedido} no momento${ajuste}`;
      }
      return 'Todas as solicitações da fila estão em dia. Nenhuma pendência aguardando deliberação agora.';
    }

    const meus = this.meusPedidos();
    if (meus.ajustes > 0) {
      const ped = meus.ajustes === 1 ? 'pedido precisa' : 'pedidos precisam';
      return `${meus.ajustes} ${ped} de ajuste seu para voltar para análise.`;
    }
    if (meus.pendentes > 0) {
      return meus.pendentes === 1
        ? 'Você acompanha 1 pedido em análise no momento.'
        : `Você acompanha ${meus.pendentes} pedidos em análise no momento.`;
    }
    return 'Tudo em dia! Você pode enviar uma nova solicitação quando precisar.';
  });

  goToNewRequest(): void {
    void this.router.navigate(['/solicitacoes'], { queryParams: { nova: 'true' } });
  }

  goToApprovals(): void {
    void this.router.navigate(['/aprovacoes']);
  }

  goToRequests(status?: 'PENDENTE' | 'EM_AJUSTE' | 'APROVADA'): void {
    void this.router.navigate(['/solicitacoes'], status ? { queryParams: { status } } : undefined);
  }

  goToPendingFromKpi(): void {
    if (this.podeVerAprovacoes()) {
      this.goToApprovals();
    } else if (this.podeCriarSolicitacao()) {
      this.goToRequests('PENDENTE');
    }
  }

  goToGovernanceFromKpi(): void {
    if (this.podeVerFluxos()) {
      void this.router.navigate(['/alcadas/minhas-alcadas']);
    }
  }

  // Dados para o Gráfico Shadcn de Valores por Solicitação sincronizado com o Backend/Firestore
  readonly chartRequests = computed<RequestChartDataPoint[]>(() => {
    const reqs = this.requestsService.requests();
    if (reqs.length === 0) return [];
    return reqs.slice(0, 8).map((r) => ({
      id: r.id,
      code: r.codigo.replace('#', ''),
      title: r.titulo || r.descricao,
      department: r.centroCustoNome || r.departamento,
      deptCode: (r.departamento || r.centroCustoNome || 'GER').slice(0, 3).toUpperCase(),
      value: r.valor,
      requester: r.solicitante.nome,
      date: r.dataCriacao.slice(0, 10),
    }));
  });

  // Estado de Carregamento dos Dados do Dashboard
  readonly isLoading = signal(false);

  readonly selectedPeriod = signal<'dia' | 'semana' | 'mes'>('mes');
  readonly selectedTab = signal<'pendentes' | 'todas' | 'aprovadas'>('pendentes');
  readonly searchQuery = signal('');
  readonly recentSearch = signal('');

  readonly pendingForSignature = computed(() =>
    this.requestsService.requests().filter((r) => r.status === 'PENDENTE'),
  );

  readonly recentRequests = computed(() => {
    const q = this.recentSearch().trim().toLowerCase();
    const list = [...this.requestsService.requests()].sort(
      (a, b) => Date.parse(b.dataCriacao) - Date.parse(a.dataCriacao),
    );
    const filtered = q
      ? list.filter(
          (r) =>
            r.codigo.toLowerCase().includes(q) ||
            r.titulo.toLowerCase().includes(q) ||
            r.solicitante.nome.toLowerCase().includes(q) ||
            r.categoriaLabel.toLowerCase().includes(q),
        )
      : list;
    return filtered.slice(0, 6);
  });

  readonly approvalRate = computed(() => {
    const stats = this.requestsService.stats();
    const decided = stats.aprovadas + stats.rejeitadas;
    return decided > 0 ? Math.round((stats.aprovadas / decided) * 100) : 100;
  });

  readonly categoryBreakdown = computed(() => {
    const reqs = this.requestsService.requests().filter((r) => r.status !== 'REJEITADA');
    const totalVal = reqs.reduce((acc, r) => acc + r.valor, 0) || 1;
    const mapa = new Map<string, { label: string; valor: number; count: number; color: string }>();
    for (const r of reqs) {
      const atual = mapa.get(r.categoria) ?? {
        label: r.categoriaLabel,
        valor: 0,
        count: 0,
        color: r.categoriaColor || '#644EF3',
      };
      atual.valor += r.valor;
      atual.count += 1;
      mapa.set(r.categoria, atual);
    }
    return Array.from(mapa.values())
      .map((item) => ({
        ...item,
        pct: Math.round((item.valor / totalVal) * 100),
      }))
      .sort((a, b) => b.valor - a.valor);
  });

  openRequestTarget(id: string): void {
    if (this.podeVerAprovacoes()) {
      void this.router.navigate(['/aprovacoes'], { queryParams: { status: 'PENDENTE' } });
    } else {
      void this.router.navigate(['/solicitacoes'], { queryParams: { abrir: id } });
    }
  }

  readonly quickCards = computed<QuickActionCard[]>(() => {
    const stats = this.requestsService.stats();
    const flowsCount = this.limitsService.filteredRules().length;
    const depts = this.settingsService.organization().departments;
    const maxDeptCeiling = depts.reduce((max, d) => (d.monthlyBudget > max ? d.monthlyBudget : max), 50000);
    const compactCeiling = this.formatarMoeda(maxDeptCeiling / 1000, '1.0-0');

    return [
      {
        id: 'aprovacoes',
        title: 'Aprovações Pendentes',
        description: `${stats.pendentes} pedido(s) exigem assinatura para liberação de empenho na organização.`,
        icon: 'check-circle',
        tag: `${stats.pendentes} Pendente(s)`,
        tagColor: stats.pendentes > 0 ? '#dc2626' : '#10B981',
      },
      {
        id: 'tetos',
        title: 'Fluxos & Alçadas',
        description: `${flowsCount} esteiras ativas sincronizadas com os departamentos da empresa.`,
        icon: 'shield',
        tag: `Até ${compactCeiling}k`,
        tagColor: '#644EF3',
      },
      {
        id: 'riscos',
        title: 'Prevenção de Fraudes',
        description: 'Motor anti-fracionamento monitorando janela móvel de 30 dias no Firestore.',
        icon: 'radar',
        tag: `${stats.rejeitadas} Bloqueio(s)`,
        tagColor: '#10B981',
      },
      {
        id: 'auditoria',
        title: 'Trilha Criptográfica',
        description: 'Trilha de auditoria protegida com registros encadeados por solicitação.',
        icon: 'hash',
        tag: `${stats.total} Elo(s)`,
        tagColor: '#059669',
      },
    ];
  });

  readonly totalBudget = computed(() => {
    const depts = this.settingsService.organization().departments;
    const sum = depts.reduce((acc, d) => acc + (d.monthlyBudget || 0), 0);
    return sum > 0 ? sum : 600000;
  });

  readonly usedBudget = computed(() => {
    const reqs = this.requestsService.requests();
    const sum = reqs
      .filter((r) => r.status !== 'REJEITADA')
      .reduce((acc, r) => acc + r.valor, 0);
    return sum;
  });

  readonly budgetPercentage = computed(() => {
    const total = this.totalBudget();
    if (!total) return 0;
    return Math.min(100, Number(((this.usedBudget() / total) * 100).toFixed(1)));
  });

  readonly budgetSegments = computed<BudgetSegment[]>(() => {
    const depts = this.settingsService.organization().departments;
    const reqs = this.requestsService
      .requests()
      .filter((r) => r.status !== 'REJEITADA');
    const colors = ['#644EF3', '#8B5CF6', '#10B981', '#F59E0B', '#EC4899', '#0EA5E9'];
    const totalUsed = this.usedBudget() || 1;

    return depts.map((dept, index) => {
      const deptReqs = reqs.filter(
        (r) =>
          r.centroCustoId === dept.id ||
          r.centroCustoNome.toLowerCase().includes(dept.name.toLowerCase()) ||
          r.departamento.toLowerCase().includes(dept.name.toLowerCase())
      );
      const val = deptReqs.reduce((acc, r) => acc + r.valor, 0);
      const pct = Number(((val / totalUsed) * 100).toFixed(1));
      return {
        name: dept.name,
        valueFormatted: this.formatarMoeda(val, '1.0-0'),
        value: val,
        percentage: pct > 0 ? pct : Number((100 / Math.max(depts.length, 1)).toFixed(1)),
        color: colors[index % colors.length],
        departmentCode: dept.code,
      };
    });
  });

  readonly requests = computed<ApprovalRequest[]>(() => {
    return this.requestsService.requests().map((r) => ({
      id: r.id,
      code: r.codigo,
      description: r.titulo || r.descricao,
      category: r.categoriaLabel,
      department: r.centroCustoNome || r.departamento,
      deptCode: (r.departamento || r.centroCustoNome || 'GER').slice(0, 3).toUpperCase(),
      author: r.solicitante.nome,
      value: r.valor,
      valueFormatted: this.formatarMoeda(r.valor, '1.2-2'),
      requiredTier: r.fluxoDestinado.nome,
      status:
        r.status === 'APROVADA'
          ? ('APROVADA' as const)
          : r.status === 'PENDENTE'
          ? ('PENDENTE' as const)
          : ('EM_AJUSTE' as const),
      date: r.dataCriacao.slice(0, 10),
    }));
  });

  private formatarMoeda(valor: number, digitos: string): string {
    const simbolo = getCurrencySymbol('BRL', 'wide', this.locale);
    return formatCurrency(valor, this.locale, simbolo, 'BRL', digitos);
  }

  readonly filteredRequests = computed(() => {
    const tab = this.selectedTab();
    const query = this.searchQuery().toLowerCase().trim();

    return this.requests().filter((req) => {
      const matchTab =
        tab === 'todas'
          ? true
          : tab === 'pendentes'
          ? req.status === 'PENDENTE'
          : req.status === 'APROVADA';

      const matchQuery =
        !query ||
        req.description.toLowerCase().includes(query) ||
        req.code.toLowerCase().includes(query) ||
        req.department.toLowerCase().includes(query);

      return matchTab && matchQuery;
    });
  });

  approveRequest(req: ApprovalRequest, event: Event): void {
    event.stopPropagation();
    this.requestsService.approveRequest(
      req.id,
      undefined,
      'Aprovado via Dashboard',
      this.authService.currentUser()?.name || 'Aprovador',
    );
  }

  setPeriod(period: 'dia' | 'semana' | 'mes'): void {
    this.selectedPeriod.set(period);
  }

  setTab(tab: 'pendentes' | 'todas' | 'aprovadas'): void {
    this.selectedTab.set(tab);
  }

  constructor() {
    this.settingsService.carregarOuSincronizarTenantsComBackend();
    this.requestsService.ensureLoaded();
    this.limitsService.loadFromBackend();
  }
}
