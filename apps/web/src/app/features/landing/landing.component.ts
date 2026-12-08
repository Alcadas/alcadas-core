import { CommonModule } from '@angular/common';
import { Component, inject, signal } from '@angular/core';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

export const URL_DOCUMENTACAO = 'https://github.com/Alcadas/alcadas-docs';

export interface LandingFeature {
  icon: string;
  title: string;
  description: string;
  accent: string;
}

export interface LandingFaq {
  question: string;
  answer: string;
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

  readonly urlDocumentacao = URL_DOCUMENTACAO;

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

  readonly openFaqIndex = signal<number | null>(0);

  readonly faqs: LandingFaq[] = [
    {
      question: 'Como funcionam as alçadas e os fluxos automáticos?',
      answer:
        'Cada categoria e departamento pode ter um fluxo próprio com faixas de valor, quórum simples ou duplo e SLA. Quando um pedido é criado, o sistema identifica o fluxo correspondente e encaminha apenas para os aprovadores necessários.',
    },
    {
      question: 'O que acontece se uma solicitação quebrar uma regra ou ultrapassar o teto?',
      answer:
        'O motor de regras intercepta automaticamente o pedido, sinaliza o motivo (teto excedido, suspeita de fracionamento em 30 dias ou duplicidade em 7 dias) e devolve para ajuste ou escalona para o nível superior conforme configurado.',
    },
    {
      question: 'Como funciona a Segregação de Funções (SoD)?',
      answer:
        'Quem cria a solicitação nunca pode aprovar o próprio pedido. Além disso, o sistema valida papéis e departamentos no backend antes de qualquer transição de estado.',
    },
    {
      question: 'As aprovações possuem validade para auditoria?',
      answer:
        'Sim. Toda criação, ajuste, aprovação ou rejeição grava um elo encadeado com hash criptográfico SHA-256 e carimbo de data/hora, além de rubrica digital na decisão final.',
    },
    {
      question: 'Posso testar o sistema antes de configurar minha empresa?',
      answer:
        'Sim. Ao clicar em "Ir para o Sistema", você pode entrar com uma conta corporativa ou usar o acesso de demonstração para explorar fluxos, solicitações, aprovações e trilha de auditoria.',
    },
  ];

  toggleFaq(index: number): void {
    this.openFaqIndex.update((current) => (current === index ? null : index));
  }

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
