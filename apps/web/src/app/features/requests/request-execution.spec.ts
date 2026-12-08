import { eloDaApi, solicitacaoDaApi } from '../../core/testing/api-fixtures';
import { etapasDaSolicitacao, logsDeTrilha, riscoDeSolicitacao } from './request-execution';
import { paraRequestItem } from './requests.mapper';

describe('request-execution', () => {
  const request = paraRequestItem(solicitacaoDaApi({ somaJanela30Dias: 3200 }), { centrosDeCusto: [], tetos: [] });

  it('usa a soma da janela como contexto da sinalização', () => {
    expect(riscoDeSolicitacao(request)).toBeNull();
    const etapas = etapasDaSolicitacao({ ...request, suspiciousDuplicate: true });
    expect(etapas.filter((etapa) => etapa.risco).map((etapa) => etapa.ordem)).toEqual([2]);
    expect(etapas[1].risco?.tipo).toBe('DUPLICIDADE');
  });

  it('ordena os eventos e preserva o hash e a justificativa', () => {
    const rejeicao = eloDaApi({ sequencia: 2, tipoEvento: 'REJEICAO', payload: { motivo: 'Fora do orçamento' } });
    const logs = logsDeTrilha([rejeicao, eloDaApi({ sequencia: 1 })]);
    expect(logs[0].mensagem).toContain('Solicitação criada');
    expect(logs[1]).toMatchObject({ hash: rejeicao.hashAtual, timestampUtc: rejeicao.timestampUtc });
    expect(logs[1].mensagem).toContain('Fora do orçamento');
  });

  const contexto = { centrosDeCusto: [], tetos: [] };
  const emAjuste = paraRequestItem(solicitacaoDaApi({ status: 'EM_AJUSTE' }), contexto);
  const ajusteAtual = eloDaApi({
    sequencia: 4,
    tipoEvento: 'PEDIDO_AJUSTE',
    authorId: 'diretor-teste',
    timestampUtc: '2026-10-27T14:30:00.000Z',
    payload: { motivo: 'Anexar a cotação revisada' },
  });

  it('CA-51.1 mapeia a decisão em ajuste para ajuste mesmo sem trilha', () => {
    expect(etapasDaSolicitacao(emAjuste).map(({ estado }) => estado))
      .toEqual(['sucesso', 'ajuste']);
  });

  it('CA-51.2 associa somente à etapa de decisão o ajuste mais recente, com os dados da trilha', () => {
    const comDuasAprovacoes = paraRequestItem(solicitacaoDaApi({
      status: 'EM_AJUSTE',
      etapaAtual: 2,
      etapasFluxo: ['APROVADOR_N2', 'DIRETOR_CFO'],
    }), contexto);
    const ajusteAnterior = eloDaApi({
      sequencia: 2,
      tipoEvento: 'PEDIDO_AJUSTE',
      authorId: 'gerente-teste',
      payload: { motivo: 'Corrigir a cotação anterior' },
    });
    const reenvio = eloDaApi({ sequencia: 3, tipoEvento: 'REENVIO_SOLICITACAO' });
    const etapas = etapasDaSolicitacao(comDuasAprovacoes, [ajusteAtual, ajusteAnterior, reenvio]);

    expect(etapas[0].logs).toEqual([]);
    expect(etapas[1].logs).toEqual([]);
    expect(etapas[2].logs).toEqual([{
      timestampUtc: '2026-10-27T14:30:00.000Z',
      mensagem: 'Pedido de ajuste · Anexar a cotação revisada',
      autor: 'diretor-teste',
      hash: ajusteAtual.hashAtual,
    }]);
  });

  it('CA-51.3 contabiliza um único log quando o passo e a trilha trazem o mesmo ajuste', () => {
    const fluxo = emAjuste.fluxoDestinado;
    const comLogNoPasso = {
      ...emAjuste,
      fluxoDestinado: {
        ...fluxo,
        etapas: fluxo.etapas.map((passo) => passo.status === 'AJUSTE' ? {
          ...passo,
          dataHora: ajusteAtual.timestampUtc,
          responsavelNome: ajusteAtual.authorId,
          comentario: 'Anexar a cotação revisada',
        } : passo),
      },
    };

    expect(etapasDaSolicitacao(comLogNoPasso, [ajusteAtual])[1].logs).toHaveLength(1);
  });

  it('CA-51.2 deixa a etapa sem log quando o ajuste anterior já foi encerrado por reenvio', () => {
    const reenvio = eloDaApi({ sequencia: 5, tipoEvento: 'REENVIO_SOLICITACAO' });

    expect(etapasDaSolicitacao(emAjuste, [reenvio, ajusteAtual])[1].logs).toEqual([]);
  });

  it('CA-51.4 mantém a etapa rejeitada como falha com a justificativa da recusa mais recente', () => {
    const rejeitada = paraRequestItem(solicitacaoDaApi({ status: 'REJEITADA' }), contexto);
    const elos = [
      eloDaApi({ sequencia: 3, tipoEvento: 'REJEICAO', payload: { motivo: 'Fora do orçamento vigente' } }),
      eloDaApi({ sequencia: 2, tipoEvento: 'REJEICAO', payload: { motivo: 'Motivo anterior' } }),
    ];

    expect(etapasDaSolicitacao(rejeitada, elos)[1]).toMatchObject({
      estado: 'falha',
      logs: [{ mensagem: 'Rejeição · Fora do orçamento vigente' }],
    });
  });

  it.each(['BLOQUEIO_SOD', 'BLOQUEIO_FRACIONAMENTO'] as const)(
    'CA-51.4 exibe a justificativa de %s na etapa rejeitada',
    (tipoEvento) => {
      const rejeitada = paraRequestItem(solicitacaoDaApi({ status: 'REJEITADA' }), contexto);
      const bloqueio = eloDaApi({ tipoEvento, payload: { motivo: 'Decisão bloqueada pela política vigente' } });

      expect(etapasDaSolicitacao(rejeitada, [bloqueio])[1]).toMatchObject({
        estado: 'falha',
        logs: [{ mensagem: expect.stringContaining('Decisão bloqueada pela política vigente') }],
      });
    },
  );

  it('CA-51.5 preserva etapas, estados e logs do pedido aprovado com e sem elos', () => {
    const aprovada = paraRequestItem(solicitacaoDaApi({ status: 'APROVADA' }), contexto);
    const fluxo = aprovada.fluxoDestinado;
    const dataHora = '2026-10-27T15:00:00.000Z';
    const comDecisao = {
      ...aprovada,
      fluxoDestinado: {
        ...fluxo,
        etapas: [fluxo.etapas[0], {
          ...fluxo.etapas[1], dataHora, responsavelNome: 'Diretor de teste', comentario: 'Dentro do orçamento',
        }],
      },
    };
    const esperado = [
      { id: 'etapa-1', ordem: 1, nome: 'Submissão', responsavel: 'Solicitante', estado: 'sucesso', logs: [] },
      {
        id: 'etapa-2', ordem: 2, nome: 'Decisão', responsavel: 'Diretor de teste', estado: 'sucesso',
        logs: [{ timestampUtc: dataHora, mensagem: 'Dentro do orçamento', autor: 'Diretor de teste' }],
      },
    ];

    expect(etapasDaSolicitacao(comDecisao)).toEqual(esperado);
    expect(etapasDaSolicitacao(comDecisao, [
      ajusteAtual,
      eloDaApi({ sequencia: 6, tipoEvento: 'APROVACAO', timestampUtc: dataHora }),
    ])).toEqual(esperado);
  });
});
