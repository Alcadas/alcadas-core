import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuditComponent } from './audit.component';
import { RequestsService } from '../requests/services/requests.service';

describe('AuditComponent (US-07, US-08, US-13)', () => {
  let fixture: ComponentFixture<AuditComponent>;
  let component: AuditComponent;
  let requestsService: RequestsService;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AuditComponent],
      providers: [RequestsService, provideRouter([])],
    }).compileComponents();

    requestsService = TestBed.inject(RequestsService);
    requestsService.seedForTesting();
    jest.spyOn(requestsService, 'loadRawTrail').mockReturnValue(
      of([
        {
          sequencia: 1,
          tipoEvento: 'CRIACAO_SOLICITACAO',
          authorId: 'user-1',
          authorRole: 'SOLICITANTE',
          timestampUtc: '2026-11-29T10:00:00.000Z',
          hashAnterior: '0'.repeat(64),
          hashAtual: 'a'.repeat(64),
          payload: {},
        },
      ]),
    );
    jest.spyOn(requestsService, 'verifyTrail').mockReturnValue(
      of({
        status: 'INTEGRA',
        totalElos: 1,
        tempoProcessamentoMs: 2,
        eloInconsistente: null,
        mensagem: 'Cadeia criptográfica íntegra.',
      }),
    );

    fixture = TestBed.createComponent(AuditComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
  });

  it('lista solicitações e carrega os elos reais da trilha e o pipeline estilo GitHub Actions ao selecionar', () => {
    expect(component.filteredRequests().length).toBeGreaterThan(0);
    expect(component.trailBlocks().length).toBe(1);
    expect(fixture.nativeElement.querySelector('[data-testid="workflow-actions-pipeline"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelectorAll('[data-testid="audit-trail-block"]').length).toBe(1);
  });

  it('executa verificação determinística e exibe banner de integridade', () => {
    component.verifyCurrentTrail();
    fixture.detectChanges();

    expect(component.verification()?.status).toBe('INTEGRA');
    const banner = fixture.nativeElement.querySelector('[data-testid="verification-result"]');
    expect(banner?.textContent).toContain('Trilha íntegra');
  });

  it('CA-46.6 nomeia a trilha de auditoria protegida no cabeçalho do grafo', async () => {
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    const grafo = element.querySelector('app-audit-trail-graph');
    expect(grafo?.querySelector('h1, h2, h3, h4')?.textContent?.trim()).toBe('Trilha de auditoria protegida');
  });
});
