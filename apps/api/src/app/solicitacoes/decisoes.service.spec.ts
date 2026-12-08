import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { AuthenticatedUser } from '@alcadas-core/models';
import { AuditoriaService } from '../auditoria/auditoria.service';
import { FirestoreService } from '../database/firestore.service';
import { MaquinaEstadosService } from './maquina-estados.service';
import { DecisoesService } from './decisoes.service';

// Porta sem serviço: o FirestoreService usa o store em memória (teste unitário, sem emulador).
process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:9';

const TENANT_A = 'startop';
const TENANT_B = 'empresa-b';

const ana: AuthenticatedUser = { userId: 'ana', tenantId: TENANT_A, role: 'SOLICITANTE' };
const coordenador: AuthenticatedUser = {
  userId: 'marcos',
  tenantId: TENANT_A,
  role: 'APROVADOR_N1',
  level: 'N1',
  maxApprovalLimit: 1000,
};
const gerente: AuthenticatedUser = {
  userId: 'carlos',
  tenantId: TENANT_A,
  role: 'APROVADOR_N2',
  level: 'N2',
  maxApprovalLimit: 5000,
};
const outroGerente: AuthenticatedUser = { ...gerente, userId: 'beatriz' };
const gerenteEmpresaB: AuthenticatedUser = { ...gerente, userId: 'zeca', tenantId: TENANT_B };

