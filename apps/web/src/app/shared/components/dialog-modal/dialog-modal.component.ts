import { Component, ElementRef, HostListener, effect, input, output, viewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DrawerBadge } from '../right-drawer/right-drawer.component';

const FOCAVEIS =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

let proximoId = 0;

/** Modal acessível: foco preso dentro dele, Esc fecha e o foco volta para quem o abriu. */
@Component({
  selector: 'app-dialog-modal',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dialog-modal.component.html',
  styleUrl: './dialog-modal.component.scss',
})
export class DialogModalComponent {
  readonly isOpen = input<boolean>(false);
  readonly title = input<string>('');
  readonly subtitle = input<string | undefined>(undefined);
  readonly icon = input<string | undefined>(undefined);
  readonly width = input<string>('760px');
  readonly closeOnBackdrop = input<boolean>(true);
  readonly badge = input<DrawerBadge | undefined>(undefined);

  readonly closed = output<void>();

  protected readonly tituloId = `dialog-modal-titulo-${++proximoId}`;
  protected readonly subtituloId = `dialog-modal-subtitulo-${proximoId}`;

  private readonly painel = viewChild<ElementRef<HTMLElement>>('painel');
  private focoAnterior: HTMLElement | null = null;

  constructor() {
    effect(() => {
      if (this.isOpen()) {
        this.focoAnterior = document.activeElement as HTMLElement | null;
        setTimeout(() => this.focarPrimeiro());
      } else if (this.focoAnterior) {
        this.focoAnterior.focus?.();
        this.focoAnterior = null;
      }
    });
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.isOpen()) {
      this.closed.emit();
    }
  }

  onBackdropClick(): void {
    if (this.closeOnBackdrop()) {
      this.closed.emit();
    }
  }

  /** Mantém o Tab circulando entre os elementos do próprio modal. */
  onKeydown(evento: KeyboardEvent): void {
    if (evento.key !== 'Tab') return;
    const focaveis = this.focaveis();
    if (focaveis.length === 0) {
      evento.preventDefault();
      return;
    }
    const primeiro = focaveis[0];
    const ultimo = focaveis[focaveis.length - 1];
    const ativo = document.activeElement;
    if (evento.shiftKey && (ativo === primeiro || !this.painel()?.nativeElement.contains(ativo))) {
      evento.preventDefault();
      ultimo.focus();
    } else if (!evento.shiftKey && ativo === ultimo) {
      evento.preventDefault();
      primeiro.focus();
    }
  }

  private focarPrimeiro(): void {
    const painel = this.painel()?.nativeElement;
    if (!painel) return;
    (this.focaveis()[0] ?? painel).focus();
  }

  private focaveis(): HTMLElement[] {
    const painel = this.painel()?.nativeElement;
    return painel ? Array.from(painel.querySelectorAll<HTMLElement>(FOCAVEIS)) : [];
  }
}
