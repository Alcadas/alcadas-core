import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { eloDaApi, solicitacaoDaApi } from '../../core/testing/api-fixtures';
import { ApprovalsComponent } from './approvals.component';
import { RequestsService } from '../requests/services/requests.service';
import { AuthService } from '../../core/auth/auth.service';
import { SettingsService } from '../settings/services/settings.service';
import { paraRequestItem } from '../requests/requests.mapper';

describe('ApprovalsComponent', () => {
  let component: ApprovalsComponent;
  let fixture: ComponentFixture<ApprovalsComponent>;
  let requestsService: RequestsService;
  const currentUser = signal<ReturnType<AuthService['currentUser']>>(null);
  const director = {
    id: 'usr-diretor-teste',
    email: 'diretor@example.test',
    name: 'Diretor de Teste',
    role: 'DIRETOR',
  } as const;

  beforeEach(async () => {
    localStorage.clear();
    currentUser.set(director);
    await TestBed.configureTestingModule({
      imports: [ApprovalsComponent],
      providers: [RequestsService, provideRouter([])],
    }).compileComponents();

    jest.spyOn(TestBed.inject(AuthService), 'currentUser').mockImplementation(() => currentUser());
    jest.spyOn(TestBed.inject(SettingsService), 'canCurrentUserAccessUrl')
      .mockImplementation(() => currentUser()?.role === 'DIRETOR');
    fixture = TestBed.createComponent(ApprovalsComponent);
    component = fixture.componentInstance;
    requestsService = TestBed.inject(RequestsService);
    requestsService.seedForTesting();
    jest.spyOn(requestsService, 'loadState').mockReturnValue('pronto');
    jest.spyOn(requestsService, 'startPolling').mockImplementation(() => undefined);
    jest.spyOn(requestsService, 'stopPolling').mockImplementation(() => undefined);
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should compute initial counts and the pending list', () => {
    expect(component.pendingCount()).toBeGreaterThan(0);
    expect(component.pendingTotalValue()).toBeGreaterThan(0);
    expect(component.departments().length).toBeGreaterThan(0);
    expect(component.filteredRequests().length).toBeGreaterThan(0);
  });

  it('CA-13 oferece as abas Pendentes e Histórico', () => {
    expect(component.headerTabs().map(({ id, label }) => [id, label])).toEqual([
      ['pendentes', 'Pendentes'],
      ['historico', 'Histórico'],
    ]);
  });

  it('CA-51.2 carrega a justificativa, o autor e a data da trilha na etapa de ajuste do Histórico', async () => {
    const pedido = paraRequestItem(solicitacaoDaApi({ status: 'EM_AJUSTE' }), { centrosDeCusto: [], tetos: [] });
    const ajuste = eloDaApi({
      sequencia: 2,
      tipoEvento: 'PEDIDO_AJUSTE',
      authorId: 'diretor-teste',
      timestampUtc: '2026-10-27T14:30:00.000Z',
      payload: { motivo: 'Anexar a cotação revisada' },
    });
    jest.spyOn(requestsService, 'loadRawTrail').mockReturnValue(of([eloDaApi({}), ajuste]));

    component.setTab('historico');
    component.openDetailDrawer(pedido);
    fixture.detectChanges();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const logs = element.querySelector('[data-testid="detalhe-historico"] [data-testid="timeline-step-logs"]');
    expect(logs?.textContent).toContain('Anexar a cotação revisada');
    expect(logs?.textContent).toContain(ajuste.authorId);
    expect(logs?.querySelector('time')?.getAttribute('datetime')).toBe(ajuste.timestampUtc);
    const dataLocal = new Intl.DateTimeFormat('pt-BR', {
      dateStyle: 'short', timeStyle: 'short',
    }).format(new Date(ajuste.timestampUtc));
    expect(logs?.querySelector('time')?.textContent?.trim()).toBe(dataLocal);
  });

  it('CA-13 filtra o Histórico para exibir as solicitações já deliberadas', () => {
    component.setTab('historico');

    const historico = requestsService.requests().filter(({ status }) =>
      ['EM_AJUSTE', 'APROVADA', 'REJEITADA'].includes(status),
    );
    expect(historico.length).toBeGreaterThan(0);
    expect(component.filteredRequests().map(({ id }) => id).sort())
      .toEqual(historico.map(({ id }) => id).sort());
  });

  it('CA-13 renderiza os sete itens de detalhe na ordem de Solicitações', async () => {
    const request = component.filteredRequests()[0];
    component.openDetailDrawer(request);
    fixture.detectChanges();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const items = element.querySelectorAll('[data-testid="detalhe-solicitacao"] [data-testid^="detalhe-"]');
    expect(Array.from(items, (item) => item.getAttribute('data-testid'))).toEqual([
      'detalhe-titulo',
      'detalhe-solicitante',
      'detalhe-valor',
      'detalhe-categoria',
      'detalhe-fluxo',
      'detalhe-historico',
      'detalhe-link-auditoria',
    ]);
    expect(element.querySelector('[data-testid="progresso-aprovacao"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="detalhe-historico"] [data-testid="timeline"]')).not.toBeNull();
  });

  it('CA-13 exibe as três ações depois do link de auditoria em Pendentes para quem tem alçada', async () => {
    const request = component.filteredRequests()[0];
    component.openDetailDrawer(request);
    fixture.detectChanges();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const items = element.querySelectorAll(
      '[data-testid="detalhe-solicitacao"] :is([data-testid="detalhe-link-auditoria"], [data-testid^="acao-"])',
    );
    const [linkId, ...actionIds] = Array.from(items, (item) => item.getAttribute('data-testid'));
    expect(linkId).toBe('detalhe-link-auditoria');
    expect(actionIds.sort()).toEqual(['acao-ajuste', 'acao-aprovar', 'acao-rejeitar']);
  });

  it.each(['DIRETOR', 'SOLICITANTE'] as const)(
    'CA-13 abre o Histórico sem ações de decisão para %s',
    async (role) => {
      const request = requestsService.requests().find(({ status }) => status === 'APROVADA')!;
      currentUser.set({ ...director, role });
      component.setTab('historico');
      component.openDetailDrawer(request);
      fixture.detectChanges();
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      const drawer = element.querySelector('[data-testid="detalhe-solicitacao"]');
      expect(drawer?.querySelector('[data-testid="detalhe-titulo"]')?.textContent?.trim()).toBe(request.titulo);
      expect(drawer?.querySelectorAll('[data-testid^="acao-"]')).toHaveLength(0);
    },
  );

  it('CA-13 não exibe ações em Pendentes para o SOLICITANTE', async () => {
    const request = component.filteredRequests()[0];
    currentUser.set({ ...director, role: 'SOLICITANTE' });
    component.openDetailDrawer(request);
    fixture.detectChanges();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const drawer = element.querySelector('[data-testid="detalhe-solicitacao"]');
    expect(drawer?.querySelector('[data-testid="detalhe-titulo"]')?.textContent?.trim()).toBe(request.titulo);
    expect(drawer?.querySelectorAll('[data-testid^="acao-"]')).toHaveLength(0);
    expect(drawer?.querySelector('[data-testid="detalhe-link-auditoria"]')).toBeNull();
  });

  it('should filter by search query', () => {
    component.setSearchQuery('Figma');
    expect(component.filteredRequests().length).toBeGreaterThanOrEqual(1);
    expect(component.filteredRequests()[0].titulo).toContain('Figma');
    expect(component.hasActiveFilters()).toBe(true);

    component.clearFilters();
    expect(component.hasActiveFilters()).toBe(false);
    expect(component.searchQuery()).toBe('');
  });

  it('não exibe opção órfã de ordenação por prioridade nem placeholder em inglês', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('#sortBySelect option[value="prioridade"]')).toBeNull();
    expect(el.textContent).not.toContain('Maior Prioridade');
  });

  it('should filter by department, category, cost center, and priority', () => {
    component.setDepartmentFilter('TI & Engenharia');
    expect(component.selectedDepartment()).toBe('TI & Engenharia');
    component.filteredRequests().forEach((r) => {
      expect(r.departamento).toBe('TI & Engenharia');
    });

    component.setCategoryFilter('EQUIPAMENTOS');
    expect(component.selectedCategory()).toBe('EQUIPAMENTOS');
    component.filteredRequests().forEach((r) => {
      expect(r.categoria).toBe('EQUIPAMENTOS');
    });

    component.setCostCenterFilter('cc-ti');
    expect(component.selectedCostCenter()).toBe('cc-ti');

    component.setPriorityFilter('ALTA');
    expect(component.selectedPriority()).toBe('ALTA');
    component.filteredRequests().forEach((r) => {
      expect(r.prioridade).toBe('ALTA');
    });
  });

  it('should sort requests by value and priority', () => {
    component.setSortBy('maior_valor');
    const sortedDesc = component.filteredRequests();
    for (let i = 0; i < sortedDesc.length - 1; i++) {
      expect(sortedDesc[i].valor).toBeGreaterThanOrEqual(sortedDesc[i + 1].valor);
    }

    component.setSortBy('menor_valor');
    const sortedAsc = component.filteredRequests();
    for (let i = 0; i < sortedAsc.length - 1; i++) {
      expect(sortedAsc[i].valor).toBeLessThanOrEqual(sortedAsc[i + 1].valor);
    }

    component.setSortBy('prioridade');
    expect(component.filteredRequests().length).toBeGreaterThan(0);
  });

  it('should handle pagination', () => {
    component.setPageSize(1);
    expect(component.pageSize()).toBe(1);
    expect(component.totalPages()).toBeGreaterThanOrEqual(2);

    component.setPage(2);
    expect(component.currentPage()).toBe(2);

    // Ignora páginas inválidas
    component.setPage(-1);
    expect(component.currentPage()).toBe(2);
  });

  it('should toggle KPI display', () => {
    expect(component.showKpis()).toBe(true);
    component.toggleKpis();
    expect(component.showKpis()).toBe(false);
    component.toggleKpis();
    expect(component.showKpis()).toBe(true);
  });

  it('should handle item selection and batch selection', () => {
    const list = component.paginatedRequests();
    if (list.length > 0) {
      component.toggleSelect(list[0].id);
      expect(component.selectedIds().has(list[0].id)).toBe(true);

      component.toggleSelectAll();
      expect(component.selectedIds().size).toBe(list.length);

      component.clearSelection();
      expect(component.selectedIds().size).toBe(0);
    }
  });

  it('should open and confirm digital signature modal', () => {
    const pendingReq = requestsService.requests().find((r) => r.status === 'PENDENTE');
    expect(pendingReq).toBeDefined();
    if (pendingReq) {
      component.openSignModal(pendingReq);
      expect(component.isSignModalOpen()).toBe(true);
      expect(component.signingRequest()?.id).toBe(pendingReq.id);

      component.onSignatureConfirmed({
        signatureDataUrl: 'data:image/png;base64,mock',
        comentario: 'Aprovado em teste',
      });

      expect(component.isSignModalOpen()).toBe(false);
      const updatedReq = requestsService.getRequestById(pendingReq.id);
      expect(updatedReq).toBeDefined();
    }
  });

  it('should handle batch approval via digital signature', () => {
    const pendingReqs = requestsService.requests().filter((r) => r.status === 'PENDENTE');
    if (pendingReqs.length >= 2) {
      component.toggleSelect(pendingReqs[0].id);
      component.toggleSelect(pendingReqs[1].id);

      component.openBatchSignModal();
      expect(component.isSignModalOpen()).toBe(true);
      expect(component.isBatchSignMode()).toBe(true);

      component.onSignatureConfirmed({
        signatureDataUrl: 'data:image/png;base64,mock',
        comentario: 'Aprovação em lote test',
      });

      expect(component.isSignModalOpen()).toBe(false);
      expect(component.selectedIds().size).toBe(0);
    }
  });

  it('não solicita ajuste com motivo composto só de espaços', () => {
    const request = requestsService.requests().find((item) => item.status === 'PENDENTE')!;
    const adjust = jest.spyOn(requestsService, 'requestAdjustment');
    component.openAdjustmentModal(request);
    component.adjustmentReason.set('           ');
    component.confirmAdjustment();
    expect(adjust).not.toHaveBeenCalled();
    expect(component.adjustingRequest()?.id).toBe(request.id);
  });

  it('should open and confirm adjustment request modal', () => {
    const pendingReq = requestsService.requests().find((r) => r.status === 'PENDENTE');
    if (pendingReq) {
      component.openAdjustmentModal(pendingReq);
      expect(component.adjustingRequest()?.id).toBe(pendingReq.id);

      component.adjustmentReason.set('Favor enviar 3 orçamentos');
      component.confirmAdjustment();

      expect(component.adjustingRequest()).toBeNull();
      const updated = requestsService.getRequestById(pendingReq.id);
      expect(updated?.status).toBe('EM_AJUSTE');
    }
  });

  it('should open and confirm rejection modal', () => {
    const pendingReq = requestsService.requests().find((r) => r.status === 'PENDENTE');
    if (pendingReq) {
      component.openRejectModal(pendingReq);
      expect(component.rejectingRequest()?.id).toBe(pendingReq.id);

      component.rejectionReason.set('Orçamento estourado');
      component.confirmRejection();

      expect(component.rejectingRequest()).toBeNull();
      const updated = requestsService.getRequestById(pendingReq.id);
      expect(updated?.status).toBe('REJEITADA');
    }
  });

  it('should open and close detail drawer', () => {
    const req = requestsService.requests()[0];
    component.openDetailDrawer(req);
    expect(component.isDetailDrawerOpen()).toBe(true);
    expect(component.selectedRequest()?.id).toBe(req.id);

    component.closeDetailDrawer();
    expect(component.isDetailDrawerOpen()).toBe(false);
  });


  describe('Isolamento de Departamento (Cenário 2)', () => {
    it('deve filtrar e exibir apenas solicitações do próprio departamento para aprovador setorial', () => {
      currentUser.set({
        id: 'usr-gestor-rh',
        email: 'gestor.rh@startop.com.br',
        name: 'Gestor de RH',
        role: 'APROVADOR_N1',
        departmentId: 'dep-rh',
        departmentName: 'Recursos Humanos',
        costCenterId: 'CC-RH-01',
      });

      // Adiciona uma solicitação de outro colaborador do RH (para respeitar SoD)
      const novaReq = requestsService.createRequest({
        titulo: 'Treinamento de Liderança RH',
        categoria: 'SERVICOS_TERCEIROS',
        centroCustoId: 'CC-RH-01',
        valor: 800,
        justificativa: 'Treinamento obrigatório para novos líderes de setor.',
      });
      // Simula que a solicitação foi criada por outro colaborador da equipe
      (requestsService as unknown as { _requests: { update: (fn: (l: unknown[]) => unknown[]) => void } })[
        '_requests'
      ].update((lista) =>
        lista.map((item) =>
          (item as { id: string }).id === novaReq.id
            ? {
                ...(item as Record<string, unknown>),
                departamento: 'Recursos Humanos',
                solicitante: { id: 'usr-colaborador-rh', nome: 'Ana Paula (Analista RH)', cargo: 'Analista' },
              }
            : item,
        ),
      );

      const elegiveis = component.approvalEligibleRequests();
      // Solicitações de TI & Engenharia devem ter sido excluídas para o gestor de RH
      expect(elegiveis.some((r) => r.departamento === 'TI & Engenharia')).toBe(false);
      // Solicitação de RH deve estar presente
      expect(
        elegiveis.some((r) => r.centroCustoId === 'CC-RH-01' || r.departamento === 'Recursos Humanos'),
      ).toBe(true);
    });

    it('DIRETOR_CFO deve visualizar solicitações de todos os departamentos (escopo corporativo)', () => {
      currentUser.set({
        id: 'usr-cfo',
        email: 'cfo@startop.com.br',
        name: 'Diretor Financeiro',
        role: 'DIRETOR_CFO',
      });

      const elegiveis = component.approvalEligibleRequests();
      expect(elegiveis.length).toBeGreaterThan(0);
      expect(elegiveis.some((r) => r.departamento === 'TI & Engenharia')).toBe(true);
    });

    it('DIRETOR deve visualizar solicitações de todos os departamentos e deliberar sobre pendências', () => {
      currentUser.set({
        id: 'usr-diretor',
        email: 'diretor@startop.com.br',
        name: 'Mariana Diretora',
        role: 'DIRETOR',
      });

      const elegiveis = component.approvalEligibleRequests();
      expect(elegiveis.length).toBeGreaterThan(0);
      expect(elegiveis.some((r) => r.departamento === 'TI & Engenharia')).toBe(true);

      const pendentes = component.pendingCount();
      expect(pendentes).toBeGreaterThan(0);
    });

  });

  describe('Polling Inteligente & Notificações na Esteira de Aprovação', () => {
    it('inicia o polling ao carregar a tela e encerra no ngOnDestroy', () => {
      const startSpy = jest.spyOn(requestsService, 'startPolling');
      const stopSpy = jest.spyOn(requestsService, 'stopPolling');

      expect(startSpy).toHaveBeenCalledWith(8000);

      fixture.destroy();
      expect(stopSpy).toHaveBeenCalled();
    });

    it('exibe notificação toast quando uma nova demanda pendente ingressa na esteira', () => {
      // Emite evento simulando chegada de nova demanda via polling
      (requestsService as unknown as { _statusEvents: { next: (val: unknown) => void } })[
        '_statusEvents'
      ].next({
        type: 'NOVA',
        request: {
          id: 'sol-nova-099',
          codigo: '#SOL-099',
          status: 'PENDENTE',
          titulo: 'Servidor Dedicado',
        },
      });

      expect(component.toast()).toMatchObject({
        title: 'Nova Demanda',
        type: 'info',
      });
      expect(component.toast()?.message).toContain('#SOL-099');
    });
  });

  it('RNF08 diferencia carregamento, erro e fila vazia, com opção de repetir a carga', () => {
    const state = jest.spyOn(requestsService, 'loadState').mockReturnValue('carregando');
    const reload = jest.spyOn(requestsService, 'load').mockImplementation(() => undefined);
    const host: HTMLElement = fixture.nativeElement;

    fixture.detectChanges();
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Carregando');
    expect(host.querySelector('[data-testid="table-empty"]')).toBeNull();

    state.mockReturnValue('erro');
    const errFixture = TestBed.createComponent(ApprovalsComponent);
    errFixture.detectChanges();
    const retry = (errFixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[role="alert"] button');
    expect(retry?.textContent).toContain('Tentar novamente');
    retry?.click();
    expect(reload).toHaveBeenCalledTimes(1);

    state.mockReturnValue('pronto');
    const emptyFixture = TestBed.createComponent(ApprovalsComponent);
    emptyFixture.componentInstance.setSearchQuery('solicitação inexistente para o teste');
    emptyFixture.detectChanges();
    expect((emptyFixture.nativeElement as HTMLElement).querySelector('[data-testid="table-empty"]')?.textContent).toContain('Nenhuma pendência');
  });

  it('CA-4 abre Pendentes em tabela e mantém o Histórico em tabela', async () => {
    await fixture.whenStable();
    fixture.detectChanges();
    const host: HTMLElement = fixture.nativeElement;
    const pending = host.querySelector('[data-testid="aba-pendentes"]');
    const history = host.querySelector<HTMLButtonElement>('[data-testid="aba-historico"]');

    expect(pending?.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('app-table [data-testid="table-row"]')).not.toBeNull();
    expect(host.querySelector('.kanban-board')).toBeNull();

    history?.click();
    fixture.detectChanges();
    expect(history?.getAttribute('aria-selected')).toBe('true');
    expect(host.querySelector('app-table [data-testid="table"]')).not.toBeNull();
  });
});
