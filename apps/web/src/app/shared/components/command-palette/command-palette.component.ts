import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  ViewChild,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../../core/auth/auth.service';
import { RequestsService } from '../../../features/requests/services/requests.service';
import { SettingsService } from '../../../features/settings/services/settings.service';
import { CommandPaletteService } from './command-palette.service';

export interface CommandItem {
  id: string;
  group: 'Ações rápidas' | 'Ir para' | 'Solicitações';
  label: string;
  subtitle?: string;
  icon: string;
  route: string;
  queryParams?: Record<string, string>;
  keywords: string;
  shortcut?: string;
  altKey?: string;
}

@Component({
  selector: 'app-command-palette',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './command-palette.component.html',
  styleUrl: './command-palette.component.scss',
})
export class CommandPaletteComponent {
  readonly palette = inject(CommandPaletteService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService, { optional: true });
  private readonly settingsService = inject(SettingsService, { optional: true });
  private readonly requestsService = inject(RequestsService, { optional: true });

  @ViewChild('searchInput') searchInputRef?: ElementRef<HTMLInputElement>;

  readonly query = signal<string>('');
  readonly activeIndex = signal<number>(0);

  constructor() {
    effect(() => {
      if (this.palette.isOpen()) {
        this.query.set('');
        this.activeIndex.set(0);
        setTimeout(() => this.searchInputRef?.nativeElement?.focus(), 0);
      }
    });
  }

  private canAccess(url: string): boolean {
    if (!this.settingsService) return true;
    return this.settingsService.canCurrentUserAccessUrl(url);
  }

