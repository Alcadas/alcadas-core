import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { DEFAULT_CURRENCY_CODE, LOCALE_ID } from '@angular/core';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SolicitacaoResponseDto } from '@alcadas-core/models';
import { AuthUser } from '../../core/auth/auth.models';
import { AuthService } from '../../core/auth/auth.service';
import { APP_CONFIG } from '../../core/config/app-config';
import { eloDaApi, solicitacaoDaApi, tetoDaApi } from '../../core/testing/api-fixtures';
import { CONFIG_DE_TESTE } from '../../core/testing/test-config';
import { RequestsComponent } from './requests.component';
import { RequestItem } from './requests.models';
import { LimitsService } from '../limits/services/limits.service';
import { RequestsService } from './services/requests.service';
import { SettingsService } from '../settings/services/settings.service';

registerLocaleData(localePt, 'pt-BR');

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
        { provide: LOCALE_ID, useValue: 'pt-BR' },
        { provide: DEFAULT_CURRENCY_CODE, useValue: 'BRL' },
        { provide: AuthService, useValue: { currentUser: () => usuario } },
        provideRouter([]),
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

    it.each(['Sem verba', '   ', '           '])('CA-03.2: bloqueia rejeição com motivo %j', (motivo) => {
      abrir('sol-001');
      component.decisionMotivo.set(motivo);
      component.decide('rejeitar');
      expect(component.decisionError()).toContain('10 caracteres');
      http.expectNone('/api/solicitacoes/sol-001/rejeitar');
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

      expect(component.toastMessage()).toContain('#SOL-CARLOS-1 foi aprovada!');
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

  describe('Formatação monetária e envio do formulário', () => {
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

    it('submete a nova solicitação só com o que a API recebe: sem prioridade nem anexos (CA-02.2)', () => {
      iniciar();
      responderCarga();

      component.openCreateModal();
      http.match('/api/centros-custo').forEach((r) => r.flush([]));
      component.formTitulo.set('Compra de Monitores 4K');
      component.formCentroCustoId.set('cc-clinica-centro');
      component.formCategoria.set('EQUIPAMENTOS');
      component.formValor.set(2500);
      component.formJustificativa.set('Necessário para equipe de arquitetura e design com alta precisão.');

      component.submitNewRequest();

      const req = http.expectOne('/api/solicitacoes');
      expect(req.request.body).toEqual(
        expect.objectContaining({
          centroCustoId: 'cc-clinica-centro',
          categoria: 'EQUIPAMENTOS',
          valor: 2500,
        }),
      );
      expect(req.request.body).not.toHaveProperty('prioridade');
      expect(req.request.body).not.toHaveProperty('anexos');
      req.flush(solicitacaoDaApi({ id: 'sol-nova-01', codigo: '#SOL-NOVA-01', valor: 2500, status: 'PENDENTE' }));
      http.expectOne('/api/solicitacoes/sol-nova-01/trilha').flush([]);

      expect(component.toastMessage()).toContain('#SOL-NOVA-01 criada e enviada');
      expect(component.isCreateModalOpen()).toBe(false);
    });
  });

  describe('modal de criação simples (#179, CA-02.2)', () => {
    // As regras de alçada ficam no localStorage; cada teste começa das regras de exemplo.
    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());

    function abrirModal(): HTMLElement {
      iniciar();
      responderCarga();
      component.openCreateModal();
      http.match('/api/centros-custo').forEach((r) => r.flush([]));
      fixture.detectChanges();
      return fixture.nativeElement as HTMLElement;
    }

    function digitarValor(centavos: string): void {
      const campo = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('#createValorInput');
      campo!.value = centavos;
      campo!.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    }

    it('abre sem anexo pré-carregado nem seletor de prioridade', () => {
      const modal = abrirModal();

      expect(modal.textContent).not.toContain('Cotacao_Orcamento_Fornecedor.pdf');
      expect(modal.textContent).not.toContain('Documentos Comprobatórios');
      expect(modal.querySelector('.priority-pill-selector')).toBeNull();
      expect(modal.querySelector('[data-tour="solicitacao-documentos"]')).toBeNull();
      expect(modal.querySelector('[data-tour="solicitacao-prioridade"]')).toBeNull();
    });

    it('usa linguagem simples: sem SoD, SHA-256 nem código de centro de custo', () => {
      const modal = abrirModal();
      const texto = modal.querySelector('.modal-card-create')!.textContent ?? '';

      expect(texto).toContain('Por que este pedido é necessário?');
      expect(texto).not.toContain('SoD');
      expect(texto).not.toContain('SHA-256');
      expect(texto).toContain('Clínica Centro');
      expect(texto).not.toContain('CC-CENTRO');
    });

    it('só mostra o contador de caracteres quando o valor passa do limite da categoria', () => {
      const modal = abrirModal();
      component.formCategoria.set('SERVICOS_TERCEIROS');

      digitarValor('90000'); // R$ 900,00: abaixo do limite base de R$ 1.000
      expect(modal.querySelector('[data-testid="contador-justificativa"]')).toBeNull();

      digitarValor('150000'); // R$ 1.500,00: acima do limite base
      const contador = modal.querySelector('[data-testid="contador-justificativa"]');
      expect(contador?.textContent).toContain('0 / mín. 30 caracteres');
      expect(modal.querySelector('[data-testid="dica-justificativa-longa"]')?.textContent).toMatch(/R\$\s1\.000,00/);

      component.formJustificativa.set('Contrato de manutenção do ar-condicionado');
      fixture.detectChanges();
      expect(modal.querySelector('[data-testid="contador-justificativa"]')?.textContent).toContain('/ mín. 30');
      expect(modal.querySelector('[data-testid="contador-justificativa"]')?.classList).toContain('is-valid');
    });

    it('escreve o valor por extenso para conferir a máscara de centavos', () => {
      const modal = abrirModal();
      expect(modal.querySelector('[data-testid="valor-por-extenso"]')).toBeNull();

      digitarValor('600000');
      expect(modal.querySelector('[data-testid="valor-por-extenso"]')?.textContent).toContain('seis mil reais');
    });

    it.each([
      ['50000', '1 aprovação', 'Coordenação'],
      ['300000', '2 aprovações', 'Coordenação → Gerência'],
      ['600000', '3 aprovações', 'Coordenação → Gerência → Diretoria / CFO'],
    ])('sem regra na categoria, avisa pela faixa de valor: %s centavos → %s', (centavos, titulo, caminho) => {
      const modal = abrirModal();
      expect(modal.querySelector('[data-testid="pre-aviso-aprovacao"]')).toBeNull();

      // Sem regra ativa para a categoria, a API usa a esteira padrão por faixa de valor.
      const limites = TestBed.inject(LimitsService);
      limites.allRules().forEach((regra) => limites.deleteRule(regra.id));
      component.formCategoria.set('MATERIAL_ESCRITORIO');
      digitarValor(centavos);

      const aviso = modal.querySelector('[data-testid="pre-aviso-aprovacao"]');
      expect(aviso?.textContent).toContain(titulo);
      expect(aviso?.textContent).toContain(caminho);
      expect(aviso?.classList).not.toContain('is-warning');
    });

    it('com regra na categoria com nós, exibe os aprovadores reais da faixa, como na API', () => {
      const modal = abrirModal();
      component.formCategoria.set('MATERIAL_ESCRITORIO');
      digitarValor('5000'); // R$ 50,00

      const aviso = modal.querySelector('[data-testid="pre-aviso-aprovacao"]');
      expect(aviso?.textContent).toContain('1 aprovação');
      expect(aviso?.textContent).toContain('Gerência');
    });

    it('acima do teto da regra, avisa que o pedido volta para ajuste', () => {
      const modal = abrirModal();
      TestBed.inject(LimitsService).updateRule('ALC-103', { ceilingAmount: 800, nodes: [] });
      component.formCategoria.set('MATERIAL_ESCRITORIO');
      digitarValor('90000'); // R$ 900,00

      const aviso = modal.querySelector('[data-testid="pre-aviso-aprovacao"]');
      expect(aviso?.classList).toContain('is-warning');
      expect(aviso?.textContent).toContain('Valor acima do limite de R$');
      expect(aviso?.textContent).toContain('800,00');
      expect(aviso?.textContent).toContain('volta para você ajustar');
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
      expect((fixture.nativeElement as HTMLElement).querySelector('app-table [data-testid="table"]')).toBeTruthy();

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
      expect(dialogo.getAttribute('aria-label')).toContain(item.codigo);
      expect(dialogo.querySelector('.drawer-title')?.textContent).toContain(item.codigo);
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

  describe('"Editar Solicitação" só para o autor (BUG-016, #184)', () => {
    function abrirPorId(id: string): void {
      const item = TestBed.inject(RequestsService).getRequestById(id)!;
      component.openDetailDrawer(item);
      http.expectOne(`/api/solicitacoes/${id}/trilha`).flush([]);
      fixture.detectChanges();
    }

    function botaoEditar(): HTMLButtonElement | null {
      return fixture.nativeElement.querySelector('.btn-drawer-edit');
    }

    it('CA-12.3: o aprovador que não é o autor não vê o botão, porque o T05 recusaria', () => {
      // usuário padrão: carlos, APROVADOR_N2; sol-003 (EM_AJUSTE) e sol-001 (PENDENTE) são da ana.
      iniciar();
      responderCarga();
      const servico = TestBed.inject(RequestsService);
      expect(component.canEditRequest(servico.getRequestById('sol-003')!)).toBe(false);
      expect(component.canEditRequest(servico.getRequestById('sol-001')!)).toBe(false);
      abrirPorId('sol-003');
      expect(botaoEditar()).toBeNull();
    });

    it('CA-12.3: o autor edita o próprio pedido pendente ou em ajuste, e não o aprovado', () => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      iniciar();
      responderCarga();
      const servico = TestBed.inject(RequestsService);
      expect(component.canEditRequest(servico.getRequestById('sol-001')!)).toBe(true);
      expect(component.canEditRequest(servico.getRequestById('sol-003')!)).toBe(true);
      abrirPorId('sol-003');
      expect(botaoEditar()).not.toBeNull();

      usuario = { id: 'carlos', email: 'gerente@startop.test', role: 'APROVADOR_N2', tenantId: 'startop' };
      expect(component.canEditRequest(servico.getRequestById('sol-002')!)).toBe(false);
    });
  });

  describe('pedido devolvido para ajuste (#180, US-11)', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());

    function abrirComTrilha(id: string, elos: ReturnType<typeof eloDaApi>[]): void {
      const item = TestBed.inject(RequestsService).getRequestById(id)!;
      component.openDetailDrawer(item);
      http.expectOne(`/api/solicitacoes/${id}/trilha`).flush(elos);
      fixture.detectChanges();
    }

    function banner(): HTMLElement | null {
      return fixture.nativeElement.querySelector('[data-testid="banner-ajuste"]');
    }

    it.each([true, false])('CA-3: mantém a ordem dos detalhes com acesso à auditoria = %s', async (comAcesso) => {
      if (!comAcesso) usuario = { ...usuario, id: 'ana', role: 'SOLICITANTE' };
      const permissao = jest.spyOn(TestBed.inject(SettingsService), 'canCurrentUserAccessUrl')
        .mockReturnValue(comAcesso);
      try {
        iniciar();
        responderCarga();
        abrirComTrilha('sol-003', []);
        await fixture.whenStable();

        const drawer = (fixture.nativeElement as HTMLElement)
          .querySelector('[data-testid="detalhe-solicitacao"]');
        const detalhes = drawer?.querySelectorAll('[data-testid^="detalhe-"]') ?? [];
        expect(Array.from(detalhes, (item) => item.getAttribute('data-testid'))).toEqual([
          'detalhe-titulo',
          'detalhe-solicitante',
          'detalhe-valor',
          'detalhe-categoria',
          'detalhe-link-auditoria',
          'detalhe-historico',
        ]);
        expect(drawer?.querySelector('[data-testid="link-ver-trilha"]')).toBeTruthy();
      } finally {
        permissao.mockRestore();
      }
    });

    const pedidoDeAjuste = eloDaApi({
      sequencia: 2,
      tipoEvento: 'PEDIDO_AJUSTE',
      authorId: 'carlos',
      authorRole: 'APROVADOR_N2',
      payload: { motivo: 'Anexar os três orçamentos comparativos' },
    });

    it('CA-44.1 renderiza o stepper do fluxo no detalhe de Solicitações', async () => {
      iniciar();
      responderCarga();
      abrirComTrilha('sol-003', []);
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      const stepper = element.querySelector('[data-testid="detalhe-solicitacao"] [data-testid="progresso-aprovacao"]');
      expect(stepper?.querySelectorAll('.trilho > li').length).toBeGreaterThan(1);
    });

    it('CA-51.3 mostra cinco registros no histórico e um registro na etapa de ajuste', async () => {
      iniciar();
      responderCarga();
      abrirComTrilha('sol-003', [
        eloDaApi({ sequencia: 1 }),
        eloDaApi({ sequencia: 2, tipoEvento: 'PEDIDO_AJUSTE', payload: { motivo: 'Motivo anterior' } }),
        eloDaApi({ sequencia: 3, tipoEvento: 'REENVIO_SOLICITACAO' }),
        { ...pedidoDeAjuste, sequencia: 4 },
        eloDaApi({ sequencia: 5, tipoEvento: 'ALERTA_DUPLICIDADE' }),
      ]);
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      const historico = element.querySelector('[data-testid="detalhe-historico"]');
      const logs = historico?.querySelector('[data-testid="timeline-step-logs"]');
      expect(historico?.querySelector('.timeline-subheading')?.textContent?.trim())
        .toBe('5 registros no histórico');
      expect(logs?.querySelector('strong')?.textContent?.trim()).toBe('1 registro nesta etapa');
      expect(logs?.textContent).toContain('Anexar os três orçamentos comparativos');
      expect(logs?.textContent).not.toContain('Motivo anterior');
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
      expect(texto()).toContain('Rejeitada');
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

  describe('pedir novamente (#202)', () => {
    function abrirPorId(id: string): RequestItem {
      const item = TestBed.inject(RequestsService).getRequestById(id)!;
      component.openDetailDrawer(item);
      http.expectOne(`/api/solicitacoes/${id}/trilha`).flush([]);
      fixture.detectChanges();
      return item;
    }

    function botaoRepetir(): HTMLButtonElement | null {
      return fixture.nativeElement.querySelector('[data-testid="btn-pedir-novamente"]');
    }

    it('CA-02.1: abre o formulário com título, centro e categoria; valor e justificativa em branco', () => {
      iniciar();
      responderCarga();
      const anterior = abrirPorId('sol-002');

      botaoRepetir()!.click();
      http.match('/api/centros-custo').forEach((r) => r.flush([]));
      fixture.detectChanges();

      expect(component.isDetailDrawerOpen()).toBe(false);
      expect(component.isCreateModalOpen()).toBe(true);
      // O fixture não tem título gravado: o resumo da justificativa não vira título.
      expect(component.formTitulo()).toBe('');
      expect(component.formCentroCustoId()).toBe('cc-clinica-centro');
      expect(component.formCategoria()).toBe(anterior.categoria);
      expect(component.formValor()).toBeNull();
      expect(component.formJustificativa()).toBe('');
      expect(texto()).toContain('Pedir novamente');
      expect(texto()).toContain(`Com base no pedido ${anterior.codigo}`);
      const referencia = fixture.nativeElement.querySelector('[data-testid="justificativa-anterior"]');
      expect(referencia?.textContent).toContain(anterior.descricao);

      // Valor e justificativa em branco passam pelas mesmas validações de um pedido novo.
      component.submitNewRequest();
      expect(component.formErrors()['valor']).toBeTruthy();
      expect(component.formErrors()['justificativa']).toBeTruthy();

      component.closeCreateModal();
      component.openCreateModal();
      http.match('/api/centros-custo').forEach((r) => r.flush([]));
      fixture.detectChanges();
      expect(component.pedidoDeOrigem()).toBeNull();
      expect(texto()).toContain('Nova solicitação');
    });

    it('CA-06.2: avisa quantos pedidos do mesmo centro e categoria entraram em 30 dias', () => {
      const ontem = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      iniciar();
      responderCarga([
        ...solicitacoes,
        solicitacaoDaApi({ id: 'sol-004', solicitanteId: 'bia', valor: 1500, createdAt: ontem }),
        solicitacaoDaApi({ id: 'sol-005', solicitanteId: 'ana', valor: 700, status: 'REJEITADA', createdAt: ontem }),
      ]);
      component.pedirNovamente(abrirPorId('sol-002'));
      http.match('/api/centros-custo').forEach((r) => r.flush([]));
      fixture.detectChanges();

      expect(component.janelaDoPedido()).toEqual({ quantidade: 1, soma: 1500 });
      const aviso = fixture.nativeElement.querySelector('[data-testid="aviso-fracionamento"]');
      expect(aviso?.textContent).toContain('1 pedido neste centro');
      expect(aviso?.textContent).toContain('R$');
    });

    it('não aparece para pedido em andamento nem para quem não é o autor', () => {
      usuario = { id: 'ana', email: 'ana@startop.test', role: 'SOLICITANTE', tenantId: 'startop' };
      iniciar();
      responderCarga();
      abrirPorId('sol-001');
      expect(botaoRepetir()).toBeNull();
      abrirPorId('sol-002');
      expect(component.canRepeatSelected()).toBe(false);
      expect(botaoRepetir()).toBeNull();
    });
  });

  describe('Exportação CSV real e links cruzados', () => {
    it('gera download CSV com BOM UTF-8 das solicitações filtradas e exibe toast de sucesso', () => {
      iniciar();
      responderCarga();

      const origCreate = URL.createObjectURL;
      const origRevoke = URL.revokeObjectURL;
      const createSpy = jest.fn().mockReturnValue('blob:csv-mock');
      const revokeSpy = jest.fn();
      URL.createObjectURL = createSpy;
      URL.revokeObjectURL = revokeSpy;
      const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

      try {
        component.exportarCsv();
        expect(createSpy).toHaveBeenCalledTimes(1);
        expect(clickSpy).toHaveBeenCalledTimes(1);
        expect(revokeSpy).toHaveBeenCalledWith('blob:csv-mock');
        expect(component.toastMessage()).toContain('exportada');
      } finally {
        URL.createObjectURL = origCreate;
        URL.revokeObjectURL = origRevoke;
        clickSpy.mockRestore();
      }
    });

    it('exibe aviso quando não há solicitações visíveis para exportar', () => {
      iniciar();
      responderCarga([]);
      component.exportarCsv();
      expect(component.toastMessage()).toContain('Nenhuma solicitação visível');
    });
  });
});

describe('Estilos do detalhe de Solicitações', () => {
  it('CA-44.1 configura o stepper em colunas no desktop e em linhas até 767 px', () => {
    const estilos = readFileSync(join(
      __dirname, '../../shared/components/progresso-aprovacao/progresso-aprovacao.component.scss',
    ), 'utf8');

    expect(estilos).toMatch(/\.trilho\s*\{[^}]*grid-auto-flow:\s*column;/);
    expect(estilos).toMatch(/@media\s*\(max-width:\s*767px\)\s*\{\s*\.trilho\s*\{[^}]*grid-auto-flow:\s*row;/);
  });

  it('CA-45.1 mantém o SCSS de Solicitações abaixo de 45 kB', () => {
    expect(statSync(join(__dirname, 'requests.component.scss')).size).toBeLessThan(45 * 1024);
  });
});
