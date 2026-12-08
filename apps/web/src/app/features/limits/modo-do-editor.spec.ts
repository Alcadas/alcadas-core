import { CHAVE_MODO_DO_EDITOR, lerModoDoEditor, salvarModoDoEditor } from './modo-do-editor';

describe('modo do Editor de Fluxo (#196)', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    localStorage.clear();
    jest.restoreAllMocks();
  });

  it('CA-48.4: quem nunca escolheu abre no Simples', () => {
    expect(lerModoDoEditor()).toBe('simple');
  });

  it('CA-48.3: lembra o último modo escolhido', () => {
    salvarModoDoEditor('simple');
    expect(localStorage.getItem(CHAVE_MODO_DO_EDITOR)).toBe('simple');
    expect(lerModoDoEditor()).toBe('simple');

    salvarModoDoEditor('advanced');
    expect(lerModoDoEditor()).toBe('advanced');
  });

  it('CA-48.4: valor desconhecido volta ao Simples', () => {
    localStorage.setItem(CHAVE_MODO_DO_EDITOR, 'outro');
    expect(lerModoDoEditor()).toBe('simple');
  });

  it('CA-48.4: leitura bloqueada volta ao Simples', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(lerModoDoEditor()).toBe('simple');
  });

  it('CA-48.3: tenta salvar a preferência sem lançar erro quando a escrita está bloqueada', () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqueado');
    });
    expect(() => salvarModoDoEditor('simple')).not.toThrow();
  });
});
