import { ComponentFixture, TestBed } from '@angular/core/testing';
import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { LOCALE_ID } from '@angular/core';
import { provideRouter } from '@angular/router';
import { TutorialsComponent } from './tutorials.component';

describe('TutorialsComponent', () => {

  it('CA-46.4: formata o valor do simulador em reais sem centavos', async () => {
    component.selectTab('alcadas');
    component.simValue.set(1234);
    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('.sim-val-display')?.textContent?.replace(/\s+/g, ' ').trim())
      .toBe('R$ 1.234');
  });
  let component: TutorialsComponent;
  let fixture: ComponentFixture<TutorialsComponent>;

  beforeEach(async () => {
    registerLocaleData(localePt, 'pt-BR');
    await TestBed.configureTestingModule({
      imports: [TutorialsComponent],
      providers: [provideRouter([]), { provide: LOCALE_ID, useValue: 'pt-BR' }],
    }).compileComponents();

    fixture = TestBed.createComponent(TutorialsComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('deve criar o componente de tutoriais', () => {
    expect(component).toBeTruthy();
  });

  it('deve alternar entre as abas de tutoriais', () => {
    expect(component.activeTab()).toBe('solicitacoes');
    component.selectTab('aprovacoes');
    expect(component.activeTab()).toBe('aprovacoes');
    component.selectTab('alcadas');
    expect(component.activeTab()).toBe('alcadas');
    component.selectTab('organizacao');
    expect(component.activeTab()).toBe('organizacao');
  });

  it('deve simular esteira operacional para valores baixos', () => {
    component.simValue.set(5000);
    const path = component.simulatedPath();
    expect(path.levels).toContain('Gerente Aprovador');
    expect(path.levels).not.toContain('CFO / Comitê Financeiro');
  });

  it('deve simular esteira executiva para valores altos', () => {
    component.simValue.set(120000);
    const path = component.simulatedPath();
    expect(path.levels).toContain('CFO / Comitê Financeiro');
  });

  it('deve expandir e recolher item do FAQ', () => {
    expect(component.faqs()[0].isOpen).toBe(false);
    component.toggleFaq(0);
    expect(component.faqs()[0].isOpen).toBe(true);
    component.toggleFaq(0);
    expect(component.faqs()[0].isOpen).toBe(false);
  });

  it('deve filtrar faqs conforme termo de busca', () => {
    component.searchQuery.set('auditoria protegida');
    const filtered = component.filteredFaqs();
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered[0].question.toLowerCase()).toContain('auditoria protegida');
  });
});
