import { TestBed } from '@angular/core/testing';
import { SidebarService } from './sidebar.service';

function simularLargura(estreita: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (consulta: string) => ({
      matches: estreita && consulta.includes('767.98px'),
      media: consulta,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

describe('SidebarService (#178 · CA-26.2)', () => {
  const original = window.matchMedia;

  afterEach(() => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: original });
  });

  function criar(): SidebarService {
    TestBed.resetTestingModule();
    return TestBed.inject(SidebarService);
  }

  it('começa recolhida em tela estreita (menos de 768 px)', () => {
    simularLargura(true);
    const servico = criar();
    expect(servico.isCollapsed()).toBe(true);
    expect(servico.ehTelaEstreita()).toBe(true);
  });

  it('começa aberta em tela larga', () => {
    simularLargura(false);
    const servico = criar();
    expect(servico.isCollapsed()).toBe(false);
    expect(servico.ehTelaEstreita()).toBe(false);
  });

  it('continua aberta quando o navegador não tem matchMedia', () => {
    Object.defineProperty(window, 'matchMedia', { configurable: true, writable: true, value: undefined });
    const servico = criar();
    expect(servico.isCollapsed()).toBe(false);
  });

  it('o usuário ainda abre e recolhe pelo botão', () => {
    simularLargura(true);
    const servico = criar();
    servico.toggle();
    expect(servico.isCollapsed()).toBe(false);
    servico.toggle();
    expect(servico.isCollapsed()).toBe(true);
  });
});
