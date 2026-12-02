import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthService } from '../../../core/auth/auth.service';
import { APP_CONFIG } from '../../../core/config/app-config';
import { eloDaApi, solicitacaoDaApi, tetoDaApi } from '../../../core/testing/api-fixtures';
import { CONFIG_DE_TESTE } from '../../../core/testing/test-config';
import { RequestItem, RequestStatusChangeEvent } from '../requests.models';
import { RequestsService, STORAGE_KEY_REQUESTS, lerRequestsDoStorage } from './requests.service';
import { SettingsService } from '../../settings/services/settings.service';

describe('RequestsService', () => {
  let service: RequestsService;
  let http: HttpTestingController;

  function responderCarga(solicitacoes = [solicitacaoDaApi()]): void {
    http.expectOne('/api/solicitacoes?page=1&limit=50').flush(solicitacoes);
    http.expectOne('/api/centros-custo').flush([
      { id: 'cc-clinica-centro', tenantId: 'startop', code: 'CC-CENTRO', name: 'Clínica Centro', isActive: true, createdAt: '', updatedAt: '' },
    ]);
    http.expectOne('/api/alcadas/tetos').flush([tetoDaApi('N2', 5000)]);
  }

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: APP_CONFIG, useValue: CONFIG_DE_TESTE },
        { provide: AuthService, useValue: { currentUser: () => ({ id: 'carlos', email: '', role: 'APROVADOR_N2' }) } },
      ],
    });
    service = TestBed.inject(RequestsService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  describe('sem dados simulados na tela (#120)', () => {
    afterEach(() => localStorage.removeItem(STORAGE_KEY_REQUESTS));

    it('#120: sem nada guardado, a lista começa vazia em vez de mostrar exemplos', () => {
      localStorage.removeItem(STORAGE_KEY_REQUESTS);
      const novo = TestBed.runInInjectionContext(() => new RequestsService());
      novo.ensureLoaded();
      expect(novo.requests()).toEqual([]);
    });

    it('#120: ignora exemplos gravados no navegador por versões antigas', () => {
      localStorage.setItem(STORAGE_KEY_REQUESTS, JSON.stringify([{ id: 'sol-seed-001' }, { id: 'sol-real-01' }]));
      expect(lerRequestsDoStorage()?.map((r) => r.id)).toEqual(['sol-real-01']);

      localStorage.setItem(STORAGE_KEY_REQUESTS, JSON.stringify([{ id: 'sol-seed-001' }]));
      expect(lerRequestsDoStorage()).toBeNull();
    });
  });

  it('carrega solicitações, centros de custo e tetos da API', () => {
    service.load();
    expect(service.loadState()).toBe('carregando');

    responderCarga();

    expect(service.loadState()).toBe('pronto');
    expect(service.requests()).toHaveLength(1);
    expect(service.requests()[0].centroCustoNome).toBe('Clínica Centro');
    expect(service.costCenters()).toEqual([{ id: 'cc-clinica-centro', code: 'CC-CENTRO', nome: 'Clínica Centro' }]);
    expect(service.stats()).toMatchObject({ total: 1, pendentes: 1, pendentesValorTotal: 3200 });
  });

  it('mostra a lista mesmo se centros de custo e tetos falharem', () => {
    service.load();
    http.expectOne('/api/solicitacoes?page=1&limit=50').flush([solicitacaoDaApi()]);
    http.expectOne('/api/centros-custo').flush({}, { status: 403, statusText: 'Forbidden' });
    http.expectOne('/api/alcadas/tetos').flush({}, { status: 500, statusText: 'Erro' });

    expect(service.loadState()).toBe('pronto');
    expect(service.requests()[0].centroCustoNome).toBe('cc-clinica-centro');
  });

  it('RNF08: guarda a mensagem quando a lista falha', () => {
    service.load();
    http.expectOne('/api/centros-custo').flush([]);
    http.expectOne('/api/alcadas/tetos').flush([]);
    http.expectOne('/api/solicitacoes?page=1&limit=50').flush(
      { statusCode: 500, message: 'Firestore indisponível.' },
      { status: 500, statusText: 'Erro' },
    );

    expect(service.loadState()).toBe('erro');
    expect(service.loadError()).toBe('Firestore indisponível.');
  });

  describe('API acordando (cold start do Render)', () => {
    const URL = '/api/solicitacoes?page=1&limit=50';
    const responderComplementares = () => {
      http.expectOne('/api/centros-custo').flush([]);
      http.expectOne('/api/alcadas/tetos').flush([]);
    };

    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('avisa da demora depois de 3s e limpa o aviso quando a lista chega', () => {
      service.load();
      expect(service.demorando()).toBe(false);

      jest.advanceTimersByTime(3_000);
      expect(service.demorando()).toBe(true);
      expect(service.loadState()).toBe('carregando');

      responderCarga();
      expect(service.demorando()).toBe(false);
      expect(service.loadState()).toBe('pronto');
    });

    it('repete a busca quando a API ainda não responde e carrega sem virar erro', () => {
      service.load();
      responderComplementares();
      http.expectOne(URL).error(new ProgressEvent('error')); // status 0: API dormindo
      expect(service.loadState()).toBe('carregando');

      jest.advanceTimersByTime(5_000);
      http.expectOne(URL).flush({}, { status: 503, statusText: 'Service Unavailable' });
      expect(service.loadState()).toBe('carregando');

      jest.advanceTimersByTime(5_000);
      http.expectOne(URL).flush([solicitacaoDaApi()]);
      expect(service.loadState()).toBe('pronto');
      expect(service.requests()).toHaveLength(1);
    });

    it('cancela a tentativa que passa de 90s e tenta de novo', () => {
      service.load();
      responderComplementares();
      const primeira = http.expectOne(URL);

      jest.advanceTimersByTime(90_000);
      expect(primeira.cancelled).toBe(true);
      expect(service.loadState()).toBe('carregando');

      jest.advanceTimersByTime(5_000);
      http.expectOne(URL).flush([solicitacaoDaApi()]);
      expect(service.loadState()).toBe('pronto');
    });

    it('mostra o erro só depois de esgotar as 3 tentativas', () => {
      service.load();
      responderComplementares();
      http.expectOne(URL).error(new ProgressEvent('error'));
      jest.advanceTimersByTime(5_000);
      http.expectOne(URL).error(new ProgressEvent('error'));
      jest.advanceTimersByTime(5_000);
      http.expectOne(URL).error(new ProgressEvent('error'));

      expect(service.loadState()).toBe('erro');
      expect(service.loadError()).toContain('conectar à API');
      expect(service.demorando()).toBe(false);
      jest.advanceTimersByTime(60_000);
      http.expectNone(URL);
    });

    it('"Tentar novamente" cancela a carga anterior em vez de duplicar', () => {
      service.load();
      const anterior = http.expectOne(URL);
      responderComplementares();

      service.load();
      expect(anterior.cancelled).toBe(true);
      responderCarga();
      expect(service.loadState()).toBe('pronto');
    });
  });

  it('T01: cria a solicitação e coloca no topo da lista', () => {
    service.load();
    responderCarga();

    let criada: RequestItem | undefined;
    service
      .create({ centroCustoId: 'cc-clinica-centro', categoria: 'EQUIPAMENTOS', valor: 900, justificativa: 'Monitor' })
      .subscribe((item) => (criada = item));

    const req = http.expectOne('/api/solicitacoes');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({ centroCustoId: 'cc-clinica-centro', categoria: 'EQUIPAMENTOS', valor: 900, justificativa: 'Monitor' });
    req.flush(solicitacaoDaApi({ id: 'sol-002', categoria: 'EQUIPAMENTOS', valor: 900 }));

    expect(criada?.id).toBe('sol-002');
    expect(service.requests().map((r) => r.id)).toEqual(['sol-002', 'sol-001']);
  });

  it('CA-05.1: aprova enviando a versão lida e atualiza o item', () => {
    service.load();
    responderCarga();
    const [pendente] = service.requests();

    service.decide(pendente, 'aprovar').subscribe();

    const req = http.expectOne('/api/solicitacoes/sol-001/aprovar');
    expect(req.request.body).toEqual({ versao: 1 });
    req.flush(solicitacaoDaApi({ status: 'APROVADA', versao: 2 }));

    expect(service.requests()[0]).toMatchObject({ status: 'APROVADA', versao: 2 });
  });

  it('CA-03.2: rejeita enviando o motivo', () => {
    service.load();
    responderCarga();

    service.decide(service.requests()[0], 'rejeitar', 'Fora do orçamento').subscribe();

    const req = http.expectOne('/api/solicitacoes/sol-001/rejeitar');
    expect(req.request.body).toEqual({ versao: 1, motivo: 'Fora do orçamento' });
    req.flush(solicitacaoDaApi({ status: 'REJEITADA', versao: 2 }));
  });

  it('US-07: busca a trilha e converte em etapas', () => {
    let nomes: string[] = [];
    service.loadTrail('sol-001').subscribe((etapas) => (nomes = etapas.map((e) => e.nome)));

    http.expectOne('/api/solicitacoes/sol-001/trilha').flush([eloDaApi({ sequencia: 1 })]);

    expect(nomes).toEqual(['Solicitação criada']);
  });

  describe('Polling Inteligente (Abordagem 1)', () => {
    it('loadSilent(): carrega silenciosamente sem alterar loadState para carregando', () => {
      service.load();
      responderCarga();
      expect(service.loadState()).toBe('pronto');

      let resultado: RequestItem[] = [];
      service.loadSilent().subscribe((itens) => (resultado = itens));

      // loadState deve permanecer 'pronto' durante a requisição silenciosa
      expect(service.loadState()).toBe('pronto');

      http
        .expectOne('/api/solicitacoes?page=1&limit=50')
        .flush([solicitacaoDaApi({ id: 'sol-001', status: 'PENDENTE' })]);

      expect(service.loadState()).toBe('pronto');
      expect(resultado).toHaveLength(1);
    });

    it('loadSilent(): detecta transição de PENDENTE para APROVADA e emite em statusEvents$', () => {
      service.load();
      responderCarga([solicitacaoDaApi({ id: 'sol-001', codigo: '#SOL-001', status: 'PENDENTE' })]);

      const eventos: RequestStatusChangeEvent[] = [];
      const sub = service.statusEvents$.subscribe((ev) => eventos.push(ev));

      service.loadSilent().subscribe();
      http
        .expectOne('/api/solicitacoes?page=1&limit=50')
        .flush([solicitacaoDaApi({ id: 'sol-001', codigo: '#SOL-001', status: 'APROVADA', versao: 2 })]);

      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({
        type: 'APROVADA',
        statusAnterior: 'PENDENTE',
      });
      expect(eventos[0].request.id).toBe('sol-001');
      expect(eventos[0].request.status).toBe('APROVADA');
      sub.unsubscribe();
    });

    it('loadSilent(): detecta transição para REJEITADA e EM_AJUSTE', () => {
      service.load();
      responderCarga([
        solicitacaoDaApi({ id: 'sol-001', codigo: '#SOL-001', status: 'PENDENTE' }),
        solicitacaoDaApi({ id: 'sol-002', codigo: '#SOL-002', status: 'PENDENTE' }),
      ]);

      const eventos: RequestStatusChangeEvent[] = [];
      const sub = service.statusEvents$.subscribe((ev) => eventos.push(ev));

      service.loadSilent().subscribe();
      http
        .expectOne('/api/solicitacoes?page=1&limit=50')
        .flush([
          solicitacaoDaApi({ id: 'sol-001', codigo: '#SOL-001', status: 'REJEITADA', versao: 2 }),
          solicitacaoDaApi({ id: 'sol-002', codigo: '#SOL-002', status: 'EM_AJUSTE', versao: 2 }),
        ]);

      expect(eventos).toHaveLength(2);
      expect(eventos[0].type).toBe('REJEITADA');
      expect(eventos[1].type).toBe('EM_AJUSTE');
      sub.unsubscribe();
    });

    it('loadSilent(): detecta nova solicitação pendente que ingressa na esteira', () => {
      service.load();
      responderCarga([solicitacaoDaApi({ id: 'sol-001', codigo: '#SOL-001', status: 'PENDENTE' })]);

      const eventos: RequestStatusChangeEvent[] = [];
      const sub = service.statusEvents$.subscribe((ev) => eventos.push(ev));

      service.loadSilent().subscribe();
      http
        .expectOne('/api/solicitacoes?page=1&limit=50')
        .flush([
          solicitacaoDaApi({ id: 'sol-001', codigo: '#SOL-001', status: 'PENDENTE' }),
          solicitacaoDaApi({ id: 'sol-999', codigo: '#SOL-999', status: 'PENDENTE' }),
        ]);

      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({
        type: 'NOVA',
      });
      expect(eventos[0].request.id).toBe('sol-999');
      sub.unsubscribe();
    });

    it('startPolling() e stopPolling(): controlam o ciclo de vida da subscrição de polling', () => {
      expect(service.isPolling).toBe(false);

      service.startPolling(5000);
      expect(service.isPolling).toBe(true);

      // Chamar startPolling novamente reutiliza a mesma subscription (incrementa contador)
      service.startPolling(5000);
      expect(service.isPolling).toBe(true);

      // Primeiro stopPolling apenas decrementa
      service.stopPolling();
      expect(service.isPolling).toBe(true);

      // Segundo stopPolling encerra a subscription
      service.stopPolling();
      expect(service.isPolling).toBe(false);
    });

    it('loadCostCenters(): busca centros de custo da API e atualiza o sinal costCenters (CA-01.3 / BUG-004)', () => {
      let resultado: unknown[] = [];
      service.loadCostCenters().subscribe((ccs) => (resultado = ccs));

      http.expectOne('/api/centros-custo').flush([
        { id: 'cc-novo', tenantId: 'startop', code: 'CC-NOVO', name: 'Novo Centro', isActive: true, createdAt: '', updatedAt: '' },
      ]);

      expect(resultado).toHaveLength(1);
      expect(service.costCenters()).toEqual([
        { id: 'cc-novo', code: 'CC-NOVO', nome: 'Novo Centro', departamento: 'Novo Centro' },
      ]);
    });
  });

  describe('Motor de Governança e Regras Automáticas (#89)', () => {
    it('aprova automaticamente na governança solicitação dentro do teto e define status PENDENTE', () => {
      const criada = service.createRequest({
        titulo: 'Notebook para Engenharia',
        categoria: 'EQUIPAMENTOS',
        centroCustoId: 'cc-ti',
        valor: 12000,
        justificativa: 'Equipamento necessário para desenvolvedor sênior.',
      });

      expect(criada.status).toBe('PENDENTE');
      expect(criada.statusLabel).toBe('Em análise');
      expect(criada.alertaRisco).toBeNull();
      expect(criada.fluxoDestinado.etapas[1].status).toBe('CONCLUIDA');
      expect(criada.fluxoDestinado.etapas[2].status).toBe('EM_ANALISE');
    });

    it('reprova automaticamente na etapa de governança solicitação que excede o teto de R$ 15.000', () => {
      const criada = service.createRequest({
        titulo: 'Servidor GPU para Treinamento de IA',
        categoria: 'EQUIPAMENTOS',
        centroCustoId: 'cc-ti',
        valor: 35000,
        justificativa: 'Infraestrutura de deep learning para processamento de modelos.',
      });

      expect(criada.status).toBe('EM_AJUSTE');
      expect(criada.statusLabel).toBe('Ajuste solicitado');
      expect(criada.alertaRisco).toContain('Teto de Alçada Excedido');
      expect(criada.alertaRisco).toContain('35.000');
      expect(criada.alertaRisco).toContain('15.000');
      expect(criada.fluxoDestinado.etapaAtualNome).toBe('Aguardando ajuste do solicitante');
      expect(criada.fluxoDestinado.etapas[1].status).toBe('AJUSTE');
      expect(criada.fluxoDestinado.etapas[2].status).toBe('PENDENTE'); // Bloqueada para o gerente
    });

    it('reavalia o fluxo ao atualizar o valor e promove para PENDENTE quando corrigido abaixo do teto', () => {
      const criada = service.createRequest({
        titulo: 'Monitor Ultrawide Pro',
        categoria: 'EQUIPAMENTOS',
        centroCustoId: 'cc-ti',
        valor: 25000, // Acima do teto de 15.000
        justificativa: 'Monitor para arquitetura.',
      });

      expect(criada.status).toBe('EM_AJUSTE');

      // Solicitante ajusta o valor no modal de edição para R$ 14.000 (dentro do teto)
      const atualizada = service.updateRequest(criada.id, {
        valor: 14000,
        descricao: 'Valor renegociado com fornecedor Dell para R$ 14.000.',
      });

      expect(atualizada).not.toBeNull();
      expect(atualizada?.status).toBe('PENDENTE');
      expect(atualizada?.statusLabel).toBe('Em análise');
      expect(atualizada?.alertaRisco).toBeNull();
      expect(atualizada?.fluxoDestinado.etapaAtualNumero).toBe(3);
      expect(atualizada?.fluxoDestinado.etapas[1].status).toBe('CONCLUIDA');
      expect(atualizada?.fluxoDestinado.etapas[2].status).toBe('EM_ANALISE');
    });
  });

  describe('#116: aprovação alimenta "Últimas Deliberações Assinadas"', () => {
    beforeEach(() => localStorage.clear());
    afterEach(() => localStorage.clear());

    it('assina com o nome e cargo de quem está logado e registra no histórico do perfil', () => {
      const settings = TestBed.inject(SettingsService);
      settings.updateUserProfile({ fullName: 'Ana Clara Guimarães', jobTitle: 'Diretora Financeira' });

      service.load();
      responderCarga([solicitacaoDaApi({ id: 'sol-001', codigo: '#SOL-001', status: 'PENDENTE' })]);
      const solicitacao = service.requests()[0];

      expect(service.approveRequest('sol-001', 'data:image/png;base64,rubrica')).toBe(true);

      const etapaAssinada = service.requests()[0].fluxoDestinado.etapas.find((e) => e.assinatura);
      expect(etapaAssinada?.assinatura?.signatario).toBe('Ana Clara Guimarães');
      expect(etapaAssinada?.assinatura?.cargo).toBe('Diretora Financeira');

      const [registro] = settings.userProfile().recentApprovals;
      expect(registro).toMatchObject({
        code: '#SOL-001',
        title: solicitacao.titulo,
        amount: solicitacao.valor,
        action: 'APROVADA',
        hash: etapaAssinada?.assinatura?.hashSha256,
      });
    });

    it('não registra nada quando a solicitação não existe', () => {
      const settings = TestBed.inject(SettingsService);
      expect(service.approveRequest('nao-existe')).toBe(false);
      expect(settings.userProfile().recentApprovals).toEqual([]);
    });
  });
});
