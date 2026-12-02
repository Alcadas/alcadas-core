import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { DialogModalComponent } from './dialog-modal.component';

@Component({
  standalone: true,
  imports: [DialogModalComponent],
  template: `
    <button id="abrir" type="button">Abrir</button>
    <app-dialog-modal [isOpen]="aberto()" title="Detalhes" subtitle="Sub" (closed)="fechou = fechou + 1">
      <button id="primeiro" type="button">Primeiro</button>
      <button id="ultimo" type="button" modal-footer>Último</button>
    </app-dialog-modal>
  `,
})
class HostComponent {
  readonly aberto = signal(false);
  fechou = 0;
}

describe('DialogModalComponent (#120 — modal acessível)', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  const el = (seletor: string) => fixture.nativeElement.querySelector(seletor) as HTMLElement;

  function abrir(): void {
    el('#abrir').focus();
    host.aberto.set(true);
    fixture.detectChanges();
    tick();
  }

  function tab(shiftKey = false): KeyboardEvent {
    const evento = new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true });
    document.activeElement?.dispatchEvent(evento);
    return evento;
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [HostComponent] }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => fixture.nativeElement.remove());

  it('não renderiza nada fechado', () => {
    expect(el('[role="dialog"]')).toBeNull();
  });

  it('tem role dialog, aria-modal e título/subtítulo ligados por aria', fakeAsync(() => {
    abrir();
    const dialogo = el('[role="dialog"]');
    expect(dialogo.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dialogo.getAttribute('aria-labelledby')!)?.textContent).toContain('Detalhes');
    expect(document.getElementById(dialogo.getAttribute('aria-describedby')!)?.textContent).toContain('Sub');
  }));

  it('ao abrir, leva o foco para dentro do modal', fakeAsync(() => {
    abrir();
    expect(el('[role="dialog"]').contains(document.activeElement)).toBe(true);
  }));

  it('Tab no último elemento volta para o primeiro, e Shift+Tab no primeiro vai para o último', fakeAsync(() => {
    abrir();
    const focaveis = Array.from(el('[role="dialog"]').querySelectorAll<HTMLElement>('button'));
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];

    ultimo.focus();
    expect(tab().defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(primeiro);

    expect(tab(true).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(ultimo);
  }));

  it('Esc fecha só quando está aberto', fakeAsync(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.fechou).toBe(0);

    abrir();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(host.fechou).toBe(1);
  }));

  it('clique no fundo e no botão Fechar fecham o modal', fakeAsync(() => {
    abrir();
    el('.dialog-backdrop').click();
    el('.dialog-close-btn').click();
    expect(host.fechou).toBe(2);
  }));

  it('ao fechar, devolve o foco para quem abriu', fakeAsync(() => {
    abrir();
    host.aberto.set(false);
    fixture.detectChanges();
    tick();
    expect(document.activeElement).toBe(el('#abrir'));
  }));
});
