import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SidebarComponent } from './sidebar.component';
import { SettingsService } from '../../../features/settings/services/settings.service';

describe('SidebarComponent (IHC / Navegação)', () => {
  let fixture: ComponentFixture<SidebarComponent>;
  let component: SidebarComponent;
  let settingsService: SettingsService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SidebarComponent],
      providers: [provideRouter([])],
    }).compileComponents();

    settingsService = TestBed.inject(SettingsService);
    fixture = TestBed.createComponent(SidebarComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('divide o menu em Operação e Governança com rótulos curtos e acesso a Riscos e Auditoria para perfis autorizados', () => {
    settingsService.syncSessionContext({
      email: 'cfo@startop.com.br',
      tenantId: 'startop',
      role: 'DIRETOR_CFO',
    });
    fixture.detectChanges();

    expect(component.operationMenuItems().map((i) => i.label)).toEqual([
      'Início',
      'Aprovações',
    ]);
    expect(component.governanceMenuItems().map((i) => i.label)).toEqual([
      'Fluxos & Auditoria',
      'Regras',
      'Riscos',
    ]);
  });

  it('exibe Fluxos & Auditoria para o perfil AUDITOR na seção Governança', () => {
    settingsService.syncSessionContext({
      email: 'auditor@startop.com.br',
      tenantId: 'startop',
      role: 'AUDITOR',
    });
    fixture.detectChanges();

    expect(component.governanceMenuItems().map((i) => i.label)).toEqual([
      'Fluxos & Auditoria',
      'Riscos',
    ]);
  });

  it('oculta o grupo Governança para perfil SOLICITANTE e mantém apenas itens operacionais permitidos', () => {
    settingsService.syncSessionContext({
      email: 'ana.clara@startop.com.br',
      tenantId: 'startop',
      role: 'SOLICITANTE',
    });
    fixture.detectChanges();

    expect(component.governanceMenuItems()).toEqual([]);
    const opIds = component.operationMenuItems().map((i) => i.id);
    expect(opIds).toContain('solicitacoes');
    expect(opIds).not.toContain('aprovacoes');
  });

  it('marca o item ativo com aria-current="page"', () => {
    const activeBtn = fixture.nativeElement.querySelector('button.nav-item[aria-current="page"]');
    expect(activeBtn).not.toBeNull();
  });
});
