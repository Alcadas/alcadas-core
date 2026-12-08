import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { LandingComponent, URL_DOCUMENTACAO } from './landing.component';

describe('LandingComponent', () => {
  let fixture: ComponentFixture<LandingComponent>;
  let component: LandingComponent;
  let router: Router;
  let authenticated = false;

  beforeEach(async () => {
    authenticated = false;
    await TestBed.configureTestingModule({
      imports: [LandingComponent],
      providers: [
        {
          provide: Router,
          useValue: { navigate: jest.fn() },
        },
        {
          provide: AuthService,
          useValue: { isAuthenticated: () => authenticated },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(LandingComponent);
    component = fixture.componentInstance;
    router = TestBed.inject(Router);
    fixture.detectChanges();
  });

  it('deve renderizar a página de apresentação com cubos em movimento e funcionalidades', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('Alçadas Inteligentes para');
    expect(el.textContent).toContain('Ir para o Sistema');
    expect(el.querySelectorAll('.cube-gray').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('.cube-amber').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('.cube-green').length).toBeGreaterThan(0);
    expect(el.querySelectorAll('.cube-red').length).toBeGreaterThan(0);
    expect(component.features.length).toBeGreaterThanOrEqual(6);
  });

  it('deve navegar para /login ao clicar em "Ir para o Sistema" quando não autenticado', () => {
    authenticated = false;
    component.goToSystem();
    expect(router.navigate).toHaveBeenCalledWith(['/login']);
  });

  it('deve navegar para /dashboard ao clicar em "Ir para o Sistema" quando já autenticado', () => {
    authenticated = true;
    component.goToSystem();
    expect(router.navigate).toHaveBeenCalledWith(['/dashboard']);
  });

  it('deve exibir seção Como Funciona, SAC de dúvidas com dropdowns e footer', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.querySelector('#como-funciona')).not.toBeNull();
    expect(el.querySelector('#faq')).not.toBeNull();
    expect(el.querySelector('.landing-footer')).not.toBeNull();
    expect(component.faqs.length).toBeGreaterThanOrEqual(4);

    expect(component.openFaqIndex()).toBe(0);
    component.toggleFaq(1);
    expect(component.openFaqIndex()).toBe(1);
    component.toggleFaq(1);
    expect(component.openFaqIndex()).toBeNull();
  });

  it.each([
    ['href', URL_DOCUMENTACAO],
    ['target', '_blank'],
  ])('CA-14 configura %s no link Documentação do rodapé', async (attribute, value) => {
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const link = Array.from(element.querySelectorAll('.landing-footer a'))
      .find((anchor) => anchor.textContent?.trim() === 'Documentação');

    expect(link?.getAttribute(attribute)).toBe(value);
  });

  it('CA-14 protege a abertura do link Documentação com noopener', async () => {
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const link = Array.from(element.querySelectorAll<HTMLAnchorElement>('.landing-footer a'))
      .find((anchor) => anchor.textContent?.trim() === 'Documentação');

    expect(link?.relList.contains('noopener')).toBe(true);
  });
});
