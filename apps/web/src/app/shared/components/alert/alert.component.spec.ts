import { TestBed } from '@angular/core/testing';
import { AlertComponent } from './alert.component';

describe('AlertComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [AlertComponent] }).compileComponents();
  });

  it('anuncia um alerta de perigo', () => {
    const fixture = TestBed.createComponent(AlertComponent);
    fixture.componentRef.setInput('severity', 'danger');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="alert"]')?.getAttribute('role')).toBe('alert');
  });

  it('omite o título quando recebe um título vazio', () => {
    const fixture = TestBed.createComponent(AlertComponent);
    fixture.componentRef.setInput('title', '');
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="alert"] strong')).toBeNull();
  });

  it('omite o botão de fechar por padrão', () => {
    const fixture = TestBed.createComponent(AlertComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const alert = element.querySelector('[data-testid="alert"]');
    expect(alert?.querySelector('button')).toBeNull();
  });

  it.each(['info', 'success'] as const)('CA-15 anuncia o alerta %s com role="status"', async (severity) => {
    const fixture = TestBed.createComponent(AlertComponent);
    fixture.componentRef.setInput('severity', severity);
    fixture.detectChanges();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="alert"]')?.getAttribute('role')).toBe('status');
  });

  it('CA-15 emite dismissed uma vez ao clicar no botão de fechar', async () => {
    const fixture = TestBed.createComponent(AlertComponent);
    const dismissed = jest.fn();
    fixture.componentInstance.dismissed.subscribe(dismissed);
    fixture.componentRef.setInput('dismissible', true);
    fixture.detectChanges();
    await fixture.whenStable();
    const element: HTMLElement = fixture.nativeElement;
    const closeButton = element.querySelector<HTMLButtonElement>('button[aria-label="Fechar alerta"]');
    closeButton?.click();
    expect(dismissed).toHaveBeenCalledTimes(1);
  });
});
