import { CHAVE_MODO_DO_EDITOR, lerModoDoEditor, salvarModoDoEditor } from './modo-do-editor';

describe('modo do Editor de Fluxo (#196)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it('CA-01.1: quem nunca escolheu abre no "Simples"', () => {
    expect(lerModoDoEditor()).toBe('simple');
  });

  it('CA-01.1: lembra o último modo escolhido', () => {
    salvarModoDoEditor('advanced');
    expect(localStorage.getItem(CHAVE_MODO_DO_EDITOR)).toBe('advanced');
    expect(lerModoDoEditor()).toBe('advanced');

    salvarModoDoEditor('simple');
    expect(lerModoDoEditor()).toBe('simple');
  });

  it('valor desconhecido ou armazenamento bloqueado voltam ao "Simples" sem erro', () => {
    localStorage.setItem(CHAVE_MODO_DO_EDITOR, 'outro');
    expect(lerModoDoEditor()).toBe('simple');

    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(() => salvarModoDoEditor('advanced')).not.toThrow();
    expect(lerModoDoEditor()).toBe('simple');
  });
});