  readonly allItems = computed<CommandItem[]>(() => {
    const items: CommandItem[] = [];

    if (this.canAccess('/solicitacoes')) {
      items.push({
        id: 'acao-nova-solicitacao',
        group: 'Ações rápidas',
        label: 'Nova Solicitação',
        subtitle: 'Abrir formulário de criação de pedido',
        icon: 'add_circle',
        route: '/solicitacoes/nova',
        keywords: 'nova criar pedido solicitacao compra despesa',
        shortcut: 'Alt+N',
        altKey: 'n',
      });
    }

    if (this.canAccess('/aprovacoes')) {
      items.push({
        id: 'acao-aprovacoes-pendentes',
        group: 'Ações rápidas',
        label: 'Ver pendências de aprovação',
        subtitle: 'Abrir fila filtrada em Pendentes',
        icon: 'pending_actions',
        route: '/aprovacoes',
        queryParams: { status: 'PENDENTE' },
        keywords: 'aprovar pendentes fila deliberar assinar',
        shortcut: 'Alt+P',
        altKey: 'p',
      });
    }

    if (this.canAccess('/alcadas/minhas-alcadas')) {
      items.push({
        id: 'acao-novo-fluxo',
        group: 'Ações rápidas',
        label: 'Gerenciar fluxos de alçada',
        subtitle: 'Criar ou editar esteiras por categoria',
        icon: 'account_tree',
        route: '/alcadas/minhas-alcadas',
        keywords: 'fluxo alcada criar categoria regra teto',
        shortcut: 'Alt+L',
        altKey: 'l',
      });
    }

    const paginas: Array<{
      id: string;
      label: string;
      icon: string;
      route: string;
      keywords: string;
      shortcut?: string;
      altKey?: string;
    }> = [
      { id: 'nav-dashboard', label: 'Dashboard', icon: 'dashboard', route: '/dashboard', keywords: 'inicio painel kpi resumo', shortcut: 'Alt+D', altKey: 'd' },
      { id: 'nav-solicitacoes', label: 'Solicitações', icon: 'receipt_long', route: '/solicitacoes', keywords: 'pedidos minhas compras', shortcut: 'Alt+S', altKey: 's' },
      { id: 'nav-aprovacoes', label: 'Aprovações', icon: 'task_alt', route: '/aprovacoes', keywords: 'aprovar assinar deliberar', shortcut: 'Alt+A', altKey: 'a' },
      { id: 'nav-fluxos', label: 'Fluxos & Auditoria', icon: 'account_tree', route: '/alcadas/minhas-alcadas', keywords: 'alcadas esteiras fluxos auditoria', shortcut: 'Alt+F', altKey: 'f' },
      { id: 'nav-regras', label: 'Regras Reutilizáveis', icon: 'rule', route: '/alcadas/regras', keywords: 'catalogo regras teto sla quorum', shortcut: 'Alt+R', altKey: 'r' },
      { id: 'nav-riscos', label: 'Motor de Riscos', icon: 'security', route: '/riscos', keywords: 'fracionamento duplicidade fraude', shortcut: 'Alt+M', altKey: 'm' },
      { id: 'nav-auditoria', label: 'Auditoria Geral (SHA-256)', icon: 'fact_check', route: '/auditoria', keywords: 'trilha hash integridade exportar', shortcut: 'Alt+H', altKey: 'h' },
      { id: 'nav-delegacoes', label: 'Delegações', icon: 'supervisor_account', route: '/delegacoes', keywords: 'substituto ferias delegar aprovacao', shortcut: 'Alt+G', altKey: 'g' },
      { id: 'nav-organizacao', label: 'Organização & Membros', icon: 'corporate_fare', route: '/configuracoes/organizacao', keywords: 'empresa departamentos centros custo membros', shortcut: 'Alt+O', altKey: 'o' },
      { id: 'nav-config', label: 'Perfil & Segurança', icon: 'settings', route: '/configuracoes/perfil', keywords: 'perfil senha conta seguranca', shortcut: 'Alt+U', altKey: 'u' },
      { id: 'nav-tutoriais', label: 'Tutoriais e Guia', icon: 'school', route: '/tutoriais', keywords: 'ajuda manual faq', shortcut: 'Alt+T', altKey: 't' },
    ];

    for (const p of paginas) {
      if (this.canAccess(p.route)) {
        items.push({
          id: p.id,
          group: 'Ir para',
          label: p.label,
          icon: p.icon,
          route: p.route,
          keywords: p.keywords,
          shortcut: p.shortcut,
          altKey: p.altKey,
        });
      }
    }

    if (this.canAccess('/solicitacoes')) {
      const reqs = this.requestsService?.requests() ?? [];
      for (const req of reqs.slice(0, 20)) {
        items.push({
          id: `req-${req.id}`,
          group: 'Solicitações',
          label: `${req.codigo} · ${req.titulo}`,
          subtitle: `${req.statusLabel} · ${req.categoriaLabel}`,
          icon: 'description',
          route: '/solicitacoes',
          queryParams: { q: req.codigo },
          keywords: `${req.codigo} ${req.titulo} ${req.centroCustoNome} ${req.statusLabel}`.toLowerCase(),
        });
      }
    }

    return items;
  });

  readonly filteredItems = computed<CommandItem[]>(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.allItems();
    if (!q) {
      return all.filter((i) => i.group !== 'Solicitações').slice(0, 16);
    }
    return all
      .filter(
        (i) =>
          i.label.toLowerCase().includes(q) ||
          (i.subtitle ?? '').toLowerCase().includes(q) ||
          i.keywords.toLowerCase().includes(q),
      )
      .slice(0, 12);
  });

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      if (this.authService && !this.authService.isAuthenticated()) return;
      event.preventDefault();
      this.palette.toggle();
      return;
    }

    if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (this.authService && !this.authService.isAuthenticated()) return;
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === '/') {
        event.preventDefault();
        this.palette.toggle();
        return;
      }
      const match = this.allItems().find((i) => i.altKey === key);
      if (match) {
        event.preventDefault();
        this.execute(match);
        return;
      }
    }

    if (!this.palette.isOpen()) return;

    if (event.key === 'Escape') {
      event.preventDefault();
      this.palette.close();
      return;
    }

    const lista = this.filteredItems();
    if (lista.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.activeIndex.update((i) => (i + 1) % lista.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.activeIndex.update((i) => (i - 1 + lista.length) % lista.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = lista[this.activeIndex()] ?? lista[0];
      if (chosen) {
        this.execute(chosen);
      }
    }
  }

  onQueryChange(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
  }

  execute(item: CommandItem): void {
    this.palette.close();
    void this.router.navigate([item.route], {
      queryParams: item.queryParams,
    });
  }
}
