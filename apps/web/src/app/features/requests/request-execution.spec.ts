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
});
