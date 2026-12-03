import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { SolicitacaoResponseDto } from '@alcadas-core/models';
import { AuthUser } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { APP_CONFIG } from '../../core/config/app-config';
import { eloDaApi, solicitacaoDaApi, tetoDaApi } from '../../core/testing/api-fixtures';
import { CONFIG_DE_TESTE } from '../../core/testing/test-config';
import { RequestsComponent } from './requests.component';
import { RequestItem } from './requests.models';
import { RequestsService } from './services/requests.service';

const URL_LISTA = '/api/solicitacoes?page=1&limit=50';

describe('RequestsComponent', () => {
  let fixture: ComponentFixture<RequestsComponent>;
  let component: RequestsComponent;
  let http: HttpTestingController;
  let usuario: AuthUser;

  const solicitacoes: SolicitacaoResponseDto[] = [
    solicitacaoDaApi({ id: 'sol-001', solicitanteId: 'ana', valor: 3200 }),
    solicitacaoDaApi({ id: 'sol-002', solicitanteId: 'carlos', status: 'APROVADA', versao: 2, valor: 900 }),
    solicitacaoDaApi({ id: 'sol-003', solicitanteId: 'ana', status: 'EM_AJUSTE', categoria: 'EQUIPAMENTOS', justificativa: 'Notebook novo' }),
  ];

  function texto(): string {
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  }

  function iniciar(): void {
    fixture = TestBed.createComponent(RequestsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  function responderCarga(lista = solicitacoes): void {
    http.expectOne(URL_LISTA).flush(lista);
    http
      .expectOne('/api/centros-custo')
      .flush([{ id: 'cc-clinica-centro', tenantId: 'startop', code: 'CC-CENTRO', name: 'Clínica Centro', isActive: true, createdAt: '', updatedAt: '' }]);
    http.expectOne('/api/alcadas/tetos').flush([tetoDaApi('N1', 1000), tetoDaApi('N2', 5000), tetoDaApi('N3', null)]);
    fixture.detectChanges();
  }

  beforeEach(async () => {
    usuario = { id: 'carlos', email: 'gerente@startop.test', role: 'APROVADOR_N2', tenantId: 'startop' };
    await TestBed.configureTestingModule({
      imports: [RequestsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: CONFIG_DE_TESTE },
        { provide: AuthService, useValue: { currentUser: () => usuario } },
        {
          provide: Router,
          useValue: {
            navigate: jest.fn(),
          },
        },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              queryParams: {},
            },
          },
        },
      ],
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('estados da tela (RNF08)', () => {
    it('mostra "Carregando…" enquanto a API responde', () => {
      iniciar();
      expect(texto()).toContain('Carregando…');
      responderCarga();
      expect(texto()).not.toContain('Carregando…');
    });

    it('mostra o erro com "Tentar novamente", que refaz a busca', () => {
      iniciar();
      http.expectOne('/api/centros-custo').flush([]);
      http.expectOne('/api/alcadas/tetos').flush([]);
      http.expectOne(URL_LISTA).flush({ message: 'Firestore indisponível.' }, { status: 500, statusText: 'Erro' });
      fixture.detectChanges();

      expect(texto()).toContain('Não foi possível carregar as solicitações');
      expect(texto()).toContain('Firestore indisponível.');

      component.reload();
      responderCarga();
      expect(component.filteredRequests()).toHaveLength(3);
    });

    it('avisa que a API está iniciando quando a resposta demora e carrega sem recarregar a página', () => {
      jest.useFakeTimers();
      try {
        iniciar();
        expect(texto()).not.toContain('A API está iniciando');

        jest.advanceTimersByTime(3_000);
        fixture.detectChanges();
        expect(texto()).toContain('Carregando…');
        expect(texto()).toContain('A API está iniciando. Isso pode levar até 1 minuto.');
        expect(texto()).not.toContain('Não foi possível carregar');

        responderCarga();
        expect(texto()).not.toContain('A API está iniciando');
        expect(component.filteredRequests()).toHaveLength(3);
      } finally {
        jest.useRealTimers();
      }
    });

    it('mostra o estado vazio quando o tenant não tem solicitações', () => {
      iniciar();
      responderCarga([]);
      expect(texto()).toContain('Nenhuma solicitação ainda');
    });
  });

  describe('lista', () => {
    beforeEach(() => {
      iniciar();
      responderCarga();
    });

    it('should open create modal on goToCreatePage', () => {
      component.goToCreatePage();
      http.match('/api/centros-custo').forEach((r) => r.flush([]));
      expect(component.isCreateModalOpen()).toBe(true);
    });

    it('calcula os indicadores a partir dos dados da API', () => {
      expect(component.stats()).toMatchObject({ total: 3, pendentes: 1, aprovadas: 1, ajustes: 1 });
    });

    it('filtra pelas abas usando o status da API', () => {
      component.setTab('ajustes');
      expect(component.filteredRequests().map((r) => r.id)).toEqual(['sol-003']);
      component.setTab('aprovadas');
      expect(component.filteredRequests().map((r) => r.id)).toEqual(['sol-002']);
    });

    it('busca pelo texto da justificativa', () => {
      component.setSearchQuery('notebook');
      expect(component.filteredRequests().map((r) => r.id)).toEqual(['sol-003']);
    });

    it('ordena por maior valor', () => {
      component.setSortBy('maior_valor');
      expect(component.filteredRequests()[0].valor).toBe(3200);
    });

    it('marca e desmarca itens', () => {
      component.toggleSelect('sol-001');
      expect(component.selectedIds().has('sol-001')).toBe(true);
      component.toggleSelect('sol-001');
      expect(component.selectedIds().has('sol-001')).toBe(false);
    });
  });

  describe('nova solicitação (US-02)', () => {
    beforeEach(() => {
      iniciar();
      responderCarga();
      component.openCreateDrawer();
      http.match('/api/centros-custo').forEach((r) => r.flush([]));
    });

    it('já vem com o primeiro centro de custo carregado da API', () => {
      expect(component.formCentroCustoId()).toBe('cc-clinica-centro');
    });

    it('CA-02.3: recusa valor zero ou com mais de 2 casas decimais', () => {
      component.formJustificativa.set('Troca de cabos');
      component.formValor.set(0);
      component.submitNewRequest();
      expect(component.formErrors()['valor']).toBeDefined();

      component.formValor.set(10.123);
      component.submitNewRequest();
      expect(component.formErrors()['valor']).toBeDefined();
    });

    it('CA-02.2: acima da base da categoria exige 30 caracteres de justificativa', () => {
      component.formCategoria.set('SERVICOS_TERCEIROS');
      component.formValor.set(1000.01);
      component.formJustificativa.set('x'.repeat(29));
      component.submitNewRequest();
      expect(component.formErrors()['justificativa']).toContain('30 caracteres');

      component.formValor.set(1000);
      component.submitNewRequest();
      expect(component.formErrors()['justificativa']).toBeUndefined();
      http.expectOne('/api/solicitacoes').flush(solicitacaoDaApi({ id: 'sol-010', valor: 1000 }));
      http.expectOne('/api/solicitacoes/sol-010/trilha').flush([]);
    });

    it('envia para a API, fecha o formulário e abre o detalhe com a trilha', () => {
      component.formValor.set(3200);
      component.formJustificativa.set('Manutenção do aparelho de raio-x da unidade Centro');
      component.submitNewRequest();

      const req = http.expectOne('/api/solicitacoes');
      expect(req.request.body).toEqual({
        centroCustoId: 'cc-clinica-centro',
        categoria: 'SERVICOS_TERCEIROS',
        valor: 3200,
        justificativa: 'Manutenção do aparelho de raio-x da unidade Centro',
      });
      req.flush(solicitacaoDaApi({ id: 'sol-010' }));
      http.expectOne('/api/solicitacoes/sol-010/trilha').flush([eloDaApi({ sequencia: 1 })]);

      expect(component.isCreateDrawerOpen()).toBe(false);
      expect(component.selectedRequest()?.id).toBe('sol-010');
      expect(component.trailSteps().map((e) => e.nome)).toEqual(['Solicitação criada']);
      expect(component.stats().total).toBe(4);
    });

    it('mostra o erro da API sem fechar o formulário', () => {
      component.formValor.set(50);
      component.formJustificativa.set('Papel A4');
      component.submitNewRequest();

      http.expectOne('/api/solicitacoes').flush({ message: 'Categoria não reconhecida.' }, { status: 400, statusText: 'Bad Request' });

      expect(component.isCreateDrawerOpen()).toBe(true);
      expect(component.formErrors()['geral']).toBe('Categoria não reconhecida.');
    });
  });

  describe('decisão do aprovador (US-03)', () => {
    beforeEach(() => {
      iniciar();
      responderCarga();
    });

    function abrir(id: string): void {
      const item = component.filteredRequests().find((r) => r.id === id);
      if (!item) throw new Error(`solicitação ${id} não carregada`);
      component.openDetailDrawer(item);
      http.expectOne(`/api/solicitacoes/${id}/trilha`).flush([eloDaApi({ sequencia: 1 })]);
      fixture.detectChanges();
    }

    it('CA-04.1: o autor não vê os botões de decisão do próprio pedido', () => {
      usuario = { ...usuario, id: 'ana' };
      abrir('sol-001');
      expect(component.canDecideSelected()).toBe(false);
    });

    it('US-09: solicitante não decide', () => {
      usuario = { ...usuario, role: 'SOLICITANTE' };
      abrir('sol-001');
      expect(component.canDecideSelected()).toBe(false);
    });

    it('CA-03.2: rejeitar sem motivo de 10 caracteres não chama a API', () => {
      abrir('sol-001');
      component.decisionMotivo.set('Sem verba');
      component.decide('rejeitar');
      expect(component.decisionError()).toContain('10 caracteres');
    });

    it('aprova com a versão lida, atualiza o detalhe e recarrega a trilha', () => {
      abrir('sol-001');
      expect(component.canDecideSelected()).toBe(true);

      component.decide('aprovar');
      const req = http.expectOne('/api/solicitacoes/sol-001/aprovar');
      expect(req.request.body).toEqual({ versao: 1 });
      req.flush(solicitacaoDaApi({ id: 'sol-001', status: 'APROVADA', versao: 2 }));
      http
        .expectOne('/api/solicitacoes/sol-001/trilha')
        .flush([eloDaApi({ sequencia: 1 }), eloDaApi({ sequencia: 2, tipoEvento: 'APROVACAO', authorId: 'carlos' })]);

      expect(component.selectedRequest()?.status).toBe('APROVADA');
      expect(component.trailSteps()).toHaveLength(2);
      expect(component.canDecideSelected()).toBe(false);
    });

    it('CA-05.1: mostra o conflito de versão devolvido pela API', () => {
      abrir('sol-001');
      component.decide('aprovar');
      http
        .expectOne('/api/solicitacoes/sol-001/aprovar')
        .flush({ message: 'Conflito de concorrência: outra decisão foi registrada.' }, { status: 409, statusText: 'Conflict' });

      expect(component.decisionError()).toContain('Conflito de concorrência');
      expect(component.selectedRequest()?.status).toBe('PENDENTE');
    });
  });

  describe('Polling Inteligente & Notificações em Tempo Real', () => {
    it('inicia o polling inteligente ao inicializar e encerra no ngOnDestroy', () => {
      const requestsService = TestBed.inject(RequestsService);
      const startSpy = jest.spyOn(requestsService, 'startPolling');
      const stopSpy = jest.spyOn(requestsService, 'stopPolling');

      iniciar();
      responderCarga();

      expect(startSpy).toHaveBeenCalledWith(8000);

      fixture.destroy();
      expect(stopSpy).toHaveBeenCalled();
    });

    it('exibe toast comemorativo quando uma solicitação do usuário é aprovada via polling', () => {
      iniciar();
      responderCarga([
        solicitacaoDaApi({ id: 'sol-carlos-1', codigo: '#SOL-101', solicitanteId: 'carlos', status: 'PENDENTE' }),
      ]);

      const requestsService = TestBed.inject(RequestsService);
      // Dispara loadSilent com status APROVADA
      requestsService.loadSilent().subscribe();
      http
        .expectOne('/api/solicitacoes?page=1&limit=50')
        .flush([
          solicitacaoDaApi({ id: 'sol-carlos-1', codigo: '#SOL-101', solicitanteId: 'carlos', status: 'APROVADA', versao: 2 }),
        ]);

      expect(component.toastMessage()).toContain('#SOL-CARLOS-1 foi aprovada! 🎉');
      expect(component.toastType()).toBe('success');
    });

    it('exibe toast de aviso quando uma solicitação do usuário é devolvida para ajuste via polling', () => {
      iniciar();
      responderCarga([
        solicitacaoDaApi({ id: 'sol-carlos-2', solicitanteId: 'carlos', status: 'PENDENTE' }),
      ]);

      const requestsService = TestBed.inject(RequestsService);
      requestsService.loadSilent().subscribe();
      http
        .expectOne('/api/solicitacoes?page=1&limit=50')
        .flush([
          solicitacaoDaApi({ id: 'sol-carlos-2', solicitanteId: 'carlos', status: 'EM_AJUSTE', versao: 2 }),
        ]);

      expect(component.toastMessage()).toContain('#SOL-CARLOS-2 foi devolvida para ajustes');
      expect(component.toastType()).toBe('info');
    });
  });

  describe('Formatação Monetária e Upload de Documentos Comprobatórios', () => {
    it('formata valor monetário com vírgula e pontos ao digitar', () => {
      iniciar();
      responderCarga();

      const mockInput = { value: '150000' } as HTMLInputElement;
      component.onValorInput({ target: mockInput } as unknown as Event);

      expect(component.formValor()).toBe(1500);
      expect(component.formValorDisplay()).toBe('1.500,00');
      expect(mockInput.value).toBe('1.500,00');

      // Limpa valor
      mockInput.value = '';
      component.onValorInput({ target: mockInput } as unknown as Event);
      expect(component.formValor()).toBeNull();
      expect(component.formValorDisplay()).toBe('');
    });

    it('permite anexar e remover arquivos comprobatórios', () => {
      iniciar();
      responderCarga();

      component.formAnexos.set([]);
      const filePdf = new File(['dummy content'], 'Orcamento_Dell.pdf', { type: 'application/pdf' });
      const fileImg = new File(['dummy content'], 'Foto_Material.png', { type: 'image/png' });

      component.addFiles([filePdf, fileImg]);

      expect(component.formAnexos()).toHaveLength(2);
      expect(component.formAnexos()[0].nome).toBe('Orcamento_Dell.pdf');
      expect(component.formAnexos()[0].icone).toBe('picture_as_pdf');
      expect(component.formAnexos()[1].nome).toBe('Foto_Material.png');
      expect(component.formAnexos()[1].icone).toBe('image');

      // Remove o primeiro anexo
      component.removeAnexo(0);
      expect(component.formAnexos()).toHaveLength(1);
      expect(component.formAnexos()[0].nome).toBe('Foto_Material.png');
    });

    it('submete nova solicitação incluindo documentos comprobatórios anexados', () => {
      iniciar();
      responderCarga();

      component.openCreateModal();
      http.match('/api/centros-custo').forEach((r) => r.flush([]));
      component.formTitulo.set('Compra de Monitores 4K');
      component.formCentroCustoId.set('cc-clinica-centro');
      component.formCategoria.set('EQUIPAMENTOS');
      component.formValor.set(2500);
      component.formJustificativa.set('Necessário para equipe de arquitetura e design com alta precisão.');
      component.formAnexos.set([
        { nome: 'Cotacao_Monitores.pdf', tamanho: '1.5 MB', tipo: 'application/pdf', icone: 'picture_as_pdf' },
      ]);

      component.submitNewRequest();

      const req = http.expectOne('/api/solicitacoes');
      expect(req.request.body).toEqual(
        expect.objectContaining({
          centroCustoId: 'cc-clinica-centro',
          categoria: 'EQUIPAMENTOS',
          valor: 2500,
        }),
      );
      req.flush(solicitacaoDaApi({ id: 'sol-nova-01', codigo: '#SOL-NOVA-01', valor: 2500, status: 'PENDENTE' }));
      http.expectOne('/api/solicitacoes/sol-nova-01/trilha').flush([]);

      expect(component.toastMessage()).toContain('#SOL-NOVA-01 criada e enviada');
      expect(component.isCreateModalOpen()).toBe(false);
    });
  });

  describe('reenvio após ajuste e bloqueio acima do limite (US-11 / Issue #109)', () => {
    beforeEach(() => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      iniciar();
      responderCarga([
        solicitacaoDaApi({
          id: 'sol-109',
          solicitanteId: 'ana',
          status: 'EM_AJUSTE',
          valor: 10000,
          categoria: 'EQUIPAMENTOS',
          justificativa: 'Equipamentos de rede',
          versao: 2,
        }),
      ]);
    });

    it('bloqueia o reenvio quando a API retorna 422 (valor acima do limite), mantém o modal aberto e status EM_AJUSTE', () => {
      const item = component.filteredRequests()[0];
      component.openEditModal(item);
      component.editFormValor.set(20000);
      component.editFormJustificativa.set('Tentativa de reenviar com R$ 20.000');

      component.saveEditRequest();

      const req = http.expectOne('/api/solicitacoes/sol-109');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toMatchObject({ valor: 20000 });
      req.flush(
        {
          statusCode: 422,
          error: 'VALOR_ACIMA_DO_LIMITE',
          message: 'Reenvio bloqueado: valor acima do limite permitido para a alçada (solicitado: R$ 20000.00, limite: R$ 10000.00).',
        },
        { status: 422, statusText: 'Unprocessable Entity' },
      );

      expect(component.isEditModalOpen()).toBe(true);
      expect(component.editFormErrors()['geral']).toContain('valor acima do limite');
      expect(component.editFormErrors()['valor']).toContain('valor acima do limite');
      expect(component.filteredRequests()[0].status).toBe('EM_AJUSTE');
    });

    it('permite o reenvio quando o valor está dentro do limite (R$ 9.000), fecha o modal e volta para PENDENTE', () => {
      const item = component.filteredRequests()[0];
      component.openEditModal(item);
      component.editFormValor.set(9000);
      component.editFormJustificativa.set('Valor renegociado para R$ 9.000 dentro do limite');

      component.saveEditRequest();

      const req = http.expectOne('/api/solicitacoes/sol-109');
      expect(req.request.method).toBe('PUT');
      expect(req.request.body).toMatchObject({ valor: 9000 });
      req.flush(
        solicitacaoDaApi({
          id: 'sol-109',
          solicitanteId: 'ana',
          status: 'PENDENTE',
          valor: 9000,
          versao: 3,
        }),
      );

      expect(component.isEditModalOpen()).toBe(false);
      expect(component.filteredRequests()[0].status).toBe('PENDENTE');
      expect(component.filteredRequests()[0].valor).toBe(9000);
      expect(component.toastMessage()).toContain('atualizada e reenviada com sucesso');
    });
  });

  describe('Visão Principal Kanban & Drag-and-Drop', () => {
    beforeEach(() => {
      iniciar();
      responderCarga();
    });

    const criarDragEvent = (id: string): DragEvent =>
      ({
        preventDefault: jest.fn(),
        dataTransfer: {
          effectAllowed: 'move',
          dropEffect: 'move',
          setData: jest.fn(),
          getData: () => id,
        },
      }) as unknown as DragEvent;

    it('inicia na visão em tabela por padrão para acompanhamento do solicitante e permite alternar para kanban', () => {
      expect(component.viewMode()).toBe('table');
      expect((fixture.nativeElement as HTMLElement).querySelector('.requests-table')).toBeTruthy();

      component.setViewMode('kanban');
      fixture.detectChanges();
      expect(component.viewMode()).toBe('kanban');
      const groups = component.kanbanGroups();
      expect(groups.PENDENTE.map((r) => r.id)).toEqual(['sol-001']);
      expect(groups.APROVADA.map((r) => r.id)).toEqual(['sol-002']);
      expect(groups.EM_AJUSTE.map((r) => r.id)).toEqual(['sol-003']);
      expect(groups.REJEITADA).toEqual([]);
    });

    it('abre o modal de confirmação ao arrastar para Em Ajustes e exige motivo mínimo de 10 caracteres', () => {
      const pendente = component.kanbanGroups().PENDENTE[0];
      component.onDragStart(criarDragEvent(pendente.id), pendente);
      component.onDropOnColumn(criarDragEvent(pendente.id), 'EM_AJUSTE');
      fixture.detectChanges();

      expect(component.isKanbanDecisionModalOpen()).toBe(true);
      expect(component.kanbanDecisionAction()).toBe('ajuste');

      // Tenta confirmar sem motivo suficiente
      component.kanbanDecisionMotivo.set('Curto');
      component.confirmKanbanDecision();
      expect(component.kanbanDecisionError()).toContain('pelo menos 10 caracteres');

      // Confirma com motivo válido
      component.kanbanDecisionMotivo.set('Favor anexar duas cotações comparativas atualizadas.');
      component.confirmKanbanDecision();

      const req = http.expectOne('/api/solicitacoes/sol-001/ajuste');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toMatchObject({
        motivo: 'Favor anexar duas cotações comparativas atualizadas.',
      });
      req.flush(
        solicitacaoDaApi({ id: 'sol-001', solicitanteId: 'ana', status: 'EM_AJUSTE', versao: 2 }),
      );

      expect(component.isKanbanDecisionModalOpen()).toBe(false);
      expect(component.kanbanGroups().EM_AJUSTE.some((r) => r.id === 'sol-001')).toBe(true);
    });

    it('abre o modal de confirmação ao arrastar para Recusadas (Reprovado/Negado) e registra na API', () => {
      const pendente = component.kanbanGroups().PENDENTE[0];
      component.onDragStart(criarDragEvent(pendente.id), pendente);
      component.onDropOnColumn(criarDragEvent(pendente.id), 'REJEITADA');
      fixture.detectChanges();

      expect(component.isKanbanDecisionModalOpen()).toBe(true);
      expect(component.kanbanDecisionAction()).toBe('rejeitar');

      component.kanbanDecisionMotivo.set('Despesa fora do orçamento aprovado do trimestre.');
      component.confirmKanbanDecision();

      const req = http.expectOne('/api/solicitacoes/sol-001/rejeitar');
      expect(req.request.method).toBe('POST');
      req.flush(
        solicitacaoDaApi({ id: 'sol-001', solicitanteId: 'ana', status: 'REJEITADA', versao: 2 }),
      );

      expect(component.isKanbanDecisionModalOpen()).toBe(false);
      expect(component.kanbanGroups().REJEITADA.some((r) => r.id === 'sol-001')).toBe(true);
    });

    it('abre o modal de confirmação ao arrastar para Aprovadas e aprova na API', () => {
      const pendente = component.kanbanGroups().PENDENTE[0];
      component.onDragStart(criarDragEvent(pendente.id), pendente);
      component.onDropOnColumn(criarDragEvent(pendente.id), 'APROVADA');
      fixture.detectChanges();

      expect(component.isKanbanDecisionModalOpen()).toBe(true);
      expect(component.kanbanDecisionAction()).toBe('aprovar');

      component.confirmKanbanDecision();

      const req = http.expectOne('/api/solicitacoes/sol-001/aprovar');
      expect(req.request.method).toBe('POST');
      req.flush(
        solicitacaoDaApi({ id: 'sol-001', solicitanteId: 'ana', status: 'APROVADA', versao: 2 }),
      );

      expect(component.isKanbanDecisionModalOpen()).toBe(false);
      expect(component.kanbanGroups().APROVADA.some((r) => r.id === 'sol-001')).toBe(true);
    });

    it('bloqueia movimentação via drag-and-drop para solicitante sem permissão de aprovação (SoD)', () => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      const pendente = component.kanbanGroups().PENDENTE[0];

      component.onDragStart(criarDragEvent(pendente.id), pendente);
      component.onDropOnColumn(criarDragEvent(pendente.id), 'APROVADA');

      expect(component.isKanbanDecisionModalOpen()).toBe(false);
      expect(component.toastType()).toBe('warning');
      expect(component.toastMessage()).toContain('SoD');
    });
  });

  describe('modal de detalhes (#120)', () => {
    let writeText: jest.Mock;

    beforeEach(() => {
      iniciar();
      responderCarga();
      writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    });

    function abrir(): RequestItem {
      const item = component.filteredRequests()[0];
      component.openDetailDrawer(item);
      http.expectOne(`/api/solicitacoes/${item.id}/trilha`).flush([]);
      fixture.detectChanges();
      return item;
    }

    it('#120: abre como dialog com o código da solicitação no título', () => {
      const item = abrir();
      const dialogo: HTMLElement = fixture.nativeElement.querySelector('[role="dialog"]');
      const titulo = document.getElementById(dialogo.getAttribute('aria-labelledby')!);
      expect(titulo?.textContent).toContain(item.codigo);
    });

    it('#120: copia o código e avisa no botão', async () => {
      const item = abrir();
      await component.copiarCodigo(item.codigo);
      expect(writeText).toHaveBeenCalledWith(item.codigo);
      expect(component.codigoCopiado()).toBe('ok');
    });

    it('#120: avisa quando o navegador não deixa copiar', async () => {
      writeText.mockRejectedValue(new Error('negado'));
      const item = abrir();
      await component.copiarCodigo(item.codigo);
      expect(component.codigoCopiado()).toBe('erro');
    });
  });

  describe('pedido devolvido para ajuste (#180, US-11)', () => {
    function abrirComTrilha(id: string, elos: ReturnType<typeof eloDaApi>[]): void {
      const item = TestBed.inject(RequestsService).getRequestById(id)!;
      component.openDetailDrawer(item);
      http.expectOne(`/api/solicitacoes/${id}/trilha`).flush(elos);
      fixture.detectChanges();
    }

    function banner(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="banner-ajuste"]');
    }

    const pedidoDeAjuste = eloDaApi({
      sequencia: 2,
      tipoEvento: 'PEDIDO_AJUSTE',
      authorId: 'carlos',
      authorRole: 'APROVADOR_N2',
      payload: { motivo: 'Anexar os três orçamentos comparativos' },
    });

    it('CA-12.3: o autor vê o motivo do aprovador no topo e "Corrigir pedido" abre a edição', () => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      iniciar();
      responderCarga();
      abrirComTrilha('sol-003', [eloDaApi({ sequencia: 1 }), pedidoDeAjuste]);

      expect(banner()?.textContent).toContain('O que precisa ser corrigido');
      expect(banner()?.textContent).toContain('Anexar os três orçamentos comparativos');
      expect(banner()?.textContent).toContain('Pedido por Gerência');
      expect(texto()).not.toContain('APROVADOR_N2');

      banner()!.querySelector<HTMLButtonElement>('.btn-adjust-fix')!.click();
      fixture.detectChanges();
      expect(component.isEditModalOpen()).toBe(true);
      expect(component.editingRequest()?.id).toBe('sol-003');
    });

    it('CA-12.3: quem não é o autor vê o motivo, mas não o botão de corrigir', () => {
      iniciar();
      responderCarga();
      abrirComTrilha('sol-003', [eloDaApi({ sequencia: 1 }), pedidoDeAjuste]);

      expect(banner()?.textContent).toContain('Anexar os três orçamentos comparativos');
      expect(banner()?.querySelector('.btn-adjust-fix')).toBeNull();
    });

    it('sem pedido de ajuste na trilha, usa o alerta gravado pela API (teto excedido)', () => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      iniciar();
      responderCarga([
        solicitacaoDaApi({
          id: 'sol-teto',
          solicitanteId: 'ana',
          status: 'EM_AJUSTE',
          alertaRisco: 'Teto de alçada excedido para o fluxo X.',
        }),
      ]);
      abrirComTrilha('sol-teto', [eloDaApi({ sequencia: 1 })]);

      expect(banner()?.textContent).toContain('Teto de alçada excedido para o fluxo X.');
      expect(banner()?.textContent).not.toContain('Pedido por');
    });

    it('pedido que não está em ajuste não mostra o banner, e o histórico fala sem jargão', () => {
      iniciar();
      responderCarga();
      abrirComTrilha('sol-001', [eloDaApi({ sequencia: 1 })]);

      expect(banner()).toBeNull();
      expect(texto()).toContain('Histórico do pedido');
      expect(texto()).not.toContain('SHA-256');
    });
  });

  describe('cancelamento pelo autor (T06 / #120)', () => {
    function abrirPorId(id: string): RequestItem {
      const item = TestBed.inject(RequestsService).getRequestById(id)!;
      component.openDetailDrawer(item);
      http.expectOne(`/api/solicitacoes/${id}/trilha`).flush([]);
      fixture.detectChanges();
      return item;
    }

    function botaoCancelar(): HTMLButtonElement | null {
      return fixture.nativeElement.querySelector('.btn-drawer-danger-outline');
    }

    it('autor de uma solicitação EM_AJUSTE confirma e ela vira REJEITADA', () => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      iniciar();
      responderCarga();
      const item = abrirPorId('sol-003');

      botaoCancelar()!.click();
      fixture.detectChanges();
      expect(texto()).toContain(`Cancelar a solicitação ${item.codigo}?`);
      expect(texto()).toContain('Nada é apagado');

      component.cancelMotivo.set('Compra não é mais necessária');
      component.confirmCancel();
      const req = http.expectOne('/api/solicitacoes/sol-003/cancelar');
      expect(req.request.method).toBe('POST');
      expect(req.request.body).toEqual({ versao: item.versao, motivo: 'Compra não é mais necessária' });
      req.flush({ ...solicitacoes[2], status: 'REJEITADA', versao: item.versao + 1, decididoPorId: 'ana' });
      http.expectOne('/api/solicitacoes/sol-003/trilha').flush([]);
      fixture.detectChanges();

      expect(component.selectedRequest()?.status).toBe('REJEITADA');
      expect(component.isCancelConfirmOpen()).toBe(false);
      expect(botaoCancelar()).toBeNull();
      // #173: o card do fluxo não fica "em andamento" depois de a solicitação terminar.
      expect(texto()).toContain('Fluxo Encerrado');
      expect(texto()).not.toContain('Fluxo em Andamento');
    });

    it('não mostra o botão para solicitação PENDENTE nem para quem não é o autor', () => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      iniciar();
      responderCarga();
      abrirPorId('sol-001');
      expect(component.canCancelSelected()).toBe(false);
      expect(botaoCancelar()).toBeNull();

      usuario = { id: 'carlos', email: 'gerente@startop.test', role: 'APROVADOR_N2', tenantId: 'startop' };
      abrirPorId('sol-003');
      expect(component.canCancelSelected()).toBe(false);
      expect(botaoCancelar()).toBeNull();
    });

    it('erro da API aparece na confirmação, que continua aberta', () => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      iniciar();
      responderCarga();
      abrirPorId('sol-003');
      component.askCancel();
      component.confirmCancel();
      http
        .expectOne('/api/solicitacoes/sol-003/cancelar')
        .flush({ message: 'Conflito de versão.' }, { status: 409, statusText: 'Conflict' });
      fixture.detectChanges();

      expect(component.isCancelConfirmOpen()).toBe(true);
      expect(component.cancelError()).toBeTruthy();
      expect(component.selectedRequest()?.status).toBe('EM_AJUSTE');
    });
  });
});
