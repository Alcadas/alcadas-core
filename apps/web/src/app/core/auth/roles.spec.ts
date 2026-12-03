import { podeDecidir, rotuloDoPapel } from './roles';

describe('roles', () => {
  it('ADR-007: só papéis aprovadores decidem', () => {
    expect(podeDecidir('APROVADOR_N1')).toBe(true);
    expect(podeDecidir('SOLICITANTE')).toBe(false);
    expect(podeDecidir(undefined)).toBe(false);
  });

  it.each([
    ['APROVADOR_N1', 'Coordenação'],
    ['APROVADOR_N2', 'Gerência'],
    ['DIRETOR_CFO', 'Diretoria / CFO'],
    ['SOLICITANTE', 'Solicitante'],
    ['SUPER_USER', 'Administração'],
  ])('#180: mostra %s como "%s"', (papel, rotulo) => {
    expect(rotuloDoPapel(papel)).toBe(rotulo);
  });

  it('#180: papel desconhecido aparece como veio, e ausente vira "Usuário"', () => {
    expect(rotuloDoPapel('OUTRO')).toBe('OUTRO');
    expect(rotuloDoPapel(undefined)).toBe('Usuário');
    expect(rotuloDoPapel(null)).toBe('Usuário');
  });
});
