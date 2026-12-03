import { CHAVE_MODO_DO_EDITOR, lerModoDoEditor, salvarModoDoEditor } from './modo-do-editor';

describe('modo do Editor de Fluxo (#196)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it('CA-01.1: quem nunca escolheu abre no "Fluxograma" (advanced)', () => {
    expect(lerModoDoEditor()).toBe('advanced');
  });

  it('CA-01.1: lembra o último modo escolhido', () => {
    salvarModoDoEditor('simple');
    expect(localStorage.getItem(CHAVE_MODO_DO_EDITOR)).toBe('simple');
    expect(lerModoDoEditor()).toBe('simple');

    salvarModoDoEditor('advanced');
    expect(lerModoDoEditor()).toBe('advanced');
  });

  it('valor desconhecido ou armazenamento bloqueado voltam ao "Fluxograma" (advanced) sem erro', () => {
    localStorage.setItem(CHAVE_MODO_DO_EDITOR, 'outro');
    expect(lerModoDoEditor()).toBe('advanced');

    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(() => salvarModoDoEditor('simple')).not.toThrow();
    expect(lerModoDoEditor()).toBe('advanced');
  });
});
