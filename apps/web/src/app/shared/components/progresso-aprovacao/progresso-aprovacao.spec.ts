import { fluxoDaAlcada } from '../../../features/requests/requests.mapper';
import { montarProgresso, tempoParado } from './progresso-aprovacao';

describe('progresso das aprovações (#198)', () => {
  const tresAprovacoes = (status: 'PENDENTE' | 'EM_AJUSTE' | 'APROVADA' | 'REJEITADA', etapaAtual = 1) =>
    fluxoDaAlcada(5000, status, [], {
      fluxoNome: 'Despesas e Insumos Operacionais',
      etapaAtual,
      etapasFluxo: ['APROVADOR_N1', 'APROVADOR_N2', 'DIRETOR_CFO'],
    });

  it('CA-03.3: pedido em ajuste mostra "Aprovação 1 de 3", sem contar a Submissão', () => {
    const progresso = montarProgresso(tresAprovacoes('EM_AJUSTE'), 'EM_AJUSTE');

    expect(progresso.resumo).toBe('Aprovação 1 de 3');
    expect(progresso.totalAprovacoes).toBe(3);
    expect(progresso.etapas.map((e) => [e.numero, e.rotuloDoEstado, e.atual])).toEqual([
      [null, 'Enviado', false],
      [1, 'Aguardando ajuste', true],
      [2, 'Pendente', false],
      [3, 'Pendente', false],
    ]);
    expect(progresso.etapas[1].titulo).toBe('Coordenação');
  });

  it('CA-03.3: na segunda aprovação, a primeira fica concluída e a atual em análise', () => {
    const progresso = montarProgresso(tresAprovacoes('PENDENTE', 2), 'PENDENTE');

    expect(progresso.resumo).toBe('Aprovação 2 de 3');
    expect(progresso.etapas.map((e) => e.estado)).toEqual(['concluida', 'concluida', 'atual', 'pendente']);
  });

  it('CA-03.3: aprovado conclui tudo e não marca etapa atual', () => {
    const progresso = montarProgresso(tresAprovacoes('APROVADA', 3), 'APROVADA');

    expect(progresso.resumo).toBe('3 de 3 aprovações concluídas');
    expect(progresso.encerrado).toBe(true);
    expect(progresso.etapas.some((e) => e.atual)).toBe(false);
  });

  it('CA-03.3: rejeitado diz em qual aprovação parou', () => {
    const progresso = montarProgresso(tresAprovacoes('REJEITADA', 2), 'REJEITADA');

    expect(progresso.resumo).toBe('Rejeitado na aprovação 2 de 3');
    expect(progresso.etapas[2].rotuloDoEstado).toBe('Rejeitado');
  });

  it('esteira padrão de uma aprovação: "Aprovação 1 de 1"', () => {
    const progresso = montarProgresso(fluxoDaAlcada(500, 'PENDENTE', []), 'PENDENTE');

    expect(progresso.resumo).toBe('Aprovação 1 de 1');
    expect(progresso.etapas).toHaveLength(2);
  });

  it('o tempo parado fica em linguagem simples', () => {
    const agora = new Date('2026-12-03T12:00:00Z');
    expect(tempoParado('2026-12-03T11:30:00Z', agora)).toBe('há menos de 1 hora');
    expect(tempoParado('2026-12-03T11:00:00Z', agora)).toBe('há 1 hora');
    expect(tempoParado('2026-12-03T02:00:00Z', agora)).toBe('há 10 horas');
    expect(tempoParado('2026-12-02T12:00:00Z', agora)).toBe('há 1 dia');
    expect(tempoParado('2026-11-28T12:00:00Z', agora)).toBe('há 5 dias');
    expect(tempoParado('data ruim', agora)).toBeNull();
    expect(tempoParado(undefined, agora)).toBeNull();
    expect(tempoParado('2026-12-04T12:00:00Z', agora)).toBeNull();
  });
});
