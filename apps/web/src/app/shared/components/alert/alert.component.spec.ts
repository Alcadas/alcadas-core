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

  it('anuncia o alerta padrão como status e omite o botão de fechar', () => {
    const fixture = TestBed.createComponent(AlertComponent);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const alert = element.querySelector('[data-testid="alert"]');
    expect(alert?.getAttribute('role')).toBe('status');
    expect(alert?.querySelector('button')).toBeNull();
  });

  it('emite dismissed ao clicar no botão de fechar', () => {
    const fixture = TestBed.createComponent(AlertComponent);
    const dismissed = jest.fn();
    fixture.componentInstance.dismissed.subscribe(dismissed);
    fixture.componentRef.setInput('dismissible', true);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const closeButton = element.querySelector<HTMLButtonElement>('button[aria-label="Fechar alerta"]');
    closeButton?.click();
    expect(dismissed).toHaveBeenCalledTimes(1);
  });
});
