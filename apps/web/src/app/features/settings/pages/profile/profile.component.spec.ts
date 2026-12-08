import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { ProfileComponent } from './profile.component';
import { SettingsService } from '../../services/settings.service';

describe('ProfileComponent', () => {
  let component: ProfileComponent;
  let fixture: ComponentFixture<ProfileComponent>;
  let settingsService: SettingsService;

  it('CA-49.3 e CA-49.4: Tentar novamente solicita nova carga após uma falha', async () => {
    const recarregar = jest.spyOn(settingsService, 'carregarOuSincronizarTenantsComBackend').mockImplementation(() => undefined);
    try {
      settingsService.erroCarregarTenants.set('Falha simulada de carregamento.');
      await fixture.whenStable();

      const element: HTMLElement = fixture.nativeElement;
      const retry = element.querySelector<HTMLButtonElement>('[role="alert"] button.tentar-novamente');
      expect(retry?.textContent?.trim()).toBe('Tentar novamente');
      retry?.click();

      expect(recarregar).toHaveBeenCalledTimes(1);
    } finally {
      recarregar.mockRestore();
    }
  });

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [SettingsService, provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(ProfileComponent);
    component = fixture.componentInstance;
    settingsService = TestBed.inject(SettingsService);
    fixture.detectChanges();
  });

  it('deve criar o componente de perfil', () => {
    expect(component).toBeTruthy();
  });

  it('sem seção definida na rota, mostra "Meus dados" (detalhes e contatos) sem abas', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(component.sections).toEqual(['details', 'contacts']);
    expect(el.querySelector('h1')?.textContent).toContain('Meus dados');
    expect(el.querySelector('.settings-tabs-nav')).toBeNull();
  });

  it('não exibe atalhos para a gestão da empresa, que já está no menu', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('a[href="/configuracoes/organizacao"]')).toBeNull();
    expect(el.textContent).not.toContain('Gerir Organização');
    expect(el.textContent).not.toContain('Editar Empresa');
  });

  it('na rota "Minha alçada", mostra alçada e histórico', () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        SettingsService,
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { sections: ['authority', 'history'] } } } },
      ],
    });
    const f = TestBed.createComponent(ProfileComponent);
    f.detectChanges();

    expect(f.componentInstance.showSection('authority')).toBe(true);
    expect(f.componentInstance.showSection('details')).toBe(false);
    expect((f.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain('Minha alçada');
  });

  it('deve salvar alterações válidas do perfil pessoal', () => {
    component.form.patchValue({
      displayName: 'Julia C. Santana',
      fullName: 'Julia Campos Santana',
    });
    component.save();
    expect(settingsService.userProfile().displayName).toBe('Julia C. Santana');
    expect(component.savedFeedback()).toBe(true);
  });

  it('deve adicionar e remover e-mail secundário de contato', () => {
    const initialCount = settingsService.userProfile().additionalEmails.length;
    component.newContactEmail.set('julia.secundario@startop.com.br');
    component.addEmail();
    expect(settingsService.userProfile().additionalEmails.length).toBe(
      initialCount + 1,
    );

    component.removeEmail('julia.secundario@startop.com.br');
    expect(settingsService.userProfile().additionalEmails.length).toBe(
      initialCount,
    );
  });

  it('não salva telefone com letras', () => {
    const telefoneAntes = settingsService.userProfile().phone;
    component.form.controls.phone.setValue('anaclarateixeira');
    component.save();

    expect(component.form.controls.phone.hasError('phone')).toBe(true);
    expect(settingsService.userProfile().phone).toBe(telefoneAntes);
  });

  it('máscara do telefone descarta letras ao digitar', () => {
    component.form.controls.phone.setValue('61abc999990000');
    component.maskPhone();
    expect(component.form.controls.phone.value).toBe('+55 (61) 99999-0000');
  });

  describe('#116: histórico em Minha alçada', () => {
    function criarMinhaAlcada() {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [ProfileComponent],
        providers: [
          SettingsService,
          provideRouter([]),
          { provide: ActivatedRoute, useValue: { snapshot: { data: { sections: ['authority', 'history'] } } } },
        ],
      });
      const f = TestBed.createComponent(ProfileComponent);
      f.detectChanges();
      return f;
    }

    it('sem assinaturas, explica como o histórico é preenchido', () => {
      const f = criarMinhaAlcada();
      const vazio = (f.nativeElement as HTMLElement).querySelector('[data-testid="history-empty"]');
      expect(vazio?.textContent).toContain('Você ainda não assinou nenhuma solicitação');
    });

    it('lista as solicitações assinadas', () => {
      const f = criarMinhaAlcada();
      TestBed.inject(SettingsService).registrarDeliberacaoAssinada({
        code: '#SOL-001',
        title: 'Compra de notebooks',
        department: 'TI',
        amount: 12000,
        action: 'APROVADA',
        date: '01/12/2026, 15:00:00',
        hash: 'abc...def',
      });
      f.detectChanges();

      const el = f.nativeElement as HTMLElement;
      expect(el.querySelector('[data-testid="history-empty"]')).toBeNull();
      expect(el.querySelector('.history-row-card')?.textContent).toContain('Compra de notebooks');
    });
  });
});
