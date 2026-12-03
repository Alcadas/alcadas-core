import {
  aplicarFluxo,
  NoFluxo,
  normalizarCategoriaFluxo,
  normalizarDepartamentoFluxo,
} from '@alcadas-core/models';
import { AuditoriaService, calcularHashElo } from './auditoria.service';
import { FirestoreService } from '../database/firestore.service';
// eslint-disable-next-line @nx/enforce-module-boundaries
import {
  ATORES_PADRAO,
  montarCenarioDemo,
  verificarCadeiaDemo,
} from '../../../../../scripts/reset-demo-producao';

describe('reset-demo-producao (cenário de demonstração)', () => {
  const cenario = montarCenarioDemo('startop', ATORES_PADRAO, new Date('2026-12-03T15:00:00.000Z'));

  it('gera 3 regras reutilizáveis, 3 fluxos ativos e 8 solicitações cobrindo todos os estados', () => {
    expect(cenario.regrasCatalogo).toHaveLength(3);
    expect(cenario.fluxos).toHaveLength(3);
    expect(cenario.solicitacoes).toHaveLength(8);

    const statuses = new Set(cenario.solicitacoes.map((s) => s.documento['status']));
    expect(statuses).toEqual(new Set(['PENDENTE', 'EM_AJUSTE', 'APROVADA', 'REJEITADA']));

    const comFracionamento = cenario.solicitacoes.filter((s) => s.documento['alertaFracionamento'] === true);
    expect(comFracionamento.length).toBeGreaterThanOrEqual(1);

    const comQuorumParcial = cenario.solicitacoes.filter(
      (s) =>
        s.documento['quorumFluxo'] === 'DUPLO' &&
        Array.isArray(s.documento['aprovacoesEtapaAtual']) &&
        (s.documento['aprovacoesEtapaAtual'] as string[]).length === 1,
    );
    expect(comQuorumParcial).toHaveLength(1);
  });

  it('produz trilhas SHA-256 100% íntegras compatíveis com o AuditoriaService real', async () => {
    for (const sol of cenario.solicitacoes) {
      expect(verificarCadeiaDemo(sol.elos).integra).toBe(true);

      // Valida também passando pela implementação real do AuditoriaService
      const firestoreMock = {
        listTenantCollection: jest.fn().mockResolvedValue(sol.elos),
      } as unknown as FirestoreService;
      const auditoria = new AuditoriaService(firestoreMock);

      const resultado = await auditoria.verificarCadeia('startop', sol.id);
      expect(resultado.status).toBe('INTEGRA');
      expect(resultado.totalElos).toBe(sol.elos.length);
      expect(resultado.eloInconsistente).toBeNull();

      // Garante paridade exata entre calcularHashElo do AuditoriaService e o elo gerado
      for (const elo of sol.elos) {
        const hashApi = calcularHashElo({
          hashAnterior: elo.hashAnterior,
          timestampUtc: elo.timestampUtc,
          authorId: elo.authorId,
          tipoEvento: elo.tipoEvento,
          payload: elo.payload,
        });
        expect(elo.hashAtual).toBe(hashApi);
      }
    }
  });

  it('respeita Segregação de Funções (SoD) em todas as decisões semeadas', () => {
    for (const sol of cenario.solicitacoes) {
      const solicitanteId = String(sol.documento['solicitanteId']);
      for (const elo of sol.elos) {
        if (elo.tipoEvento === 'APROVACAO' || elo.tipoEvento === 'REJEICAO' || elo.tipoEvento === 'PEDIDO_AJUSTE') {
          expect(elo.authorId).not.toBe(solicitanteId);
        }
      }
    }
  });

  it('gera fluxos com nós compatíveis com o motor compartilhado aplicarFluxo()', () => {
    for (const fluxo of cenario.fluxos) {
      expect(fluxo['status']).toBe('ACTIVE');
      const nodes = fluxo['nodes'] as NoFluxo[];
      expect(Array.isArray(nodes)).toBe(true);
      expect(nodes.length).toBeGreaterThanOrEqual(4);

      const aplicado = aplicarFluxo(nodes, 10000);
      expect(aplicado.aprovadores.length).toBeGreaterThanOrEqual(1);
    }
  });

  it('usa exclusivamente categorias válidas do catálogo oficial e sem conflito categoria+departamento', () => {
    const chavesAtivas = new Set<string>();
    for (const fluxo of cenario.fluxos) {
      const cat = normalizarCategoriaFluxo(fluxo['category']);
      const dep = normalizarDepartamentoFluxo(fluxo['department']);
      expect(cat).not.toBeNull();
      expect(dep).not.toBeNull();
      const chave = `${cat}::${dep}`;
      expect(chavesAtivas.has(chave)).toBe(false);
      chavesAtivas.add(chave);
    }

    for (const sol of cenario.solicitacoes) {
      expect(normalizarCategoriaFluxo(sol.documento['categoria'])).not.toBeNull();
    }
  });
});
