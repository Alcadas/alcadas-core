import { fluxoDaAlcada } from '../../../requests/requests.mapper';
import type { RequestItem, RequestStatus } from '../../../requests/requests.models';
import { LIMITE_CONCLUIDOS, montarPainel } from './painel-solicitante';

function pedido(id: string, status: RequestStatus, autor = 'ana', atualizado = '2026-12-01T12:00:00Z'): RequestItem {
  return {
    id,
    codigo: `#${id}`,
    titulo: `Pedido ${id}`,
    descricao: '',
    valor: 2500,
    status,
    statusLabel: status,
    solicitante: { id: autor, nome: autor, cargo: '' },
    dataCriacao: '2026-11-30T12:00:00Z',
    dataAtualizacao: atualizado,
    alertaRisco: status === 'EM_AJUSTE' ? 'Anexar os três orçamentos' : null,
    fluxoDestinado: fluxoDaAlcada(2500, status, [], {
      etapaAtual: 1,
      etapasFluxo: ['APROVADOR_N1', 'APROVADOR_N2'],
    }),
  } as RequestItem;
}

describe('painel do solicitante (#200)', () => {
  const agora = new Date('2026-12-03T12:00:00Z');

  it('CA-12.3: pedido em ajuste vai para "Precisa de você" com o motivo do aprovador', () => {
    const painel = montarPainel([pedido('a1', 'EM_AJUSTE')], 'ana', agora);

    expect(painel.precisaDeVoce).toHaveLength(1);
    expect(painel.precisaDeVoce[0].motivo).toBe('Anexar os três orçamentos');
    expect(painel.precisaDeVoce[0].parado).toBe('há 2 dias');
  });

  it('CA-02.4: pedido pendente vai para "Em análise" dizendo com quem está', () => {
    const painel = montarPainel([pedido('p1', 'PENDENTE')], 'ana', agora);

    expect(painel.emAnalise[0].comQuem).toBe('Aprovação 1 de 2 · Coordenação');
  });

  it('mostra só os pedidos do próprio usuário', () => {
    const painel = montarPainel([pedido('p1', 'PENDENTE'), pedido('p2', 'PENDENTE', 'bruno')], 'ana', agora);

    expect(painel.emAnalise.map((p) => p.id)).toEqual(['p1']);
  });

  it(`concluídos: os ${LIMITE_CONCLUIDOS} mais recentes, aprovados e rejeitados`, () => {
    const pedidos = Array.from({ length: 7 }, (_, i) =>
      pedido(`c${i}`, i % 2 ? 'REJEITADA' : 'APROVADA', 'ana', `2026-12-0${i + 1}T10:00:00Z`),
    );

    const painel = montarPainel(pedidos, 'ana', agora);

    expect(painel.concluidos.map((p) => p.id)).toEqual(['c6', 'c5', 'c4', 'c3', 'c2']);
    expect(painel.concluidos[0].aprovado).toBe(true);
    expect(painel.concluidos[1].aprovado).toBe(false);
  });
});
