import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RequestItem } from '../requests/requests.models';
import { LoadState, RequestsService } from '../requests/services/requests.service';
import { RisksComponent } from './risks.component';

function criarItem(parcial: Partial<RequestItem>): RequestItem {
  return {
    id: 'sol-1',
    codigo: 'REQ-001',
    titulo: 'Compra de notebooks',
    descricao: 'Aquisição de equipamentos',
    categoria: 'EQUIPAMENTOS',
    categoriaLabel: 'Equipamentos',
    categoriaIcon: 'computer',
    categoriaColor: '#4f46e5',
    centroCustoId: 'cc-ti',
    centroCustoNome: 'Tecnologia & Infraestrutura',
    departamento: 'TI',
    valor: 2500.01,
    prioridade: 'ALTA',
    status: 'PENDENTE',
    statusLabel: 'Pendente',
    statusIcon: 'schedule',
    versao: 1,
    dataCriacao: '2026-11-29T12:00:00.000Z',
    dataAtualizacao: '2026-11-29T12:00:00.000Z',
    solicitante: { id: 'usr-1', nome: 'Solicitante', cargo: 'Analista' },
    anexos: [],
    fluxoDestinado: {
      nome: 'Alçada N3',
      totalEtapas: 3,
      etapaAtualNome: 'Aguardando aprovador',
      etapas: [],
    },
    ...parcial,
  };
}

describe('RisksComponent (Issue #139 — Motor de Riscos)', () => {
  let fixture: ComponentFixture<RisksComponent>;
  let component: RisksComponent;
  let requestsSig: ReturnType<typeof signal<RequestItem[]>>;
  let loadStateSig: ReturnType<typeof signal<LoadState>>;
  let loadErrorSig: ReturnType<typeof signal<string | null>>;
  let loadSpy: jest.Mock;

  beforeEach(async () => {
    requestsSig = signal<RequestItem[]>([]);
    loadStateSig = signal<LoadState>('pronto');
    loadErrorSig = signal<string | null>(null);
    loadSpy = jest.fn();

    await TestBed.configureTestingModule({
      imports: [RisksComponent],
      providers: [
        provideRouter([]),
        {
          provide: RequestsService,
          useValue: {
            requests: requestsSig.asReadonly(),
            loadState: loadStateSig.asReadonly(),
            loadError: loadErrorSig.asReadonly(),
            load: loadSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(RisksComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('exibe estado vazio quando não há alertas de risco (#139 / RNF08)', () => {
    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('Todos0');
    expect(text).toContain('Nenhum alerta encontrado');
  });

  it('BUG-04 restaura Todos e recupera os alertas ao limpar uma busca sem resultados', async () => {
    requestsSig.set([
      criarItem({ id: 'sol-split', codigo: 'REQ-SPLIT', splitSuspected: true }),
      criarItem({ id: 'sol-dup', codigo: 'REQ-DUP', suspiciousDuplicate: true }),
    ]);
    component.filtro.set('FRACIONAMENTO');
    component.busca.set('REQ-INEXISTENTE');
    fixture.detectChanges();
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.textContent).toContain('Nenhum alerta encontrado');
    const limpar = Array.from(element.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'Limpar filtros');
    expect(limpar).toBeDefined();
    limpar?.click();
    fixture.detectChanges();
    await fixture.whenStable();

    expect(component.filtro()).toBe('TODOS');
    expect(element.querySelector<HTMLInputElement>('input[aria-label="Buscar alertas de risco"]')?.value).toBe('');
    expect(element.textContent).toContain('REQ-SPLIT');
    expect(element.textContent).toContain('REQ-DUP');
  });

  it('exibe estado de carregamento e estado de erro com botão Tentar novamente (RNF08)', () => {
    loadStateSig.set('carregando');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Carregando alertas de risco');

    loadStateSig.set('erro');
    loadErrorSig.set('Serviço indisponível');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Serviço indisponível');

    const btn: HTMLButtonElement | null = fixture.nativeElement.querySelector('.btn-retry');
    expect(btn).not.toBeNull();
    btn?.click();
    expect(loadSpy).toHaveBeenCalled();
  });

  it('exibe alertas reais de fracionamento (30d) e duplicidade (7d) e aplica filtros (#139)', () => {
    requestsSig.set([
      criarItem({
        id: 'sol-ok',
        codigo: 'REQ-OK',
        splitSuspected: false,
        suspiciousDuplicate: false,
        alertaRisco: null,
      }),
      criarItem({
        id: 'sol-split',
        codigo: 'REQ-SPLIT',
        splitSuspected: true,
        somaJanela30Dias: 5000.01,
        alertaRisco: 'Suspeita de fracionamento (RF05)',
      }),
      criarItem({
        id: 'sol-dup',
        codigo: 'REQ-DUP',
        suspiciousDuplicate: true,
        alertaRisco: 'Suspeita de duplicidade (RF06)',
      }),
    ]);
    fixture.detectChanges();

    expect(component.totalAlertas()).toBe(2);
    expect(component.totalFracionamento()).toBe(1);
    expect(component.totalDuplicidade()).toBe(1);
    expect(fixture.nativeElement.textContent).toContain('Todos2');
    expect(fixture.nativeElement.textContent).toContain('REQ-SPLIT');
    expect(fixture.nativeElement.textContent).toContain('REQ-DUP');
    expect(fixture.nativeElement.textContent).not.toContain('REQ-OK');

    component.filtro.set('FRACIONAMENTO');
    fixture.detectChanges();
    expect(component.alertasFiltrados().map((i) => i.id)).toEqual(['sol-split']);

    component.filtro.set('DUPLICIDADE');
    fixture.detectChanges();
    expect(component.alertasFiltrados().map((i) => i.id)).toEqual(['sol-dup']);
  });
});
