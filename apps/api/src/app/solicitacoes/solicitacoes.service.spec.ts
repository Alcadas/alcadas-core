import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { SolicitacoesService } from './solicitacoes.service';
import { SolicitacaoValidator } from './solicitacao.validator';
import { SOLICITACOES_REPOSITORY } from './solicitacoes.repository';
import { CriarSolicitacaoDto } from './dto/criar-solicitacao.dto';
import { FirestoreService } from '../database/firestore.service';
import { previaDeAprovadores } from '@alcadas-core/models';

describe('SolicitacoesService', () => {
  let service: SolicitacoesService;
  let validadorMock: Record<string, jest.Mock>;
  let repositoryMock: Record<string, jest.Mock>;

  beforeEach(async () => {
    validadorMock = { validarCriacao: jest.fn() };
    repositoryMock = { 
      salvarComTrilha: jest.fn().mockResolvedValue(undefined),
      listarPorTenant: jest.fn().mockResolvedValue([]),
      buscarPorId: jest.fn().mockResolvedValue(null),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SolicitacoesService,
        { provide: SolicitacaoValidator, useValue: validadorMock },
        { provide: SOLICITACOES_REPOSITORY, useValue: repositoryMock },
      ],
    }).compile();

    service = module.get<SolicitacoesService>(SolicitacoesService);
  });

  it('deve criar uma solicitação com status PENDENTE e gerar elo da trilha', async () => {
    const dto = {
      centroCustoId: 'CC-01',
      valor: 500,
      categoria: 'SERVICOS_TERCEIROS',
    } as CriarSolicitacaoDto;

    const result = await service.criarSolicitacao(dto, 'tenant-123', 'user-456');

    expect(validadorMock.validarCriacao).toHaveBeenCalledWith(dto);
    expect(result.status).toBe('PENDENTE');
    expect(result.versao).toBe(1);
    expect(result.tenantId).toBe('tenant-123');
    
    expect(repositoryMock.salvarComTrilha).toHaveBeenCalledTimes(1);
  });

  it('US-07: grava o elo de criação no formato da trilha (sequência 1, CRIACAO_SOLICITACAO)', async () => {
    const dto = { centroCustoId: 'CC-01', valor: 500, categoria: 'SERVICOS_TERCEIROS' } as CriarSolicitacaoDto;

    await service.criarSolicitacao(dto, 'tenant-123', 'user-456');

    const [, elo] = repositoryMock.salvarComTrilha.mock.calls[0];
    expect(elo).toMatchObject({ sequencia: 1, tipoEvento: 'CRIACAO_SOLICITACAO', authorId: 'user-456' });
  });

  it('repassa a paginação e o filtro de status ao repositório', async () => {
    await service.listarPorTenant('tenant-123', { page: 2, limit: 20, status: 'PENDENTE' });

    expect(repositoryMock.listarPorTenant).toHaveBeenCalledWith('tenant-123', { page: 2, limit: 20, status: 'PENDENTE' });
  });

  describe('Associação automática de fluxos de aprovação (Issue #66)', () => {
    it('associa solicitação de até R$ 1.000 ao fluxo N1 de 1 etapa', async () => {
      const dto = {
        centroCustoId: 'CC-01',
        valor: 800,
        categoria: 'MATERIAL_ESCRITORIO',
      } as CriarSolicitacaoDto;

      const result = await service.criarSolicitacao(dto, 'tenant-123', 'user-456');

      expect(result.fluxoId).toBe('tier-n1');
      expect(result.totalEtapas).toBe(1);
      expect(result.etapaAtual).toBe(1);
      expect(result.aprovadorEsperadoPapel).toBe('APROVADOR_N1');
    });

    it('associa solicitação de R$ 2.500 ao fluxo N2 de 2 etapas com início em N1', async () => {
      const dto = {
        centroCustoId: 'CC-01',
        valor: 2500,
        categoria: 'SERVICOS_TERCEIROS',
      } as CriarSolicitacaoDto;

      const result = await service.criarSolicitacao(dto, 'tenant-123', 'user-456');

      expect(result.fluxoId).toBe('tier-n2');
      expect(result.totalEtapas).toBe(2);
      expect(result.etapaAtual).toBe(1);
      expect(result.aprovadorEsperadoPapel).toBe('APROVADOR_N1');
    });

    it('associa solicitação de R$ 15.000 ao fluxo N3 de 3 etapas com início em N1', async () => {
      const dto = {
        centroCustoId: 'CC-01',
        valor: 15000,
        categoria: 'EQUIPAMENTOS',
      } as CriarSolicitacaoDto;

      const result = await service.criarSolicitacao(dto, 'tenant-123', 'user-456');

      expect(result.fluxoId).toBe('tier-n3');
      expect(result.totalEtapas).toBe(3);
      expect(result.etapaAtual).toBe(1);
      expect(result.aprovadorEsperadoPapel).toBe('APROVADOR_N1');
    });

    it.each([500, 1000, 1000.01, 5000, 5000.01, 15000])(
      '#179: a prévia de aprovadores do navegador bate com as etapas gravadas pela API (R$ %s)',
      async (valor) => {
        const dto = { centroCustoId: 'CC-01', valor, categoria: 'EQUIPAMENTOS' } as CriarSolicitacaoDto;

        const result = await service.criarSolicitacao(dto, 'tenant-123', 'user-456');

        expect(previaDeAprovadores(valor)).toHaveLength(result.totalEtapas);
      },
    );

    it('impede solicitante do RH de criar solicitação para centro de custo de outra área (HTTP 403)', async () => {
      const dto = {
        centroCustoId: 'CC-FIN-01',
        valor: 1500,
        categoria: 'EQUIPAMENTOS',
      } as CriarSolicitacaoDto;

      const usuarioRH = {
        uid: 'user-rh',
        tenantId: 'tenant-123',
        papeis: ['SOLICITANTE'],
        costCenterId: 'CC-RH-103',
        departmentId: 'dep-rh',
      };

      await expect(
        service.criarSolicitacao(dto, 'tenant-123', 'user-rh', usuarioRH),
      ).rejects.toThrow('O solicitante só pode submeter solicitações para o centro de custo do seu próprio departamento.');
    });

    it('permite solicitante do RH criar solicitação para o centro de custo do próprio departamento', async () => {
      const dto = {
        centroCustoId: 'CC-RH-103',
        valor: 1500,
        categoria: 'EQUIPAMENTOS',
      } as CriarSolicitacaoDto;

      const usuarioRH = {
        uid: 'user-rh',
        tenantId: 'tenant-123',
        papeis: ['SOLICITANTE'],
        costCenterId: 'CC-RH-103',
        departmentId: 'dep-rh',
      };

      const result = await service.criarSolicitacao(dto, 'tenant-123', 'user-rh', usuarioRH);
      expect(result.centroCustoId).toBe('CC-RH-103');
    });

    it('permite administrador global criar solicitação para qualquer centro de custo', async () => {
      const dto = {
        centroCustoId: 'CC-FIN-01',
        valor: 1500,
        categoria: 'EQUIPAMENTOS',
      } as CriarSolicitacaoDto;

      const usuarioAdmin = {
        uid: 'user-admin',
        tenantId: 'tenant-123',
        papeis: ['ADMIN'],
        costCenterId: 'CC-RH-103',
        departmentId: 'dep-rh',
      };

      const result = await service.criarSolicitacao(dto, 'tenant-123', 'user-admin', usuarioAdmin);
      expect(result.centroCustoId).toBe('CC-FIN-01');
    });
  });

  describe('Categoria → fluxo da solicitação (#119)', () => {
    const fluxos = [
      { id: 'ALC-104', title: 'Equipamentos de TI', status: 'ACTIVE', category: 'EQUIPAMENTOS', ceilingAmount: 20000, locationOrCenter: 'CC-TI-01 · TI' },
      { id: 'ALC-105', title: 'Equipamentos do RH', status: 'ACTIVE', category: 'EQUIPAMENTOS', ceilingAmount: 3000, locationOrCenter: 'CC-RH-103 · RH' },
      { id: 'ALC-102', title: 'Serviços de Terceiros', status: 'ACTIVE', category: 'SERVICOS_TERCEIROS', ceilingAmount: 8000 },
      { id: 'ALC-900', title: 'Material em rascunho', status: 'DRAFT', category: 'MATERIAL_ESCRITORIO' },
    ];
    let comFluxos: SolicitacoesService;

    beforeEach(async () => {
      const firestoreMock = {
        listTenantCollection: jest.fn().mockResolvedValue(fluxos),
        getTenantDocument: jest.fn().mockResolvedValue({ active: true }),
      };
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          SolicitacoesService,
          { provide: SolicitacaoValidator, useValue: validadorMock },
          { provide: SOLICITACOES_REPOSITORY, useValue: repositoryMock },
          { provide: FirestoreService, useValue: firestoreMock },
        ],
      }).compile();
      comFluxos = module.get(SolicitacoesService);
    });

    it.each([
      ['EQUIPAMENTOS', 'CC-TI-01', 'ALC-104'],
      ['SERVICOS_TERCEIROS', 'CC-TI-01', 'ALC-102'],
    ])('solicitação de %s cai na regra da própria categoria', async (categoria, centroCustoId, esperado) => {
      const dto = { centroCustoId, valor: 1500, categoria } as CriarSolicitacaoDto;

      const result = await comFluxos.criarSolicitacao(dto, 'tenant-123', 'user-456');

      expect(result.fluxoId).toBe(esperado);
      expect(result.origemFluxo).toBe('CATEGORIA');
    });

    it.each([50, 2500, 20000])(
      'CA-02.2 (#194): regra sem nós com 4 etapas segue a faixa de valor (R$ %s), igual à prévia',
      async (valor) => {
        fluxos.push({
          id: 'ALC-LEGADO',
          title: 'Material legado',
          status: 'ACTIVE',
          category: 'MATERIAL_ESCRITORIO',
          steps: [{}, {}, {}, {}],
        } as (typeof fluxos)[number]);
        try {
          const dto = { centroCustoId: 'CC-01', valor, categoria: 'MATERIAL_ESCRITORIO' } as CriarSolicitacaoDto;

          const result = await comFluxos.criarSolicitacao(dto, 'tenant-123', 'user-456');

          expect(result.fluxoId).toBe('ALC-LEGADO');
          expect(result.totalEtapas).toBe(valor > 5000 ? 3 : valor > 1000 ? 2 : 1);
          expect(previaDeAprovadores(valor, 4)).toHaveLength(result.totalEtapas);
        } finally {
          fluxos.pop();
        }
      },
    );

    it('com dois fluxos na categoria, vale o do centro de custo da solicitação', async () => {
      const dto = { centroCustoId: 'CC-RH-103', valor: 1500, categoria: 'EQUIPAMENTOS' } as CriarSolicitacaoDto;

      const result = await comFluxos.criarSolicitacao(dto, 'tenant-123', 'user-456');

      expect(result.fluxoId).toBe('ALC-105');
    });

    it('categoria sem regra ativa não bloqueia: segue a esteira padrão por faixas', async () => {
      const dto = { centroCustoId: 'CC-01', valor: 800, categoria: 'MATERIAL_ESCRITORIO' } as CriarSolicitacaoDto;

      const result = await comFluxos.criarSolicitacao(dto, 'tenant-123', 'user-456');

      expect(result.fluxoId).toBe('tier-n1');
      expect(result.origemFluxo).toBe('PADRAO');
      expect(result.status).toBe('PENDENTE');
    });

    it('aplica o teto do fluxo da categoria, e não o de outra categoria', async () => {
      const dto = { centroCustoId: 'CC-01', valor: 9000, categoria: 'SERVICOS_TERCEIROS' } as CriarSolicitacaoDto;

      const result = await comFluxos.criarSolicitacao(dto, 'tenant-123', 'user-456');

      expect(result.fluxoId).toBe('ALC-102');
      expect(result.status).toBe('EM_AJUSTE');
    });

    it('ignora fluxoId enviado pelo cliente: a categoria decide o fluxo', async () => {
      const dto = {
        centroCustoId: 'CC-01',
        valor: 9000,
        categoria: 'SERVICOS_TERCEIROS',
        fluxoId: 'ALC-104',
        fluxoNome: 'Equipamentos de TI',
      } as CriarSolicitacaoDto;

      const result = await comFluxos.criarSolicitacao(dto, 'tenant-123', 'user-456');

      expect(result.fluxoId).toBe('ALC-102');
    });

    it('interpreta os nós do fluxo: faixa de valor define aprovador, etapasFluxo, quórum e SLA', async () => {
      const fluxosComNos = [
        {
          id: 'ALC-TI-NOS',
          title: 'Equipamentos TI Inteligente',
          status: 'ACTIVE',
          category: 'EQUIPAMENTOS',
          department: 'Tecnologia & Infraestrutura',
          nodes: [
            { id: 'n1', type: 'CONDITION_VALUE', title: 'Teto Faixa 1', config: { operator: '<=', valueMin: 0, valueMax: 15000 } },
            { id: 'n2', type: 'APPROVER', title: 'Gerente', config: { approverRole: 'GERENTE', quorum: 'DUPLO' } },
            { id: 'n3', type: 'CONDITION_VALUE', title: 'Teto Faixa 2', config: { operator: '<=', valueMin: 15000.01, valueMax: 50000 } },
            { id: 'n4', type: 'APPROVER', title: 'Diretor', config: { approverRole: 'DIRETOR', quorum: 'DUPLO' } },
            { id: 'n5', type: 'SLA_TIMER', title: 'SLA 48h', config: { slaHours: 48 } },
          ],
        },
      ];
      const firestoreNosMock = {
        listTenantCollection: jest.fn().mockResolvedValue(fluxosComNos),
        getTenantDocument: jest.fn().mockResolvedValue({ active: true, department: 'Tecnologia & Infraestrutura' }),
      };
      const module = await Test.createTestingModule({
        providers: [
          SolicitacoesService,
          { provide: SolicitacaoValidator, useValue: validadorMock },
          { provide: SOLICITACOES_REPOSITORY, useValue: repositoryMock },
          { provide: FirestoreService, useValue: firestoreNosMock },
        ],
      }).compile();
      const svc = module.get(SolicitacoesService);

      const ate15k = await svc.criarSolicitacao(
        { centroCustoId: 'CC-TI-01', valor: 10000, categoria: 'EQUIPAMENTOS' } as CriarSolicitacaoDto,
        'tenant-123',
        'user-456',
      );
      expect(ate15k.status).toBe('PENDENTE');
      expect(ate15k.totalEtapas).toBe(1);
      expect(ate15k.aprovadorEsperadoPapel).toBe('APROVADOR_N2');
      expect(ate15k.aprovadorEsperadoNivel).toBe('N2');
      expect(ate15k.etapasFluxo).toEqual(['APROVADOR_N2']);
      expect(ate15k.quorumFluxo).toBe('DUPLO');
      expect(ate15k.slaHoras).toBe(48);

      const acima15k = await svc.criarSolicitacao(
        { centroCustoId: 'CC-TI-01', valor: 25000, categoria: 'EQUIPAMENTOS' } as CriarSolicitacaoDto,
        'tenant-123',
        'user-456',
      );
      expect(acima15k.status).toBe('PENDENTE');
      expect(acima15k.totalEtapas).toBe(2);
      expect(acima15k.etapasFluxo).toEqual(['APROVADOR_N2', 'DIRETOR_CFO']);

      const acima50k = await svc.criarSolicitacao(
        { centroCustoId: 'CC-TI-01', valor: 60000, categoria: 'EQUIPAMENTOS' } as CriarSolicitacaoDto,
        'tenant-123',
        'user-456',
      );
      expect(acima50k.status).toBe('EM_AJUSTE');
      expect(acima50k.tetoMaximo).toBe(50000);
    });

    it('resolve fluxo específico do departamento usando o nome em cost_centers mesmo quando usuario.departmentId é um ID técnico', async () => {
      const fluxos = [
        {
          id: 'FLX-TI-01',
          title: 'Aquisição de TI & Hardware',
          category: 'EQUIPAMENTOS',
          department: 'Tecnologia & Infraestrutura',
          status: 'ACTIVE',
          ceilingAmount: 75000,
          nodes: [
            { id: 'n1', type: 'CONDITION_VALUE', config: { valueMin: 0, valueMax: 75000 } },
            { id: 'n2', type: 'APPROVER', config: { approverRole: 'GERENTE', quorum: 'UNICO' } },
          ],
        },
      ];

      const module: TestingModule = await Test.createTestingModule({
        providers: [
          SolicitacoesService,
          { provide: SolicitacaoValidator, useValue: validadorMock },
          { provide: SOLICITACOES_REPOSITORY, useValue: repositoryMock },
          {
            provide: FirestoreService,
            useValue: {
              listTenantCollection: jest.fn().mockResolvedValue(fluxos),
              getTenantDocument: jest.fn().mockResolvedValue({
                id: 'dep-ti',
                active: true,
                department: 'Tecnologia & Infraestrutura',
              }),
            },
          },
        ],
      }).compile();
      const svc = module.get(SolicitacoesService);

      const criada = await svc.criarSolicitacao(
        { centroCustoId: 'dep-ti', valor: 12000, categoria: 'EQUIPAMENTOS' } as CriarSolicitacaoDto,
        'tenant-123',
        'user-456',
        {
          uid: 'user-456',
          tenantId: 'tenant-123',
          papeis: ['SOLICITANTE'],
          departmentId: 'dep-ti',
          costCenterId: 'dep-ti',
        } as never,
      );

      expect(criada.origemFluxo).toBe('CATEGORIA');
      expect(criada.fluxoId).toBe('FLX-TI-01');
      expect(criada.etapasFluxo).toEqual(['APROVADOR_N2']);
    });
  });

  describe('CA-02.1: centro de custo precisa existir e estar ativo no tenant (#169)', () => {
    const centros: Record<string, Record<string, unknown>> = {
      'cc-ativo': { id: 'cc-ativo', active: true },
      'cc-cadastro-inativo': { id: 'cc-cadastro-inativo', isActive: false },
      'cc-sync-inativo': { id: 'cc-sync-inativo', active: false },
    };
    let comCentros: SolicitacoesService;
    let getTenantDocument: jest.Mock;

    beforeEach(async () => {
      getTenantDocument = jest.fn(async (_tenant: string, colecao: string, id: string) =>
        colecao === 'cost_centers' ? (centros[id] ?? null) : null,
      );
      const module: TestingModule = await Test.createTestingModule({
        providers: [
          SolicitacoesService,
          { provide: SolicitacaoValidator, useValue: validadorMock },
          { provide: SOLICITACOES_REPOSITORY, useValue: repositoryMock },
          {
            provide: FirestoreService,
            useValue: { listTenantCollection: jest.fn().mockResolvedValue([]), getTenantDocument },
          },
        ],
      }).compile();
      comCentros = module.get(SolicitacoesService);
    });

    const dto = (centroCustoId: string) =>
      ({ centroCustoId, valor: 500, categoria: 'MATERIAL_ESCRITORIO' }) as CriarSolicitacaoDto;

    it('aceita um centro de custo ativo do próprio tenant', async () => {
      const result = await comCentros.criarSolicitacao(dto('cc-ativo'), 'tenant-123', 'user-456');

      expect(result.centroCustoId).toBe('cc-ativo');
      expect(getTenantDocument).toHaveBeenCalledWith('tenant-123', 'cost_centers', 'cc-ativo');
    });

    it('recusa com 400 um centro de custo que não existe no tenant e não grava nada', async () => {
      await expect(
        comCentros.criarSolicitacao(dto('cc-inventado'), 'tenant-123', 'user-456'),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        comCentros.criarSolicitacao(dto('cc-inventado'), 'tenant-123', 'user-456'),
      ).rejects.toThrow(/centroCustoId/);
      expect(repositoryMock.salvarComTrilha).not.toHaveBeenCalled();
    });

    it.each(['cc-cadastro-inativo', 'cc-sync-inativo'])(
      'recusa com 400 o centro de custo inativo %s',
      async (centro) => {
        await expect(
          comCentros.criarSolicitacao(dto(centro), 'tenant-123', 'user-456'),
        ).rejects.toThrow('O centro de custo informado está inativo (CA-02.1).');
        expect(repositoryMock.salvarComTrilha).not.toHaveBeenCalled();
      },
    );
  });

  describe('obterPorId (BUG-002 / RNF07)', () => {
    it('deve retornar a solicitação quando encontrada', async () => {
      const mockDoc = { id: 'sol-1', tenantId: 'tenant-123', status: 'PENDENTE' };
      repositoryMock['buscarPorId'].mockResolvedValue(mockDoc);

      const result = await service.obterPorId('tenant-123', 'sol-1');

      expect(repositoryMock['buscarPorId']).toHaveBeenCalledWith('tenant-123', 'sol-1');
      expect(result).toEqual(mockDoc);
    });

    it('deve lançar NotFoundException quando a solicitação não for encontrada', async () => {
      repositoryMock['buscarPorId'].mockResolvedValue(null);

      await expect(service.obterPorId('tenant-123', 'sol-inexistente')).rejects.toThrow('Solicitação não encontrada.');
    });
  });
});