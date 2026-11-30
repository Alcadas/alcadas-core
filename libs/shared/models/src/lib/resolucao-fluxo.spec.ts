import {
  descreverOrigemFluxo,
  normalizarCategoriaFluxo,
  resolverFluxoPorCategoria,
} from './resolucao-fluxo';

describe('resolucao-fluxo (#119)', () => {
  it('normaliza id, rótulo e rótulo legado para o id do catálogo', () => {
    expect(normalizarCategoriaFluxo('EQUIPAMENTOS')).toBe('EQUIPAMENTOS');
    expect(normalizarCategoriaFluxo('Serviços de Terceiros')).toBe('SERVICOS_TERCEIROS');
    expect(normalizarCategoriaFluxo('Equipamentos & Hardware')).toBe('EQUIPAMENTOS');
    expect(normalizarCategoriaFluxo('Licenciamento & Cloud')).toBeNull();
    expect(normalizarCategoriaFluxo(undefined)).toBeNull();
  });

  it('só considera fluxos ativos da categoria', () => {
    const fluxos = [
      { id: 'a', status: 'DRAFT', category: 'EQUIPAMENTOS' },
      { id: 'b', status: 'ACTIVE', category: 'SERVICOS_TERCEIROS' },
      { id: 'c', status: 'ACTIVE', category: 'Equipamentos' },
    ];
    expect(resolverFluxoPorCategoria(fluxos, 'EQUIPAMENTOS')).toEqual({ fluxo: fluxos[2], origem: 'CATEGORIA' });
  });

  it('desempata pelo centro de custo', () => {
    const fluxos = [
      { id: 'a', status: 'ACTIVE', category: 'EQUIPAMENTOS', cc: 'ti' },
      { id: 'b', status: 'ACTIVE', category: 'EQUIPAMENTOS', cc: 'rh' },
    ];
    expect(resolverFluxoPorCategoria(fluxos, 'EQUIPAMENTOS', (f) => f.cc === 'rh').fluxo?.id).toBe('b');
  });

  it('sem fluxo da categoria, devolve a esteira padrão', () => {
    expect(resolverFluxoPorCategoria([{ id: 'x', status: 'ACTIVE' }], 'MATERIAL_ESCRITORIO')).toEqual({
      fluxo: null,
      origem: 'PADRAO',
    });
  });

  it('descreve a origem para a interface', () => {
    expect(descreverOrigemFluxo('CATEGORIA', 'EQUIPAMENTOS')).toBe('Regra da categoria Equipamentos');
    expect(descreverOrigemFluxo('PADRAO', 'EQUIPAMENTOS')).toContain('Fluxo padrão');
  });
});
