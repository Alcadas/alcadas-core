import { TestBed } from '@angular/core/testing';
import { FilterBarComponent } from './filter-bar.component';

describe('FilterBarComponent', () => {

  it.each([
    [undefined, 'Pesquisa e filtros'],
    ['Filtros de solicitações', 'Filtros de solicitações'],
  ])('CA-43.5: expõe o nome acessível para o rótulo %s', async (rotulo, esperado) => {
    await TestBed.configureTestingModule({ imports: [FilterBarComponent] }).compileComponents();
    const fixture = TestBed.createComponent(FilterBarComponent);
    if (rotulo !== undefined) fixture.componentRef.setInput('rotulo', rotulo);

    await fixture.whenStable();

    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[role="group"]')?.getAttribute('aria-label')).toBe(esperado);
  });
  it('CA-43.2: mantém a barra de filtros limpa sem botão Limpar filtros', async () => {
    await TestBed.configureTestingModule({ imports: [FilterBarComponent] }).compileComponents();
    const fixture = TestBed.createComponent(FilterBarComponent);
    const element: HTMLElement = fixture.nativeElement;

    fixture.componentRef.setInput('temFiltroAtivo', true);
    await fixture.whenStable();
    expect(element.querySelector('.filter-clear')).toBeNull();
  });
});
