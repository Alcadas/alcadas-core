import {
  janelaDeFracionamento,
  montarPedidoRepetido,
  podePedirNovamente,
} from './pedir-novamente';

const AGORA = new Date('2026-12-03T12:00:00.000Z');

function diasAtras(dias: number): string {
  return new Date(AGORA.getTime() - dias * 24 * 60 * 60 * 1000).toISOString();
}

describe('pedir novamente (#202)', () => {
  describe('podePedirNovamente', () => {
    const autor = { id: 'ana', nome: 'Ana', cargo: 'Solicitante' };

    it.each(['APROVADA', 'REJEITADA'] as const)('o autor repete um pedido %s', (status) => {
      expect(podePedirNovamente({ status, solicitante: autor }, 'ana')).toBe(true);
    });

    it.each(['PENDENTE', 'EM_AJUSTE'] as const)('um pedido %s ainda não terminou', (status) => {
      expect(podePedirNovamente({ status, solicitante: autor }, 'ana')).toBe(false);
    });

    it('quem não é o autor não repete', () => {
      expect(podePedirNovamente({ status: 'APROVADA', solicitante: autor }, 'carlos')).toBe(false);
      expect(podePedirNovamente({ status: 'APROVADA', solicitante: autor }, undefined)).toBe(false);
      expect(podePedirNovamente(null, 'ana')).toBe(false);
    });
  });

  describe('montarPedidoRepetido (CA-02.1)', () => {
    it('copia título, centro e categoria e guarda a justificativa só como referência', () => {
      expect(
        montarPedidoRepetido({
          codigo: 'SOL-0042',
          titulo: 'Material de limpeza',
          centroCustoId: 'cc-clinica-centro',
          categoria: 'MATERIAL_ESCRITORIO',
          descricao: '  Reposição mensal da clínica  ',
        }),
      ).toEqual({
        titulo: 'Material de limpeza',
        centroCustoId: 'cc-clinica-centro',
        categoria: 'MATERIAL_ESCRITORIO',
        justificativaAnterior: 'Reposição mensal da clínica',
        codigoAnterior: 'SOL-0042',
      });
    });

    it('separa o título que o formulário gravou junto da justificativa ("Título — justificativa")', () => {
      const repetido = montarPedidoRepetido({
        codigo: 'SOL-0043',
        titulo: 'Material de limpeza — Reposição mensal…',
        centroCustoId: 'cc-a',
        categoria: 'TI',
        descricao: 'Material de limpeza — Reposição mensal da clínica',
      });
      expect(repetido.titulo).toBe('Material de limpeza');
      expect(repetido.justificativaAnterior).toBe('Reposição mensal da clínica');
    });

    it('não copia como título o resumo da justificativa de um pedido sem título', () => {
      const repetido = montarPedidoRepetido({
        codigo: 'SOL-0044',
        titulo: 'Manutenção do aparelho de raio-x…',
        centroCustoId: 'cc-a',
        categoria: 'TI',
        descricao: 'Manutenção do aparelho de raio-x da unidade Centro',
      });
      expect(repetido.titulo).toBe('');
      expect(repetido.justificativaAnterior).toBe('Manutenção do aparelho de raio-x da unidade Centro');
    });
  });

  describe('janelaDeFracionamento (RF05, CA-06.2)', () => {
    const base = { centroCustoId: 'cc-a', categoria: 'TI', status: 'APROVADA' as const, valor: 1000 };

    it('soma os pedidos do mesmo centro e categoria nos últimos 30 dias, como a API', () => {
      const janela = janelaDeFracionamento(
        [
          { ...base, valor: 2000.1, dataCriacao: diasAtras(10) },
          { ...base, valor: 499.9, dataCriacao: diasAtras(30) },
          { ...base, status: 'PENDENTE', valor: 100, dataCriacao: diasAtras(1) },
        ],
        'cc-a',
        'TI',
        AGORA,
      );
      expect(janela).toEqual({ quantidade: 3, soma: 2600 });
    });

    it('deixa de fora o pedido de 31 dias, os rejeitados e os de outro centro ou categoria', () => {
      const janela = janelaDeFracionamento(
        [
          { ...base, dataCriacao: diasAtras(31) },
          { ...base, status: 'REJEITADA', dataCriacao: diasAtras(2) },
          { ...base, centroCustoId: 'cc-b', dataCriacao: diasAtras(2) },
          { ...base, categoria: 'VIAGENS', dataCriacao: diasAtras(2) },
          { ...base, dataCriacao: 'data inválida' },
        ],
        'cc-a',
        'TI',
        AGORA,
      );
      expect(janela).toEqual({ quantidade: 0, soma: 0 });
    });
  });
});
