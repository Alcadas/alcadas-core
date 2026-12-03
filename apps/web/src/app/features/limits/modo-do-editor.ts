/** Modos do Editor de Fluxo: o formulário com simulador (#189) ou o canvas de nós. */
export type ModoDoEditor = 'simple' | 'advanced';

/** Chave do `localStorage` onde o editor lembra o último modo usado (#196). */
export const CHAVE_MODO_DO_EDITOR = 'alcadas.editorFluxo.modo';

/**
 * Unidade gravada nos fluxos desde que o editor deixou de ter o campo "Unidade" (#196):
 * todo fluxo vale para todas as unidades.
 */
export const UNIDADE_GLOBAL = 'Todas as Unidades (Global)';

/**
 * O modo em que o editor abre: o último que a pessoa escolheu ou, se ela nunca escolheu,
 * o "Simples" (#189). Sem `localStorage` (janela privada, bloqueio), também o "Simples".
 */
export function lerModoDoEditor(): ModoDoEditor {
  try {
    return localStorage.getItem(CHAVE_MODO_DO_EDITOR) === 'advanced' ? 'advanced' : 'simple';
  } catch {
    return 'simple';
  }
}

export function salvarModoDoEditor(modo: ModoDoEditor): void {
  try {
    localStorage.setItem(CHAVE_MODO_DO_EDITOR, modo);
  } catch {
    // Sem armazenamento, o editor só não lembra a escolha.
  }
}
