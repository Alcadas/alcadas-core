import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

export interface LandingFeature {
  icon: string;
  title: string;
  description: string;
  accent: string;
}

@Component({
  selector: 'app-landing',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './landing.component.html',
  styleUrl: './landing.component.scss',
})
export class LandingComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  readonly features: LandingFeature[] = [
    {
      icon: 'view_kanban',
      title: 'Kanban de Solicitações',
      description:
        'Acompanhe pedidos em tempo real nas colunas Em Análise, Em Ajustes, Aprovadas e Recusadas com arraste interativo e anexos comprobatórios.',
      accent: '#644ef3',
    },
    {
      icon: 'account_tree',
      title: 'Construtor Visual de Fluxos',
      description:
        'Modele esteiras de aprovação multi-etapas por centro de custo, categoria e faixa de valor sem depender de código.',
      accent: '#0ea5e9',
    },
    {
      icon: 'rule',
      title: 'Motor de Regras Automáticas',
      description:
        'Solicitações fora do teto orçamentário são interceptadas automaticamente e devolvidas para ajuste antes de sobrecarregar os gestores.',
      accent: '#f59e0b',
    },
    {
      icon: 'draw',
      title: 'Assinatura Digital & SHA-256',
      description:
        'Cada aprovação recebe rubrica digital, carimbo de tempo e hash criptográfico encadeado para auditoria inviolável.',
      accent: '#10b981',
    },
    {
      icon: 'verified_user',
      title: 'Segregação de Funções (SoD)',
      description:
        'Bloqueio nativo de auto-aprovação e controle estrito de alçadas por departamento, cargo e limite financeiro.',
      accent: '#ec4899',
    },
    {
      icon: 'domain',
      title: 'Arquitetura Multi-Tenant',
      description:
        'Isolamento completo de dados por organização, gestão de membros, delegações temporárias e trilha de conformidade.',
      accent: '#6366f1',
    },
  ];

  goToSystem(): void {
    if (this.authService.isAuthenticated()) {
      void this.router.navigate(['/dashboard']);
    } else {
      void this.router.navigate(['/login']);
    }
  }

  scrollToSection(sectionId: string): void {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(sectionId);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}