describe('DecisoesService — decisões via máquina de estados', () => {
  let firestore: FirestoreService;
  let auditoria: AuditoriaService;
  let service: DecisoesService;

  async function criarSolicitacao(id: string, valor: number, solicitanteId = 'ana') {
    await firestore.setTenantDocument(TENANT_A, 'requests', id, {
      id,
      tenantId: TENANT_A,
      centroCustoId: 'cc-clinica-centro',
      solicitanteId,
      valor,
      categoria: 'SERVICOS_TERCEIROS',
      justificativa: 'Manutenção do aparelho de raio-x da unidade Centro',
      status: 'PENDENTE',
      versao: 1,
      createdAt: '2026-10-27T10:00:00.000Z',
      updatedAt: '2026-10-27T10:00:00.000Z',
    });
  }

  beforeEach(() => {
    firestore = new FirestoreService();
    auditoria = new AuditoriaService(firestore);
    service = new DecisoesService(firestore, auditoria, new MaquinaEstadosService(firestore, auditoria));
  });

  it('T02: gerente aprova R$ 3.200,00 → APROVADA, versão 2 e elo APROVACAO', async () => {
    await criarSolicitacao('sol-1', 3200);

    const r = await service.aprovarSolicitacao(gerente, 'sol-1', { versao: 1 });

    expect(r).toMatchObject({ status: 'APROVADA', versao: 2, aprovadorId: 'carlos' });
    const trilha = await auditoria.getAuditTrail(TENANT_A, 'sol-1');
    expect(trilha[trilha.length - 1]).toMatchObject({ tipoEvento: 'APROVACAO', authorId: 'carlos' });
    expect(trilha[trilha.length - 1].payload).toMatchObject({ transicao: 'T02', de: 'PENDENTE', para: 'APROVADA' });
  });

  it('US-05 / CA-05.1: duas aprovações simultâneas → uma 200 e outra 409', async () => {
    await criarSolicitacao('sol-2', 3200);

    const resultados = await Promise.allSettled([
      service.aprovarSolicitacao(gerente, 'sol-2', { versao: 1 }),
      service.aprovarSolicitacao(outroGerente, 'sol-2', { versao: 1 }),
    ]);

    const ok = resultados.filter((r) => r.status === 'fulfilled');
    const falhas = resultados.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(falhas).toHaveLength(1);
    expect(falhas[0].reason).toBeInstanceOf(ConflictException);

    const trilha = await auditoria.getAuditTrail(TENANT_A, 'sol-2');
    expect(trilha.filter((e) => e.tipoEvento === 'APROVACAO')).toHaveLength(1);
  });

  it('N04: versão desatualizada → 409 e estado inalterado', async () => {
    await criarSolicitacao('sol-3', 3200);
    await expect(service.aprovarSolicitacao(gerente, 'sol-3', { versao: 7 })).rejects.toBeInstanceOf(
      ConflictException,
    );
    const atual = await firestore.getTenantDocument<{ status: string }>(TENANT_A, 'requests', 'sol-3');
    expect(atual?.status).toBe('PENDENTE');
  });

  it('CA-03.4: aprovar de novo uma solicitação APROVADA → 409', async () => {
    await criarSolicitacao('sol-4', 3200);
    await service.aprovarSolicitacao(gerente, 'sol-4', { versao: 1 });
    await expect(service.aprovarSolicitacao(gerente, 'sol-4', { versao: 2 })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('CA-03.1: valor acima do teto (R$ 7.500,00) → 403 e continua PENDENTE', async () => {
    await criarSolicitacao('sol-5', 7500);
    await expect(service.aprovarSolicitacao(gerente, 'sol-5', { versao: 1 })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const atual = await firestore.getTenantDocument<{ status: string }>(TENANT_A, 'requests', 'sol-5');
    expect(atual?.status).toBe('PENDENTE');
  });

  it('CA-04.1 / CA-04.3: autor tenta aprovar o próprio pedido → 403 e registro BLOQUEIO_SOD', async () => {
    await criarSolicitacao('sol-6', 3200, 'carlos');
    await expect(service.aprovarSolicitacao(gerente, 'sol-6', { versao: 1 })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    const trilha = await auditoria.getAuditTrail(TENANT_A, 'sol-6');
    expect(trilha.map((e) => e.tipoEvento)).toEqual(['BLOQUEIO_SOD']);
  });

  it('US-09: papel sem competência (SOLICITANTE) → 403', async () => {
    await criarSolicitacao('sol-7', 100, 'outra-pessoa');
    await expect(service.aprovarSolicitacao(ana, 'sol-7', { versao: 1 })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('CA-16.1: gerente da empresa B não enxerga solicitação da empresa A → 404', async () => {
    await criarSolicitacao('sol-8', 3200);
    await expect(service.aprovarSolicitacao(gerenteEmpresaB, 'sol-8', { versao: 1 })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it.each(['', '   '])('rejeita pedido de revisão com motivo "%s" antes de alterar o pedido', async (motivo) => {
    await criarSolicitacao('sol-revisao-sem-motivo', 3200);
    await expect(service.solicitarAjuste(gerente, 'sol-revisao-sem-motivo', { versao: 1, motivo }))
      .rejects.toBeInstanceOf(BadRequestException);
    const atual = await firestore.getTenantDocument<{ status: string; versao: number }>(
      TENANT_A, 'requests', 'sol-revisao-sem-motivo',
    );
    expect(atual).toMatchObject({ status: 'PENDENTE', versao: 1 });
  });

  it.each([
    ['', false],
    ['   ', false],
    ['Sem verba', false],
    ['Fora do orçamento', true],
  ])('CA-03.2: rejeitar com motivo "%s" → aceito=%s', async (motivo, aceito) => {
    await criarSolicitacao('sol-9', 3200);
    const chamada = service.rejeitarSolicitacao(gerente, 'sol-9', { versao: 1, motivo });
    if (aceito) {
      await expect(chamada).resolves.toMatchObject({ status: 'REJEITADA', motivoDecisao: motivo });
    } else {
      await expect(chamada).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('T04: pedir ajuste → EM_AJUSTE; aprovar a partir de EM_AJUSTE → 409', async () => {
    await criarSolicitacao('sol-10', 3200);
    const r = await service.solicitarAjuste(gerente, 'sol-10', {
      versao: 1,
      motivo: 'Anexar os três orçamentos comparativos',
    });
    expect(r.status).toBe('EM_AJUSTE');
    await expect(service.aprovarSolicitacao(gerente, 'sol-10', { versao: 2 })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  describe('T06: cancelamento pelo autor (#120)', () => {
    async function criarEmAjuste(id: string, solicitanteId = 'ana') {
      await criarSolicitacao(id, 3200, solicitanteId);
      await service.solicitarAjuste(gerente, id, { versao: 1, motivo: 'Anexar os três orçamentos comparativos' });
    }

    it('autor cancela EM_AJUSTE → REJEITADA, sem apagar, com elo REJEICAO de desistência', async () => {
      await criarEmAjuste('sol-t06-1');

      const r = await service.cancelarSolicitacao(ana, 'sol-t06-1', { versao: 2, motivo: 'Compra não é mais necessária' });

      expect(r).toMatchObject({ status: 'REJEITADA', versao: 3, decididoPorId: 'ana' });
      const atual = await firestore.getTenantDocument<{ status: string }>(TENANT_A, 'requests', 'sol-t06-1');
      expect(atual?.status).toBe('REJEITADA');
      const trilha = await auditoria.getAuditTrail(TENANT_A, 'sol-t06-1');
      expect(trilha[trilha.length - 1]).toMatchObject({ tipoEvento: 'REJEICAO', authorId: 'ana' });
      expect(trilha[trilha.length - 1].payload).toMatchObject({
        transicao: 'T06',
        de: 'EM_AJUSTE',
        para: 'REJEITADA',
        desistencia: true,
      });
    });

    it('quem não é o autor recebe 403 e nada muda', async () => {
      await criarEmAjuste('sol-t06-2', 'outra-pessoa');
      await expect(service.cancelarSolicitacao(ana, 'sol-t06-2', { versao: 2 })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      const atual = await firestore.getTenantDocument<{ status: string }>(TENANT_A, 'requests', 'sol-t06-2');
      expect(atual?.status).toBe('EM_AJUSTE');
    });

    it('cancelar uma solicitação PENDENTE → 409', async () => {
      await criarSolicitacao('sol-t06-3', 3200);
      await expect(service.cancelarSolicitacao(ana, 'sol-t06-3', { versao: 1 })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('trilha', () => {
    it('US-08: verificação íntegra após decisões e acesso do solicitante ao próprio pedido', async () => {
      await criarSolicitacao('sol-11', 3200);
      await service.solicitarAjuste(gerente, 'sol-11', { versao: 1, motivo: 'Corrigir o centro de custo' });

      await expect(service.verificarTrilha(ana, 'sol-11')).resolves.toMatchObject({
        status: 'INTEGRA',
        totalElos: 1,
      });
      await expect(service.obterTrilha(gerente, 'sol-11')).resolves.toHaveLength(1);
    });

    it('solicitante não lê a trilha do pedido de outra pessoa → 403', async () => {
      await criarSolicitacao('sol-12', 3200, 'outra-pessoa');
      await expect(service.obterTrilha(ana, 'sol-12')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('trilha de solicitação de outro tenant → 404', async () => {
      await criarSolicitacao('sol-13', 3200);
      await expect(service.obterTrilha(gerenteEmpresaB, 'sol-13')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('Integração de Fluxos com Múltiplas Etapas (Issue #66)', () => {
    async function criarSolicitacaoComFluxo(id: string, valor: number, totalEtapas = 2) {
      await firestore.setTenantDocument(TENANT_A, 'requests', id, {
        id,
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor,
        categoria: 'SERVICOS_TERCEIROS',
        justificativa: 'Contratação de consultoria especializada de arquitetura',
        status: 'PENDENTE',
        versao: 1,
        fluxoId: 'tier-n2',
        fluxoNome: 'Alçada N2 — Gerência',
        totalEtapas,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
        createdAt: '2026-10-27T10:00:00.000Z',
        updatedAt: '2026-10-27T10:00:00.000Z',
      });
    }

    it.each(['rejeitarSolicitacao', 'solicitarAjuste'] as const)(
      'N04 / SEC-01: %s respeita o aprovador da etapa corrente',
      async (decidir) => {
        const id = `sol-sec-01-${decidir}`;
        await criarSolicitacaoComFluxo(id, 2500, 2);
        await service.aprovarSolicitacao(coordenador, id, { versao: 1 });
        const dto = { versao: 2, motivo: 'Detalhar o orçamento e a contratação' };
        const trilhaAntes = await auditoria.getAuditTrail(TENANT_A, id);

        await expect(service[decidir]({ ...coordenador, maxApprovalLimit: 5000 }, id, dto))
          .rejects.toThrow('Apenas o aprovador da etapa corrente');
        await expect(firestore.getTenantDocument(TENANT_A, 'requests', id))
          .resolves.toMatchObject({ status: 'PENDENTE', versao: 2, etapaAtual: 2 });
        await expect(auditoria.getAuditTrail(TENANT_A, id)).resolves.toEqual(trilhaAntes);

        await expect(service[decidir](gerente, id, dto)).resolves.toMatchObject({
          status: decidir === 'rejeitarSolicitacao' ? 'REJEITADA' : 'EM_AJUSTE',
          versao: 3,
        });
      },
    );

    it('bloqueia aprovador fora da etapa corrente (N2 não aprova etapa 1 que aguarda N1)', async () => {
      await criarSolicitacaoComFluxo('sol-fluxo-1', 2500, 2);

      await expect(service.aprovarSolicitacao(gerente, 'sol-fluxo-1', { versao: 1 })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('avanço de etapa no fluxo (N1 -> N2): N1 aprova -> etapaAtual vira 2 e status continua PENDENTE; N2 aprova -> APROVADA final', async () => {
      await criarSolicitacaoComFluxo('sol-fluxo-2', 2500, 2);

      // 1. Coordenador N1 aprova etapa 1
      const etapa1 = await service.aprovarSolicitacao(coordenador, 'sol-fluxo-2', {
        versao: 1,
        observacao: 'Triagem N1 aprovada',
      });

      expect(etapa1).toMatchObject({
        status: 'PENDENTE',
        versao: 2,
        etapaAtual: 2,
        totalEtapas: 2,
        aprovadorEsperadoPapel: 'APROVADOR_N2',
        aprovadorEsperadoNivel: 'N2',
      });

      const trilha1 = await auditoria.getAuditTrail(TENANT_A, 'sol-fluxo-2');
      expect(trilha1[trilha1.length - 1]).toMatchObject({
        tipoEvento: 'APROVACAO',
        authorId: 'marcos',
      });
      expect(trilha1[trilha1.length - 1].payload).toMatchObject({
        etapaAprovada: 1,
        proximaEtapa: 2,
        aprovadorEsperadoPapel: 'APROVADOR_N2',
        avancoFluxo: true,
      });

      // 2. Gerente N2 agora pode aprovar etapa 2
      const etapa2 = await service.aprovarSolicitacao(gerente, 'sol-fluxo-2', {
        versao: 2,
        observacao: 'Aprovação orçamentária final N2',
      });

      expect(etapa2).toMatchObject({
        status: 'APROVADA',
        versao: 3,
        etapaAtual: 2,
        aprovadorId: 'carlos',
      });

      const trilha2 = await auditoria.getAuditTrail(TENANT_A, 'sol-fluxo-2');
      expect(trilha2[trilha2.length - 1].payload).toMatchObject({
        etapaAprovada: 2,
        aprovacaoFinal: true,
      });
    });

    it('reenvio pelo solicitante após ajuste reseta a esteira para etapaAtual: 1', async () => {
      await criarSolicitacaoComFluxo('sol-fluxo-3', 2500, 2);

      // Coordenador pede ajuste
      await service.solicitarAjuste(coordenador, 'sol-fluxo-3', {
        versao: 1,
        motivo: 'Favor detalhar o escopo da consultoria',
      });

      // Solicitante reenvia
      const reenviada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-fluxo-3', {
        justificativa: 'Consultoria detalhada com 3 propostas e escopo anexo',
      });

      expect(reenviada).toMatchObject({
        status: 'PENDENTE',
        versao: 3,
        etapaAtual: 1,
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
      });
    });

    it('CA-01.2 / BUG-005 (#107): pedido de R$ 5.000,01 bloqueia Gerente (N2) com 403 já na primeira tentativa e segue disponível ao Diretor/CFO', async () => {
      await criarSolicitacaoComFluxo('sol-bug-005', 5000.01, 3);

      // 1. Coordenador (N1) aprova triagem inicial (etapa 1 -> etapa 2)
      const etapa1 = await service.aprovarSolicitacao(coordenador, 'sol-bug-005', { versao: 1 });
      expect(etapa1).toMatchObject({
        status: 'PENDENTE',
        versao: 2,
        etapaAtual: 2,
        totalEtapas: 3,
        aprovadorEsperadoPapel: 'APROVADOR_N2',
      });

      // 2. Gerente (N2, teto R$ 5.000,00) tenta aprovar -> 403 sem alterar status nem versão
      await expect(service.aprovarSolicitacao(gerente, 'sol-bug-005', { versao: 2 })).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      const aposBloqueio = await firestore.getTenantDocument<{ status: string; versao: number; etapaAtual: number }>(
        TENANT_A,
        'requests',
        'sol-bug-005',
      );
      expect(aposBloqueio).toMatchObject({ status: 'PENDENTE', versao: 2, etapaAtual: 2 });

      // 3. Diretor/CFO (N3) aprova diretamente com a versão preservada -> APROVADA
      const diretor: AuthenticatedUser = {
        userId: 'diretor-n3',
        tenantId: TENANT_A,
        role: 'DIRETOR_CFO',
        level: 'N3',
        maxApprovalLimit: null,
      };
      const aprovada = await service.aprovarSolicitacao(diretor, 'sol-bug-005', { versao: 2 });
      expect(aprovada).toMatchObject({
        status: 'APROVADA',
        versao: 3,
        etapaAtual: 3,
        aprovadorId: 'diretor-n3',
      });
    });

    it.each([
      ['R$ 4.999,99 (abaixo do teto)', 4999.99],
      ['R$ 5.000,00 (igual ao teto)', 5000],
    ])('CA-01.2 (#107): Gerente (N2) continua aprovando %s após triagem N1', async (_rotulo, valor) => {
      const id = `sol-bva-${valor}`;
      await criarSolicitacaoComFluxo(id, valor, 2);
      const etapa1 = await service.aprovarSolicitacao(coordenador, id, { versao: 1 });
      const etapa2 = await service.aprovarSolicitacao(gerente, id, { versao: etapa1.versao });
      expect(etapa2.status).toBe('APROVADA');
    });
  });

  describe('Isolamento de Departamento / Centro de Custo (Cenário 2)', () => {
    const gerenteRH: AuthenticatedUser = {
      userId: 'gestor-rh',
      tenantId: TENANT_A,
      role: 'APROVADOR_N2',
      level: 'N2',
      maxApprovalLimit: 5000,
      costCenterId: 'cc-rh',
      departmentId: 'dep-rh',
    };

    const gerenteTI: AuthenticatedUser = {
      userId: 'gestor-ti',
      tenantId: TENANT_A,
      role: 'APROVADOR_N2',
      level: 'N2',
      maxApprovalLimit: 5000,
      costCenterId: 'cc-ti',
      departmentId: 'dep-ti',
    };

    const diretorCFO: AuthenticatedUser = {
      userId: 'diretor-cfo',
      tenantId: TENANT_A,
      role: 'DIRETOR_CFO',
      level: 'N3',
      maxApprovalLimit: null,
      costCenterId: 'cc-fin',
      departmentId: 'dep-fin',
    };

    const superUserGeral: AuthenticatedUser = {
      userId: 'super-geral',
      tenantId: TENANT_A,
      role: 'SUPER_USER',
      level: 'N3',
      maxApprovalLimit: null,
    };

    async function criarSolicitacaoRH(id: string, valor: number) {
      await firestore.setTenantDocument(TENANT_A, 'requests', id, {
        id,
        tenantId: TENANT_A,
        centroCustoId: 'cc-rh',
        solicitanteId: 'ana-rh',
        valor,
        categoria: 'SERVICOS_TERCEIROS',
        justificativa: 'Consultoria de recrutamento e treinamento para o RH',
        status: 'PENDENTE',
        versao: 1,
        createdAt: '2026-10-27T10:00:00.000Z',
        updatedAt: '2026-10-27T10:00:00.000Z',
      });
    }

    it('aprovador N2 de RH aprova solicitação do centro de custo RH com sucesso', async () => {
      await criarSolicitacaoRH('sol-rh-1', 2500);

      const r = await service.aprovarSolicitacao(gerenteRH, 'sol-rh-1', { versao: 1 });
      expect(r).toMatchObject({
        status: 'APROVADA',
        versao: 2,
        aprovadorId: 'gestor-rh',
      });
    });

    it('aprovador N2 de TI tentando aprovar solicitação do RH é recusado com HTTP 403 Forbidden', async () => {
      await criarSolicitacaoRH('sol-rh-2', 2500);

      await expect(service.aprovarSolicitacao(gerenteTI, 'sol-rh-2', { versao: 1 })).rejects.toThrow(
        ForbiddenException,
      );
      await expect(service.aprovarSolicitacao(gerenteTI, 'sol-rh-2', { versao: 1 })).rejects.toThrow(
        /Isolamento de Departamento/,
      );
    });

    it('aprovador N2 de TI tentando rejeitar solicitação do RH é recusado com HTTP 403 Forbidden', async () => {
      await criarSolicitacaoRH('sol-rh-3', 2500);

      await expect(
        service.rejeitarSolicitacao(gerenteTI, 'sol-rh-3', {
          versao: 1,
          motivo: 'Motivo com mais de dez caracteres',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('DIRETOR_CFO aprova solicitação de qualquer centro de custo com sucesso (escopo corporativo)', async () => {
      await criarSolicitacaoRH('sol-rh-4', 2500);

      const r = await service.aprovarSolicitacao(diretorCFO, 'sol-rh-4', { versao: 1 });
      expect(r).toMatchObject({
        status: 'APROVADA',
        versao: 2,
        aprovadorId: 'diretor-cfo',
      });
    });

    it('SUPER_USER aprova solicitação de qualquer centro de custo com sucesso (escopo global)', async () => {
      await criarSolicitacaoRH('sol-rh-5', 2500);

      const r = await service.aprovarSolicitacao(superUserGeral, 'sol-rh-5', { versao: 1 });
      expect(r).toMatchObject({
        status: 'APROVADA',
        versao: 2,
        aprovadorId: 'super-geral',
      });
    });
  });

  describe('T05 só pelo autor (alcadas-core#154)', () => {
    const auditor: AuthenticatedUser = { userId: 'aud-1', tenantId: TENANT_A, role: 'AUDITOR' };
    const outroSolicitante: AuthenticatedUser = { ...ana, userId: 'bruno' };

    it.each([
      ['aprovador', gerente],
      ['auditor', auditor],
      ['outro solicitante', outroSolicitante],
    ])('%s do mesmo tenant recebe 403 e a solicitação não muda', async (_rotulo, usuario) => {
      await criarSolicitacao('sol-154', 1000);

      await expect(
        service.atualizarOuReenviarSolicitacao(usuario, 'sol-154', {
          valor: 50,
          justificativa: 'Alteração indevida feita por terceiro',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const salva = await firestore.getTenantDocument<{ valor: number }>(
        TENANT_A,
        'requests',
        'sol-154',
      );
      expect(salva?.valor).toBe(1000);
    });

    it('o autor continua editando a própria solicitação', async () => {
      await criarSolicitacao('sol-154-autor', 1000);
      const editada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-154-autor', {
        valor: 900,
      });
      expect(editada.valor).toBe(900);
    });
  });

  describe('CA-02.1: T05 não troca para centro de custo inexistente (alcadas-core#169)', () => {
    it('trocar para um centro que não existe no tenant → 400 e a solicitação não muda', async () => {
      await criarSolicitacao('sol-169', 1000);

      await expect(
        service.atualizarOuReenviarSolicitacao(ana, 'sol-169', { centroCustoId: 'cc-inventado' }),
      ).rejects.toThrow(/centroCustoId/);

      const salva = await firestore.getTenantDocument<{ centroCustoId: string; versao: number }>(
        TENANT_A,
        'requests',
        'sol-169',
      );
      expect(salva).toMatchObject({ centroCustoId: 'cc-clinica-centro', versao: 1 });
    });

    it('trocar para um centro de outro tenant → 400 (o ID só vale dentro do tenant)', async () => {
      await firestore.setTenantDocument(TENANT_B, 'cost_centers', 'cc-empresa-b', { active: true });
      await criarSolicitacao('sol-169-b', 1000);

      await expect(
        service.atualizarOuReenviarSolicitacao(ana, 'sol-169-b', { centroCustoId: 'cc-empresa-b' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('trocar para um centro ativo do tenant é aceito', async () => {
      await firestore.setTenantDocument(TENANT_A, 'cost_centers', 'cc-ti', { active: true });
      await criarSolicitacao('sol-169-ok', 1000);

      const editada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-169-ok', {
        centroCustoId: 'cc-ti',
      });
      expect(editada.centroCustoId).toBe('cc-ti');
    });

    it('manter o centro original não exige que ele esteja cadastrado (pedidos antigos)', async () => {
      await criarSolicitacao('sol-169-legado', 1000);

      const editada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-169-legado', {
        centroCustoId: 'cc-clinica-centro',
        valor: 900,
      });
      expect(editada.valor).toBe(900);
    });
  });

  describe('Bloqueio de Reenvio Acima do Limite, Anti-Fracionamento e Duplicidade (Issue #109 / US-11)', () => {
    const aprovadorLimite10k: AuthenticatedUser = {
      userId: 'aprov-10k',
      tenantId: TENANT_A,
      role: 'APROVADOR_N2',
      level: 'N2',
      maxApprovalLimit: 10000,
    };

    it('R$ 10 mil -> ajuste (EM_AJUSTE) -> reenvio com R$ 20 mil é bloqueado (422), mantém EM_AJUSTE e grava na trilha; reenvio com R$ 9 mil é aceito', async () => {
      await criarSolicitacao('sol-109-1', 10000);

      const emAjuste = await service.solicitarAjuste(aprovadorLimite10k, 'sol-109-1', {
        versao: 1,
        motivo: 'Apresentar cotação detalhada dos fornecedores homologados',
      });
      expect(emAjuste.status).toBe('EM_AJUSTE');

      // 1. Tentativa de reenvio acima do limite (R$ 20.000 > R$ 10.000) -> 422 UnprocessableEntityException
      await expect(
        service.atualizarOuReenviarSolicitacao(ana, 'sol-109-1', {
          valor: 20000,
          justificativa: 'Tentativa de elevar valor acima do limite durante ajuste',
        }),
      ).rejects.toThrow(UnprocessableEntityException);

      // Status e versão permanecem intactos (EM_AJUSTE, versão 2)
      const aposBloqueio = await firestore.getTenantDocument<{
        status: string;
        valor: number;
        versao: number;
      }>(TENANT_A, 'requests', 'sol-109-1');
      expect(aposBloqueio).toMatchObject({
        status: 'EM_AJUSTE',
        valor: 10000,
        versao: 2,
      });

      // Bloqueio registrado na trilha de auditoria com integridade SHA-256 preservada
      const trilhaAposBloqueio = await auditoria.getAuditTrail(TENANT_A, 'sol-109-1');
      const ultimoElo = trilhaAposBloqueio[trilhaAposBloqueio.length - 1];
      expect(ultimoElo).toMatchObject({
        tipoEvento: 'BLOQUEIO_FRACIONAMENTO',
        authorId: 'ana',
      });
      expect(ultimoElo.payload).toMatchObject({
        bloqueado: true,
        motivoBloqueio: 'VALOR_ACIMA_DO_LIMITE',
        valorTentado: 20000,
        limiteAplicavel: 10000,
      });

      // 2. Reenvio dentro do limite (R$ 9.000 <= R$ 10.000) -> aceito, volta para PENDENTE
      const reenviada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-109-1', {
        valor: 9000,
        justificativa: 'Valor ajustado para R$ 9.000 conforme negociação comercial',
      });
      expect(reenviada).toMatchObject({
        status: 'PENDENTE',
        valor: 9000,
        versao: 3,
        etapaAtual: 1,
      });

      const verificacao = await service.verificarTrilha(ana, 'sol-109-1');
      expect(verificacao.status).toBe('INTEGRA');
    });

    it('#119: reenvio que troca a categoria passa a usar o teto do fluxo da nova categoria', async () => {
      await firestore.setTenantDocument(TENANT_A, 'workflows', 'ALC-SERV', {
        id: 'ALC-SERV', status: 'ACTIVE', category: 'SERVICOS_TERCEIROS', ceilingAmount: 50000,
      });
      await firestore.setTenantDocument(TENANT_A, 'workflows', 'ALC-EQ', {
        id: 'ALC-EQ', status: 'ACTIVE', category: 'EQUIPAMENTOS', ceilingAmount: 3000,
      });
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-119-cat', {
        id: 'sol-119-cat',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 2000,
        categoria: 'SERVICOS_TERCEIROS',
        fluxoId: 'ALC-SERV',
        tetoMaximo: 50000,
        justificativa: 'Manutenção do aparelho de raio-x da unidade Centro',
        status: 'PENDENTE',
        versao: 1,
        createdAt: '2026-10-27T10:00:00.000Z',
        updatedAt: '2026-10-27T10:00:00.000Z',
      });
      await service.solicitarAjuste(aprovadorLimite10k, 'sol-119-cat', {
        versao: 1,
        motivo: 'Classificar a compra como equipamento e não como serviço',
      });

      await expect(
        service.atualizarOuReenviarSolicitacao(ana, 'sol-119-cat', {
          categoria: 'EQUIPAMENTOS',
          valor: 4000,
          justificativa: 'Reclassificado como equipamento conforme pedido do aprovador',
        }),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('avança etapa usando etapasFluxo gravado pela interpretação dos nós do fluxo', async () => {
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-etapas-nos', {
        id: 'sol-etapas-nos',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 3000,
        categoria: 'EQUIPAMENTOS',
        justificativa: 'Compra de equipamento com duas etapas customizadas',
        status: 'PENDENTE',
        etapaAtual: 1,
        totalEtapas: 2,
        etapasFluxo: ['APROVADOR_N2', 'DIRETOR_CFO'],
        aprovadorEsperadoPapel: 'APROVADOR_N2',
        aprovadorEsperadoNivel: 'N2',
        versao: 1,
        createdAt: '2026-10-27T10:00:00.000Z',
        updatedAt: '2026-10-27T10:00:00.000Z',
      });

      const gerente: AuthenticatedUser = {
        ...aprovadorLimite10k,
        role: 'APROVADOR_N2',
        level: 'N2',
        maxApprovalLimit: 10000,
      };

      const aposGerente = await service.aprovarSolicitacao(gerente, 'sol-etapas-nos', {
        versao: 1,
      });

      expect(aposGerente.status).toBe('PENDENTE');
      expect(aposGerente.etapaAtual).toBe(2);
      expect(aposGerente.aprovadorEsperadoPapel).toBe('DIRETOR_CFO');
      expect(aposGerente.aprovadorEsperadoNivel).toBe('N3');
    });

    it('Quórum Duplo exige 2 aprovadores distintos (1ª assinatura mantém PENDENTE, mesmo aprovador retorna 409, 2º conclui)', async () => {
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-quorum-duplo', {
        id: 'sol-quorum-duplo',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 3000,
        categoria: 'EQUIPAMENTOS',
        justificativa: 'Compra com quórum duplo configurado no fluxo',
        status: 'PENDENTE',
        etapaAtual: 1,
        totalEtapas: 1,
        quorumFluxo: 'DUPLO',
        aprovacoesEtapaAtual: [],
        aprovadorEsperadoPapel: 'DIRETOR_CFO',
        aprovadorEsperadoNivel: 'N3',
        versao: 1,
        createdAt: '2026-10-27T10:00:00.000Z',
        updatedAt: '2026-10-27T10:00:00.000Z',
      });

      const diretor1: AuthenticatedUser = {
        ...aprovadorLimite10k,
        userId: 'diretor-1',
        role: 'DIRETOR_CFO',
        level: 'N3',
      };
      const diretor2: AuthenticatedUser = {
        ...aprovadorLimite10k,
        userId: 'diretor-2',
        role: 'DIRETOR_CFO',
        level: 'N3',
      };

      // 1ª assinatura mantém PENDENTE e registra aprovador 1
      const primeira = await service.aprovarSolicitacao(diretor1, 'sol-quorum-duplo', { versao: 1 });
      expect(primeira.status).toBe('PENDENTE');
      expect(primeira.aprovacoesEtapaAtual).toEqual(['diretor-1']);

      // Mesmo aprovador tentando assinar de novo recebe 409 Conflict
      await expect(
        service.aprovarSolicitacao(diretor1, 'sol-quorum-duplo', { versao: 2 }),
      ).rejects.toThrow(ConflictException);

      // 2º aprovador distinto conclui a aprovação
      const segunda = await service.aprovarSolicitacao(diretor2, 'sol-quorum-duplo', { versao: 2 });
      expect(segunda.status).toBe('APROVADA');
      expect(segunda.aprovacoesEtapaAtual).toEqual([]);
    });

    it('#119: reenvio que troca a categoria e respeita o novo teto persiste fluxoId, fluxoNome, origemFluxo e tetoMaximo atualizados', async () => {
      await firestore.setTenantDocument(TENANT_A, 'workflows', 'ALC-SERV', {
        id: 'ALC-SERV',
        title: 'Fluxo de Serviços',
        status: 'ACTIVE',
        category: 'SERVICOS_TERCEIROS',
        ceilingAmount: 50000,
      });
      await firestore.setTenantDocument(TENANT_A, 'workflows', 'ALC-EQ', {
        id: 'ALC-EQ',
        title: 'Fluxo de Equipamentos',
        status: 'ACTIVE',
        category: 'EQUIPAMENTOS',
        ceilingAmount: 3000,
      });
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-119-persist', {
        id: 'sol-119-persist',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 2000,
        categoria: 'SERVICOS_TERCEIROS',
        fluxoId: 'ALC-SERV',
        fluxoNome: 'Fluxo de Serviços',
        origemFluxo: 'CATEGORIA',
        tetoMaximo: 50000,
        justificativa: 'Manutenção do aparelho de raio-x da unidade Centro',
        status: 'PENDENTE',
        versao: 1,
        createdAt: '2026-10-27T10:00:00.000Z',
        updatedAt: '2026-10-27T10:00:00.000Z',
      });
      await service.solicitarAjuste(aprovadorLimite10k, 'sol-119-persist', {
        versao: 1,
        motivo: 'Classificar a compra como equipamento e não como serviço',
      });

      const reenviada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-119-persist', {
        categoria: 'EQUIPAMENTOS',
        valor: 2500,
        justificativa: 'Reclassificado como equipamento dentro do novo teto',
      });

      expect(reenviada.status).toBe('PENDENTE');
      expect(reenviada.fluxoId).toBe('ALC-EQ');
      expect(reenviada.fluxoNome).toBe('Fluxo de Equipamentos');
      expect(reenviada.origemFluxo).toBe('CATEGORIA');
      expect((reenviada as unknown as { tetoMaximo?: number | null }).tetoMaximo).toBe(3000);

      const salva = await firestore.getTenantDocument<Record<string, unknown>>(
        TENANT_A,
        'requests',
        'sol-119-persist',
      );
      expect(salva?.['fluxoId']).toBe('ALC-EQ');
      expect(salva?.['fluxoNome']).toBe('Fluxo de Equipamentos');
      expect(salva?.['origemFluxo']).toBe('CATEGORIA');
      expect(salva?.['tetoMaximo']).toBe(3000);
    });

    it('#119: reenvio que troca para categoria sem fluxo ativo persiste esteira padrão e limpa o teto anterior', async () => {
      await firestore.setTenantDocument(TENANT_A, 'workflows', 'ALC-SERV', {
        id: 'ALC-SERV',
        title: 'Fluxo de Serviços',
        status: 'ACTIVE',
        category: 'SERVICOS_TERCEIROS',
        ceilingAmount: 50000,
      });
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-119-padrao', {
        id: 'sol-119-padrao',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 800,
        categoria: 'SERVICOS_TERCEIROS',
        fluxoId: 'ALC-SERV',
        fluxoNome: 'Fluxo de Serviços',
        origemFluxo: 'CATEGORIA',
        tetoMaximo: 50000,
        justificativa: 'Compra de suprimentos diversos para clínica',
        status: 'PENDENTE',
        versao: 1,
        createdAt: '2026-10-27T10:00:00.000Z',
        updatedAt: '2026-10-27T10:00:00.000Z',
      });
      await service.solicitarAjuste(aprovadorLimite10k, 'sol-119-padrao', {
        versao: 1,
        motivo: 'Reclassificar despesa como material de escritório',
      });

      const reenviada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-119-padrao', {
        categoria: 'MATERIAL_ESCRITORIO',
        valor: 800,
        justificativa: 'Reclassificado para material de escritório conforme solicitado',
      });

      expect(reenviada.status).toBe('PENDENTE');
      expect(reenviada.fluxoId).toBe('tier-n1');
      expect(reenviada.fluxoNome).toBe('Alçada N1 — Coordenação');
      expect(reenviada.origemFluxo).toBe('PADRAO');
      expect((reenviada as unknown as { tetoMaximo?: number | null }).tetoMaximo).toBeNull();
    });

    it('permite salvar edição acima do limite como rascunho (EM_AJUSTE), mas bloqueia no momento do reenvio', async () => {
      await criarSolicitacao('sol-109-rascunho', 10000);
      await service.solicitarAjuste(aprovadorLimite10k, 'sol-109-rascunho', {
        versao: 1,
        motivo: 'Revisar planilha de custos unitários anexada',
      });

      const rascunho = await service.atualizarOuReenviarSolicitacao(ana, 'sol-109-rascunho', {
        valor: 20000,
        rascunho: true,
      });
      expect(rascunho.status).toBe('EM_AJUSTE');
      expect(rascunho.valor).toBe(20000);

      // Ao tentar reenviar o rascunho acima do limite original (R$ 10.000), bloqueia com 422
      await expect(
        service.atualizarOuReenviarSolicitacao(ana, 'sol-109-rascunho', {
          justificativa: 'Tentando reenviar o rascunho de 20 mil',
        }),
      ).rejects.toThrow(UnprocessableEntityException);
    });

    it('reavalia anti-fracionamento (RF05 / RN05 — janela de 30 dias) no reenvio e bloqueia se acumulado exceder o limite', async () => {
      // Outra solicitação ativa no mesmo centro de custo e categoria dentro de 30 dias (R$ 4.000)
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-109-previa', {
        id: 'sol-109-previa',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 4000,
        categoria: 'SERVICOS_TERCEIROS',
        justificativa: 'Primeira parcela de serviços técnicos no mês',
        status: 'APROVADA',
        versao: 2,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-109-frac', {
        id: 'sol-109-frac',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 10000,
        categoria: 'SERVICOS_TERCEIROS',
        justificativa: 'Segunda solicitação devolvida para ajuste',
        status: 'EM_AJUSTE',
        versao: 2,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      // Novo valor individual R$ 7.000 <= R$ 10.000, mas acumulado 30d = R$ 4.000 + R$ 7.000 = R$ 11.000 > R$ 10.000
      await expect(
        service.atualizarOuReenviarSolicitacao(ana, 'sol-109-frac', {
          valor: 7000,
        }),
      ).rejects.toThrow(UnprocessableEntityException);

      const trilha = await auditoria.getAuditTrail(TENANT_A, 'sol-109-frac');
      expect(trilha[trilha.length - 1]).toMatchObject({
        tipoEvento: 'BLOQUEIO_FRACIONAMENTO',
      });
      expect(trilha[trilha.length - 1].payload).toMatchObject({
        motivoBloqueio: 'ANTI_FRACIONAMENTO_30_DIAS',
        somaAcumulada30Dias: 11000,
        limiteAplicavel: 10000,
      });
    });

    it('reavalia duplicidade (RF06 — janela de 7 dias) no reenvio e registra ALERTA_DUPLICIDADE', async () => {
      const agora = new Date().toISOString();
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-109-existente', {
        id: 'sol-109-existente',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 3000,
        categoria: 'EQUIPAMENTOS',
        fornecedor: 'Dell Computadores',
        justificativa: 'Compra de monitores para recepção',
        status: 'PENDENTE',
        versao: 1,
        createdAt: agora,
        updatedAt: agora,
      });

      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-109-dup', {
        id: 'sol-109-dup',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 5000,
        limiteAlcada: 10000,
        categoria: 'EQUIPAMENTOS',
        fornecedor: 'Dell Computadores',
        justificativa: 'Pedido devolvido para ajuste de valor',
        status: 'EM_AJUSTE',
        versao: 2,
        createdAt: agora,
        updatedAt: agora,
      });

      // Ao ajustar para R$ 3.000 (mesmo centro de custo, valor e fornecedor em < 7 dias, e acumulado 6.000 <= limite 10.000)
      const reenviada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-109-dup', {
        valor: 3000,
      });

      expect(reenviada.status).toBe('PENDENTE');
      expect(reenviada.alertaRisco).toContain('Suspeita de duplicidade');

      const trilha = await auditoria.getAuditTrail(TENANT_A, 'sol-109-dup');
      expect(trilha.map((e) => e.tipoEvento)).toEqual([
        'REENVIO_SOLICITACAO',
        'ALERTA_DUPLICIDADE',
      ]);
    });

    it('ignora tentativa de injeção de limiteAlcada no payload do cliente (segurança / #110)', async () => {
      await criarSolicitacao('sol-110-sec', 10000);
      await service.solicitarAjuste(aprovadorLimite10k, 'sol-110-sec', {
        versao: 1,
        motivo: 'Revisar orçamento antes de reenviar',
      });

      await expect(
        service.atualizarOuReenviarSolicitacao(ana, 'sol-110-sec', {
          valor: 20000,
          ...({ limiteAlcada: 999999 } as Record<string, unknown>),
        }),
      ).rejects.toThrow(UnprocessableEntityException);
    });
  });

  describe('Fechamento 100% — Fluxos customizados, etapas intermediárias, reenvio por valor e Quórum UNANIME', () => {
    it('reenvio alterando apenas o valor na mesma categoria recalcula totalEtapas e etapasFluxo', async () => {
      const agora = new Date().toISOString();
      await firestore.setTenantDocument(TENANT_A, 'workflows', 'wf-ti-faixas', {
        id: 'wf-ti-faixas',
        title: 'Compras TI Escalonado',
        status: 'ACTIVE',
        category: 'EQUIPAMENTOS',
        department: 'TODOS',
        nodes: [
          { id: 'n1', type: 'CONDITION_VALUE', config: { operator: '<=', valueMin: 0, valueMax: 1000 } },
          { id: 'n2', type: 'APPROVER', config: { approverRole: 'COORDENADOR', quorum: 'UNICO' } },
          { id: 'n3', type: 'CONDITION_VALUE', config: { operator: '<=', valueMin: 1000.01, valueMax: 20000 } },
          { id: 'n4', type: 'APPROVER', config: { approverRole: 'GERENTE', quorum: 'UNICO' } },
        ],
      });

      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-reenvio-val', {
        id: 'sol-reenvio-val',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 800,
        categoria: 'EQUIPAMENTOS',
        justificativa: 'Compra inicial',
        status: 'EM_AJUSTE',
        fluxoId: 'wf-ti-faixas',
        origemFluxo: 'CATEGORIA',
        totalEtapas: 1,
        etapaAtual: 1,
        etapasFluxo: ['APROVADOR_N1'],
        aprovadorEsperadoPapel: 'APROVADOR_N1',
        aprovadorEsperadoNivel: 'N1',
        versao: 2,
        createdAt: agora,
        updatedAt: agora,
      });

      const reenviada = await service.atualizarOuReenviarSolicitacao(ana, 'sol-reenvio-val', {
        valor: 12000,
      });

      expect(reenviada.status).toBe('PENDENTE');
      expect(reenviada.totalEtapas).toBe(2);
      expect(reenviada.etapasFluxo).toEqual(['APROVADOR_N1', 'APROVADOR_N2']);
      expect((reenviada as unknown as { tetoMaximo?: number }).tetoMaximo).toBe(20000);
    });

    it('APROVADOR_N2 aprova solicitação de fluxo customizado acima do teto padrão N2 (R$ 5.000) quando o fluxo o designou', async () => {
      const agora = new Date().toISOString();
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-wf-custom-n2', {
        id: 'sol-wf-custom-n2',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 10000,
        categoria: 'TI',
        justificativa: 'Licenças anuais de infraestrutura',
        status: 'PENDENTE',
        fluxoId: 'wf-ti-15k',
        origemFluxo: 'CATEGORIA',
        tetoMaximo: 15000,
        totalEtapas: 1,
        etapaAtual: 1,
        etapasFluxo: ['APROVADOR_N2'],
        aprovadorEsperadoPapel: 'APROVADOR_N2',
        aprovadorEsperadoNivel: 'N2',
        versao: 1,
        createdAt: agora,
        updatedAt: agora,
      });

      const gerentePadrao: AuthenticatedUser = {
        userId: 'gerente-padrao',
        tenantId: TENANT_A,
        role: 'APROVADOR_N2',
      };

      const aprovada = await service.aprovarSolicitacao(gerentePadrao, 'sol-wf-custom-n2', {
        versao: 1,
      });
      expect(aprovada.status).toBe('APROVADA');
    });

    it('APROVADOR_N2 em etapa intermediária (etapa 1 de 2) consegue avançar para DIRETOR_CFO sem 403', async () => {
      const agora = new Date().toISOString();
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-n2-intermed', {
        id: 'sol-n2-intermed',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 25000,
        categoria: 'TI',
        justificativa: 'Servidores críticos de produção',
        status: 'PENDENTE',
        fluxoId: 'wf-ti-multi',
        origemFluxo: 'CATEGORIA',
        totalEtapas: 2,
        etapaAtual: 1,
        etapasFluxo: ['APROVADOR_N2', 'DIRETOR_CFO'],
        aprovadorEsperadoPapel: 'APROVADOR_N2',
        aprovadorEsperadoNivel: 'N2',
        versao: 1,
        createdAt: agora,
        updatedAt: agora,
      });

      const gerentePadrao: AuthenticatedUser = {
        userId: 'gerente-intermed',
        tenantId: TENANT_A,
        role: 'APROVADOR_N2',
      };

      const avancada = await service.aprovarSolicitacao(gerentePadrao, 'sol-n2-intermed', {
        versao: 1,
      });
      expect(avancada.status).toBe('PENDENTE');
      expect(avancada.etapaAtual).toBe(2);
      expect(avancada.aprovadorEsperadoPapel).toBe('DIRETOR_CFO');
    });

    it('Quórum UNANIME exige 2 assinaturas distintas e bloqueia assinatura repetida com 409', async () => {
      const agora = new Date().toISOString();
      await firestore.setTenantDocument(TENANT_A, 'requests', 'sol-unanime', {
        id: 'sol-unanime',
        tenantId: TENANT_A,
        centroCustoId: 'cc-clinica-centro',
        solicitanteId: 'ana',
        valor: 30000,
        categoria: 'TI',
        justificativa: 'Contrato anual cloud',
        status: 'PENDENTE',
        fluxoId: 'wf-unanime',
        origemFluxo: 'CATEGORIA',
        quorumFluxo: 'UNANIME',
        aprovacoesEtapaAtual: [],
        totalEtapas: 1,
        etapaAtual: 1,
        etapasFluxo: ['DIRETOR_CFO'],
        aprovadorEsperadoPapel: 'DIRETOR_CFO',
        aprovadorEsperadoNivel: 'N3',
        versao: 1,
        createdAt: agora,
        updatedAt: agora,
      });

      const dir1: AuthenticatedUser = { userId: 'dir-1', tenantId: TENANT_A, role: 'DIRETOR_CFO' };
      const dir2: AuthenticatedUser = { userId: 'dir-2', tenantId: TENANT_A, role: 'DIRETOR_CFO' };

      const parcial = await service.aprovarSolicitacao(dir1, 'sol-unanime', { versao: 1 });
      expect(parcial.status).toBe('PENDENTE');
      expect(parcial.aprovacoesEtapaAtual).toEqual(['dir-1']);

      await expect(
        service.aprovarSolicitacao(dir1, 'sol-unanime', { versao: 2 }),
      ).rejects.toThrow(ConflictException);

      const finalizada = await service.aprovarSolicitacao(dir2, 'sol-unanime', { versao: 2 });
      expect(finalizada.status).toBe('APROVADA');
    });
  });
});
