import { Injectable, signal } from '@angular/core';

/** Abaixo disto (celular) a barra lateral começa recolhida, para não esmagar o conteúdo (CA-26.2). */
const CONSULTA_TELA_ESTREITA = '(max-width: 767.98px)';

function telaEstreita(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(CONSULTA_TELA_ESTREITA).matches
  );
}

@Injectable({
  providedIn: 'root',
})
export class SidebarService {
  readonly isCollapsed = signal<boolean>(telaEstreita());

  /** `true` quando a janela tem menos de 768 px de largura. */
  ehTelaEstreita(): boolean {
    return telaEstreita();
  }

  collapse(): void {
    this.isCollapsed.set(true);
  }

  expand(): void {
    this.isCollapsed.set(false);
  }

  toggle(): void {
    this.isCollapsed.update((v) => !v);
  }

  setCollapsed(collapsed: boolean): void {
    this.isCollapsed.set(collapsed);
  }
}
