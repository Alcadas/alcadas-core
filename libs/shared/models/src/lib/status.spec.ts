import { rotuloDoStatus, varianteDoStatus } from './status';

describe('status', () => {
  it.each([
    ['PENDENTE', 'Pendente', 'warning'],
    ['EM_AJUSTE', 'Em ajuste', 'info'],
    ['APROVADA', 'Aprovada', 'success'],
    ['REJEITADA', 'Rejeitada', 'danger'],
    ['ATIVO', 'Ativo', 'success'],
    ['FERIAS', 'Férias', 'info'],
    ['INATIVO', 'Inativo', 'neutral'],
    ['SUSPENSO', 'Suspenso', 'danger'],
    ['XYZ', 'Outro', 'neutral'],
  ])('mapeia %s para o rótulo e a variante públicos', (status, rotulo, variante) => {
    expect(rotuloDoStatus(status)).toBe(rotulo);
    expect(varianteDoStatus(status)).toBe(variante);
  });
});
