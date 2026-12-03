import {
  descreverOrigemFluxo,
  normalizarCategoriaFluxo,
  previaDeAprovadores,
  etapasDaRegra,
  totalEtapasDaRegraSemNos,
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

  it('prioriza fluxo do departamento exato e usa TODOS como fallback da categoria', () => {
    const fluxos = [
      { id: 'global', status: 'ACTIVE', category: 'EQUIPAMENTOS', department: 'TODOS' },
      { id: 'ti', status: 'ACTIVE', category: 'EQUIPAMENTOS', department: 'Tecnologia & Infraestrutura' },
    ];

    expect(
      resolverFluxoPorCategoria(fluxos, 'EQUIPAMENTOS', undefined, 'Tecnologia & Infraestrutura').fluxo?.id,
    ).toBe('ti');

    expect(
      resolverFluxoPorCategoria(fluxos, 'EQUIPAMENTOS', undefined, 'Recursos Humanos').fluxo?.id,
    ).toBe('global');
  });

  it('não aplica fluxo restrito a outro departamento quando não há fallback TODOS', () => {
    const fluxos = [
      { id: 'ti', status: 'ACTIVE', category: 'EQUIPAMENTOS', department: 'Tecnologia & Infraestrutura' },
    ];

    expect(
      resolverFluxoPorCategoria(fluxos, 'EQUIPAMENTOS', undefined, 'Recursos Humanos'),
    ).toEqual({ fluxo: null, origem: 'PADRAO' });
  });
});

describe('previaDeAprovadores (#179)', () => {
  it('sem regra com várias etapas, a faixa de valor decide quem aprova', () => {
    expect(previaDeAprovadores(500)).toEqual(['Coordenação']);
    expect(previaDeAprovadores(1000)).toEqual(['Coordenação']);
    expect(previaDeAprovadores(1000.01)).toEqual(['Coordenação', 'Gerência']);
    expect(previaDeAprovadores(5000)).toEqual(['Coordenação', 'Gerência']);
    expect(previaDeAprovadores(5000.01)).toEqual(['Coordenação', 'Gerência', 'Diretoria / CFO']);
  });

  it('CA-02.2 (#194): a regra da categoria não anula a faixa de valor', () => {
    expect(previaDeAprovadores(50, 4)).toEqual(['Coordenação']);
    expect(previaDeAprovadores(3000, 4)).toEqual(['Coordenação', 'Gerência']);
    expect(previaDeAprovadores(9000, 4)).toEqual(['Coordenação', 'Gerência', 'Diretoria / CFO']);
  });

  it('#194: a regra só pode pedir menos aprovações que a faixa, nunca mais', () => {
    expect(previaDeAprovadores(9000, 2)).toEqual(['Coordenação', 'Gerência']);
    expect(previaDeAprovadores(9000, 1)).toEqual(['Coordenação']);
    expect(previaDeAprovadores(3000, null)).toEqual(['Coordenação', 'Gerência']);
  });
});

describe('etapas da regra sem nós (#194)', () => {
  it('conta os steps declarados, ou devolve null sem eles', () => {
    expect(etapasDaRegra({ steps: [1, 2, 3, 4] })).toBe(4);
    expect(etapasDaRegra({ steps: [] })).toBeNull();
    expect(etapasDaRegra({})).toBeNull();
    expect(etapasDaRegra(null)).toBeNull();
  });

  it('CA-02.2: limita a faixa de valor pelas etapas da regra', () => {
    expect(totalEtapasDaRegraSemNos(50, 4)).toBe(1);
    expect(totalEtapasDaRegraSemNos(2500, 4)).toBe(2);
    expect(totalEtapasDaRegraSemNos(20000, 4)).toBe(3);
    expect(totalEtapasDaRegraSemNos(20000, 2)).toBe(2);
    expect(totalEtapasDaRegraSemNos(20000, null)).toBe(3);
  });
});
