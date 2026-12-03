import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EloAuditoriaDto } from '@alcadas-core/models';
import { AuditTrailGraphComponent } from './audit-trail-graph.component';
import { construirGrafoTrilha, tempoRelativoPtBr } from './audit-trail-graph.model';

const ELOS_EXEMPLO: EloAuditoriaDto[] = [
  {
    sequencia: 1,
    tipoEvento: 'CRIACAO_SOLICITACAO',
    authorId: 'ana.silva',
    authorRole: 'SOLICITANTE',
    timestampUtc: '2026-12-03T10:00:00.000Z',
    hashAnterior: '0'.repeat(64),
    hashAtual: '1111aaaa'.repeat(8),
    payload: { valor: 4500 },
  },
  {
    sequencia: 2,
    tipoEvento: 'BLOQUEIO_FRACIONAMENTO',
    authorId: 'motor-risco',
    authorRole: 'SOLICITANTE',
    timestampUtc: '2026-12-03T10:01:00.000Z',
    hashAnterior: '1111aaaa'.repeat(8),
    hashAtual: '2222bbbb'.repeat(8),
    payload: { somaJanela30Dias: 12000 },
  },
  {
    sequencia: 3,
    tipoEvento: 'PEDIDO_AJUSTE',
    authorId: 'carlos.gerente',
    authorRole: 'APROVADOR_N2',
    timestampUtc: '2026-12-03T11:00:00.000Z',
    hashAnterior: '2222bbbb'.repeat(8),
    hashAtual: '3333cccc'.repeat(8),
    payload: { motivo: 'Anexar três orçamentos comparativos' },
  },
  {
    sequencia: 4,
    tipoEvento: 'REENVIO_SOLICITACAO',
    authorId: 'ana.silva',
    authorRole: 'SOLICITANTE',
    timestampUtc: '2026-12-03T11:30:00.000Z',
    hashAnterior: '3333cccc'.repeat(8),
    hashAtual: '4444dddd'.repeat(8),
    payload: { valor: 4200 },
  },
  {
    sequencia: 5,
    tipoEvento: 'APROVACAO',
    authorId: 'diretor.cfo',
    authorRole: 'DIRETOR_CFO',
    timestampUtc: '2026-12-03T12:00:00.000Z',
    hashAnterior: '4444dddd'.repeat(8),
    hashAtual: '5555eeee'.repeat(8),
    payload: { observacao: 'Aprovado dentro do orçamento do trimestre' },
  },
];

describe('construirGrafoTrilha', () => {
  it('ordena do mais recente para o mais antigo e classifica as 3 pistas (principal, ajuste e risco)', () => {
    const agora = Date.parse('2026-12-03T14:00:00.000Z');
    const nos = construirGrafoTrilha(ELOS_EXEMPLO, agora);

    expect(nos.map((n) => n.sequencia)).toEqual([5, 4, 3, 2, 1]);
    expect(nos[0].isHead).toBe(true);
    expect(nos[0].lane).toBe(0);
    expect(nos[0].branchKind).toBe('main');

    // Elo 3 = PEDIDO_AJUSTE (pista laranja)
    expect(nos[2].lane).toBe(1);
    expect(nos[2].branchKind).toBe('adjust');
    expect(nos[2].description).toContain('Anexar três orçamentos');

    // Elo 2 = BLOQUEIO_FRACIONAMENTO (pista vermelha)
    expect(nos[3].lane).toBe(2);
    expect(nos[3].branchKind).toBe('risk');
    expect(nos[3].description).toContain('12.000');

    // Elo 1 = gênese na pista principal
    expect(nos[4].lane).toBe(0);
    expect(nos[4].isLast).toBe(true);
  });

  it('formata tempo relativo em português corretamente', () => {
    const base = Date.parse('2026-12-03T14:00:00.000Z');
    expect(tempoRelativoPtBr('2026-12-03T13:59:30.000Z', base)).toBe('agora');
    expect(tempoRelativoPtBr('2026-12-03T13:45:00.000Z', base)).toBe('há 15 min');
    expect(tempoRelativoPtBr('2026-12-03T12:00:00.000Z', base)).toBe('há 2 horas');
    expect(tempoRelativoPtBr('2026-12-02T12:00:00.000Z', base)).toBe('ontem');
  });
});

describe('AuditTrailGraphComponent', () => {
  let fixture: ComponentFixture<AuditTrailGraphComponent>;
  let component: AuditTrailGraphComponent;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AuditTrailGraphComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(AuditTrailGraphComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('elos', ELOS_EXEMPLO);
    fixture.componentRef.setInput('mode', 'full');
    fixture.detectChanges();
  });

  it('renderiza todos os elos com SVG e data-testid="audit-trail-block"', () => {
    const blocos = fixture.nativeElement.querySelectorAll('[data-testid="audit-trail-block"]');
    expect(blocos.length).toBe(5);
    expect(fixture.nativeElement.querySelectorAll('svg.graph-svg').length).toBe(5);
  });

  it('abre o popover ao clicar em uma linha, expande hashes SHA-256 e fecha com Escape', () => {
    const botoes = fixture.nativeElement.querySelectorAll('.graph-row-btn') as NodeListOf<HTMLButtonElement>;
    botoes[0].click();
    fixture.detectChanges();

    const popover = fixture.nativeElement.querySelector('[data-testid="audit-trail-popover"]');
    expect(popover).toBeTruthy();
    expect(popover.textContent).toContain('diretor.cfo');
    expect(popover.textContent).toContain('Aprovado dentro do orçamento');

    const btnTech = fixture.nativeElement.querySelector('[data-testid="btn-toggle-tech"]') as HTMLButtonElement;
    btnTech.click();
    fixture.detectChanges();

    const tech = fixture.nativeElement.querySelector('[data-testid="audit-trail-tech"]');
    expect(tech).toBeTruthy();
    expect(tech.textContent).toContain('5555eeee');

    component.onEscapeKey();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="audit-trail-popover"]')).toBeNull();
  });

  it('exibe estado vazio quando não há elos', () => {
    fixture.componentRef.setInput('elos', []);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-testid="audit-trail-empty"]')).toBeTruthy();
  });
});
