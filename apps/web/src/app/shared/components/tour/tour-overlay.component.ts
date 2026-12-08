import { Component, HostListener, OnDestroy, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TourService } from '../../../core/services/tour.service';

export interface TargetBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

@Component({
  selector: 'app-tour-overlay',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (tourService.isTourActive() && tourService.currentStep(); as step) {
      <div
        class="tour-overlay-wrapper"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tour-step-title"
      >
        @if (targetBox(); as box) {
          <!-- 4 Painéis Escuros e em Blur cercando o elemento em foco -->
          <!-- runtime: o painel superior termina no topo do alvo medido. -->
          <div
            class="tour-backdrop-panel panel-top"
            [style.height.px]="box.top"
          ></div>

          <!-- runtime: o painel inferior começa na base do alvo medido. -->
          <div
            class="tour-backdrop-panel panel-bottom"
            [style.top.px]="box.top + box.height"
          ></div>

          <!-- runtime: o painel esquerdo acompanha as bordas do alvo medido. -->
          <div class="tour-backdrop-panel panel-left"
            [style.top.px]="box.top" [style.height.px]="box.height" [style.width.px]="box.left"
          ></div>

          <!-- runtime: o painel direito acompanha as bordas do alvo medido. -->
          <div class="tour-backdrop-panel panel-right"
            [style.top.px]="box.top" [style.height.px]="box.height"
            [style.left.px]="box.left + box.width"
          ></div>

          <!-- runtime: a moldura usa a posição e o tamanho do alvo medido. -->
          <div class="tour-spotlight-frame"
            [style.top.px]="box.top" [style.left.px]="box.left"
            [style.width.px]="box.width" [style.height.px]="box.height"
          ></div>
        } @else {
          <!-- Se não houver elemento no passo, fundo inteiro escuro com blur -->
          <div class="tour-backdrop-panel panel-fullscreen"></div>
        }

        <!-- runtime: a posição do cartão depende do alvo e do espaço na tela. -->
        <div class="tour-card"
          [class.has-target]="!!targetBox()"
          [ngStyle]="cardStyle()"
        >
          <!-- Barra de Progresso Superior -->
          <div class="tour-progress-bar">
            <div
              class="tour-progress-fill"
              [style.width.%]="tourService.progressPercentage()"
            ></div>
          </div>

          <!-- Cabeçalho do Card -->
          <div class="tour-card-header">
            <div class="header-badge-group">
              <span class="step-counter">
                Passo {{ tourService.currentStepIndex() + 1 }} de {{ tourService.tourSteps().length }}
              </span>
              @if (step.badge) {
                <span class="context-badge">{{ step.badge }}</span>
              }
            </div>

            <button
              type="button"
              class="btn-close-tour"
              aria-label="Encerrar tour interativo"
              title="Encerrar tour (Esc)"
              (click)="fecharTour()"
            >
              <span class="material-symbols-rounded">close</span>
            </button>
          </div>

          <!-- Conteúdo do Passo -->
          <div class="tour-card-body">
            <div class="step-title-row">
              @if (step.icon) {
                <div class="step-icon-box">
                  <span class="material-symbols-rounded">{{ step.icon }}</span>
                </div>
              }
              <h3 id="tour-step-title" class="step-title">{{ step.title }}</h3>
            </div>

            <p class="step-description">{{ step.description }}</p>

            @if (step.actionHint) {
              <div class="step-hint-box">
                <span class="material-symbols-rounded hint-icon">lightbulb</span>
                <span class="hint-text">{{ step.actionHint }}</span>
              </div>
            }
          </div>

          <!-- Rodapé com Navegação -->
          <div class="tour-card-footer">
            <button
              type="button"
              class="btn-skip-tour"
              (click)="fecharTour()"
            >
              Pular tour
            </button>

            <div class="nav-buttons-group">
              <button
                type="button"
                class="btn-tour-nav"
                [disabled]="tourService.isFirstStep()"
                (click)="anterior()"
                title="Passo anterior"
              >
                <span class="material-symbols-rounded">arrow_back</span>
                <span>Anterior</span>
              </button>

              <button
                type="button"
                class="btn-tour-primary"
                (click)="proximo()"
              >
                <span>{{ tourService.isLastStep() ? 'Concluir Tour' : 'Próximo' }}</span>
                <span class="material-symbols-rounded">
                  {{ tourService.isLastStep() ? 'check' : 'arrow_forward' }}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styleUrl: './tour-overlay.component.scss',
})
export class TourOverlayComponent implements OnDestroy {
  readonly tourService = inject(TourService);

  readonly targetBox = signal<TargetBox | null>(null);
  readonly cardStyle = signal<Record<string, string>>({});
  private activeTargetElement: HTMLElement | null = null;

  private readonly onCapturedScroll = (): void => {
    if (this.tourService.isTourActive()) {
      this.refreshSpotlight(false);
    }
  };

  private readonly onTargetClick = (): void => {
    // Avança o tour interativamente quando o usuário interage diretamente com o elemento destacado
    setTimeout(() => {
      if (this.tourService.isTourActive()) {
        this.proximo();
      }
    }, 180);
  };

  constructor() {
    if (typeof window !== 'undefined') {
      window.addEventListener('scroll', this.onCapturedScroll, true);
    }

    effect(() => {
      const active = this.tourService.isTourActive();
      // Track index so effect re-runs when step changes
      this.tourService.currentStepIndex();

      if (active) {
        this.refreshSpotlight(true);
        setTimeout(() => this.refreshSpotlight(false), 100);
        setTimeout(() => this.refreshSpotlight(false), 280);
      } else {
        this.detachTargetClickListener();
        this.targetBox.set(null);
      }
    });
  }

  ngOnDestroy(): void {
    if (typeof window !== 'undefined') {
      window.removeEventListener('scroll', this.onCapturedScroll, true);
    }
    this.detachTargetClickListener();
  }

  private attachTargetClickListener(el: HTMLElement): void {
    if (this.activeTargetElement === el) return;
    this.detachTargetClickListener();
    this.activeTargetElement = el;
    el.addEventListener('click', this.onTargetClick, { capture: true, once: true });
  }

  private detachTargetClickListener(): void {
    if (this.activeTargetElement) {
      this.activeTargetElement.removeEventListener('click', this.onTargetClick, { capture: true });
      this.activeTargetElement = null;
    }
  }

  @HostListener('window:resize')
  onResize(): void {
    if (this.tourService.isTourActive()) {
      this.refreshSpotlight(false);
    }
  }

  @HostListener('window:scroll')
  onScroll(): void {
    if (this.tourService.isTourActive()) {
      this.refreshSpotlight(false);
    }
  }

  @HostListener('window:keydown.escape')
  onEscape(): void {
    if (this.tourService.isTourActive()) {
      this.fecharTour();
    }
  }

  @HostListener('window:keydown.arrowright')
  onArrowRight(): void {
    if (this.tourService.isTourActive()) {
      this.proximo();
    }
  }

  @HostListener('window:keydown.arrowleft')
  onArrowLeft(): void {
    if (this.tourService.isTourActive()) {
      this.anterior();
    }
  }

  refreshSpotlight(scrollIntoView = false): void {
    if (typeof window === 'undefined') return;
    const step = this.tourService.currentStep();
    if (!step || !step.targetSelector) {
      this.detachTargetClickListener();
      this.targetBox.set(null);
      this.calculateCardPosition(null);
      return;
    }

    try {
      const el = document.querySelector(step.targetSelector) as HTMLElement | null;
      if (el) {
        if (scrollIntoView) {
          try {
            el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          } catch {
            // Ignora se não suportado no ambiente de teste
          }
        }

        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) {
          this.detachTargetClickListener();
          this.targetBox.set(null);
          this.calculateCardPosition(null);
          return;
        }

        const pad = 6;
        const top = Math.max(0, Math.floor(r.top - pad));
        const left = Math.max(0, Math.floor(r.left - pad));
        const width = Math.min(window.innerWidth - left, Math.ceil(r.width + pad * 2));
        const height = Math.min(window.innerHeight - top, Math.ceil(r.height + pad * 2));

        const box: TargetBox = { top, left, width, height };
        this.targetBox.set(box);
        this.calculateCardPosition(box);
        this.attachTargetClickListener(el);
      } else {
        this.detachTargetClickListener();
        this.targetBox.set(null);
        this.calculateCardPosition(null);
      }
    } catch {
      this.detachTargetClickListener();
      this.targetBox.set(null);
      this.calculateCardPosition(null);
    }
  }

  calculateCardPosition(box: TargetBox | null): void {
    if (typeof window === 'undefined') return;

    const isMobile = window.innerWidth < 768;
    if (isMobile) {
      this.cardStyle.set({
        position: 'fixed',
        bottom: '16px',
        left: '16px',
        right: '16px',
        maxWidth: 'calc(100vw - 32px)',
        zIndex: '10002',
      });
      return;
    }

    if (!box) {
      this.cardStyle.set({
        position: 'fixed',
        top: '50%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        width: '420px',
        maxWidth: '90vw',
        zIndex: '10002',
      });
      return;
    }

    const step = this.tourService.currentStep();
    const pref = step?.position || 'bottom';
    const cardWidth = 420;
    const cardHeight = 240;
    const gap = 16;

    // Detectar se o elemento focado está dentro de um modal aberto
    const modalEl = document.querySelector(
      '.modal-card-create, .modal-card-edit, .modal-card, [data-tour="solicitacao-modal"] .modal-card-create, [role="dialog"].modal-overlay .modal-card-create'
    ) as HTMLElement | null;

    if (modalEl) {
      const modalRect = modalEl.getBoundingClientRect();
      const isInsideModal =
        box.top >= modalRect.top - 30 &&
        box.left >= modalRect.left - 30 &&
        box.left + box.width <= modalRect.right + 30;

      if (isInsideModal) {
        // Se a tela for estreita para duas colunas sem sobreposição, ancora na base da viewport
        if (window.innerWidth < 960 || modalRect.width < 640) {
          this.cardStyle.set({
            position: 'fixed',
            bottom: '16px',
            left: '16px',
            right: '16px',
            maxWidth: 'calc(100vw - 32px)',
            zIndex: '10002',
          });
          return;
        }

        let top = 0;
        let left = 0;

        // Se o elemento estiver no rodapé do modal (ex: botão de submeter)
        if (box.top > modalRect.bottom - 90) {
          top = Math.max(modalRect.top + 20, box.top - cardHeight - 16);
          left = Math.min(
            window.innerWidth - cardWidth - 20,
            Math.max(modalRect.left + 24, box.left + box.width - cardWidth)
          );
        } else {
          const targetCenterX = box.left + box.width / 2;
          const modalCenterX = modalRect.left + modalRect.width / 2;

          // Se estiver na coluna esquerda do formulário, projeta o card na coluna direita
          if (targetCenterX < modalCenterX) {
            left = Math.min(
              window.innerWidth - cardWidth - 24,
              modalRect.right - cardWidth - 24
            );
            top = Math.max(
              modalRect.top + 20,
              Math.min(modalRect.bottom - cardHeight - 20, box.top)
            );
          } else {
            // Se estiver na coluna direita (preço, documentos), projeta o card na coluna esquerda
            left = Math.max(24, modalRect.left + 24);
            top = Math.max(
              modalRect.top + 20,
              Math.min(modalRect.bottom - cardHeight - 20, box.top)
            );
          }
        }

        this.cardStyle.set({
          position: 'fixed',
          top: `${Math.round(top)}px`,
          left: `${Math.round(left)}px`,
          width: `${cardWidth}px`,
          maxWidth: 'calc(100vw - 32px)',
          zIndex: '10002',
        });
        return;
      }
    }

    // Posicionamento padrão fora de modais (Dashboard, Tabelas, Filtros, Menus)
    let top = 0;
    let left = 0;

    if (pref === 'right') {
      left = box.left + box.width + gap;
      top = Math.max(16, Math.min(window.innerHeight - cardHeight - 16, box.top));
      if (left + cardWidth > window.innerWidth - 16) {
        left = Math.max(16, window.innerWidth - cardWidth - 16);
        top = Math.min(window.innerHeight - cardHeight - 16, box.top + box.height + gap);
      }
    } else if (pref === 'left') {
      left = Math.max(16, box.left - cardWidth - gap);
      top = Math.max(16, Math.min(window.innerHeight - cardHeight - 16, box.top));
      if (left < 16) {
        left = 16;
        top = Math.min(window.innerHeight - cardHeight - 16, box.top + box.height + gap);
      }
    } else if (pref === 'top') {
      top = Math.max(16, box.top - cardHeight - gap);
      left = Math.max(16, Math.min(window.innerWidth - cardWidth - 16, box.left));
    } else {
      // pref === 'bottom'
      top = box.top + box.height + gap;
      left = Math.max(16, Math.min(window.innerWidth - cardWidth - 16, box.left));
      if (top + cardHeight > window.innerHeight - 16) {
        top = Math.max(16, box.top - cardHeight - gap);
      }
    }

    this.cardStyle.set({
      position: 'fixed',
      top: `${Math.round(top)}px`,
      left: `${Math.round(left)}px`,
      width: `${cardWidth}px`,
      maxWidth: 'calc(100vw - 32px)',
      zIndex: '10002',
    });
  }

  proximo(): void {
    void this.tourService.nextStep();
  }

  anterior(): void {
    void this.tourService.prevStep();
  }

  fecharTour(): void {
    this.tourService.endTour();
  }
}
