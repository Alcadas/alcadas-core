import { Component, DestroyRef, effect, inject, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TourService } from '../../../core/services/tour.service';
import { AuthService } from '../../../core/auth/auth.service';
import { SettingsService } from '../../../features/settings/services/settings.service';

@Component({
  selector: 'app-welcome-modal',
  standalone: true,
  imports: [CommonModule],
  template: `
    @if (tourService.showWelcomeModal()) {
      <div
        class="welcome-modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-modal-title"
        tabindex="0"
        (click)="onOverlayClick($event)"
        (keydown)="onKeyDown($event)"
      >
        <div class="welcome-modal-container">
          <!-- Topo com Ilustração e Gradiente -->
          <div class="welcome-modal-hero">
            <div class="hero-brand-badge">
              <span class="material-symbols-rounded">verified_user</span>
              <span>Alçadas & Governança Corporativa</span>
            </div>
            <h2 id="welcome-modal-title" class="hero-title">
              Bem-vindo ao Alçadas, {{ primeiroNome() }}!
            </h2>
            <p class="hero-subtitle">
              Sua empresa <strong>{{ nomeEmpresa() }}</strong> está pronta para operar com esteiras automatizadas, limites de aprovação e integridade criptográfica.
            </p>
          </div>

          <!-- Pilares do Sistema -->
          <div class="welcome-modal-body">
            <div class="pillars-grid">
              <div class="pillar-card">
                <div class="pillar-icon-box purple">
                  <span class="material-symbols-rounded">receipt_long</span>
                </div>
                <div class="pillar-info">
                  <strong>1. Solicitações Ágeis</strong>
                  <p>Abra pedidos de compras e despesas anexando cotações e centro de custo em poucos cliques.</p>
                </div>
              </div>

              <div class="pillar-card">
                <div class="pillar-icon-box blue">
                  <span class="material-symbols-rounded">rule</span>
                </div>
                <div class="pillar-info">
                  <strong>2. Limites Automáticos</strong>
                  <p>O motor avalia o teto do seu cargo e departamento, direcionando para a esteira certa sem burocracia.</p>
                </div>
              </div>

              <div class="pillar-card">
                <div class="pillar-icon-box green">
                  <span class="material-symbols-rounded">security</span>
                </div>
                <div class="pillar-info">
                  <strong>3. Assinatura e trilha de auditoria protegida</strong>
                  <p>Aprovações com assinatura digital auditável e proteção estrita contra conflitos de interesse.</p>
                </div>
              </div>
            </div>

            <!-- Dica de Central de Tutoriais -->
            <div class="tutorial-tip-box">
              <span class="material-symbols-rounded tip-icon">school</span>
              <div class="tip-content">
                <span>Criamos a <strong>Central de Tutoriais</strong> completa para guiar você passo a passo pelos processos da empresa.</span>
              </div>
            </div>
          </div>

          <!-- Rodapé com Ações -->
          <div class="welcome-modal-footer">
            <button
              type="button"
              class="btn-footer-link"
              (click)="fecharModal()"
              title="Explorar o sistema por conta própria"
            >
              Explorar sozinho
            </button>

            <div class="primary-actions-group">
              <button
                type="button"
                class="btn-footer-secondary"
                (click)="irParaTutoriais()"
                title="Acessar Central de Tutoriais e Manuais"
              >
                <span class="material-symbols-rounded">menu_book</span>
                <span>Ver Tutoriais</span>
              </button>

              <button
                type="button"
                class="btn-footer-primary"
                (click)="iniciarTour()"
                title="Iniciar um tour guiado interativo pelas telas"
              >
                <span class="material-symbols-rounded">play_arrow</span>
                <span>Fazer Tour pelo App</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
  styleUrl: './welcome-modal.component.scss',
})
export class WelcomeModalComponent {
  readonly tourService = inject(TourService);
  private readonly authService = inject(AuthService);
  private readonly settingsService = inject(SettingsService);

  constructor() {
    // Cada pessoa vê o boas-vindas no seu primeiro login; o acesso de desenvolvedor não vê (#109).
    effect(() => {
      const usuario = this.authService.currentUser();
      const desenvolvedor = this.authService.isDeveloper();
      untracked(() => {
        if (!usuario || desenvolvedor) {
          this.tourService.cancelWelcomeOffer();
          return;
        }
        this.tourService.offerWelcomeTo(`${usuario.tenantId ?? ''}:${usuario.id || usuario.email}`);
      });
    });

    inject(DestroyRef).onDestroy(() => {
      this.tourService.cancelWelcomeOffer();
      this.tourService.showWelcomeModal.set(false);
    });
  }

  primeiroNome(): string {
    const nomeCompleto =
      this.authService.currentUser()?.name ||
      this.settingsService.userProfile().displayName ||
      'Colaborador';
    return nomeCompleto.split(' ')[0] || nomeCompleto;
  }

  nomeEmpresa(): string {
    return this.settingsService.organization().tradeName || 'Startop Alçadas';
  }

  onOverlayClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.fecharModal();
    }
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.fecharModal();
    }
  }

  fecharModal(): void {
    this.tourService.dismissWelcomeModal(true);
  }

  iniciarTour(): void {
    this.tourService.startTourFromWelcome();
  }

  irParaTutoriais(): void {
    this.tourService.navigateToTutorials();
  }
}
