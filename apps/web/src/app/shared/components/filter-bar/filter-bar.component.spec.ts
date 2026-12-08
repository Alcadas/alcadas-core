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
  it('CA-43.2: oferece a ação somente com filtro ativo e emite limpar no clique', async () => {
    await TestBed.configureTestingModule({ imports: [FilterBarComponent] }).compileComponents();
    const fixture = TestBed.createComponent(FilterBarComponent);
    const limpar = jest.fn();
    fixture.componentInstance.limpar.subscribe(limpar);
    const element: HTMLElement = fixture.nativeElement;

    await fixture.whenStable();
    expect(element.querySelector('button')).toBeNull();

    fixture.componentRef.setInput('temFiltroAtivo', true);
    await fixture.whenStable();
    const button = element.querySelector('button');
    expect(button?.textContent).toContain('Limpar filtros');
    button?.click();
    expect(limpar).toHaveBeenCalledTimes(1);

    fixture.componentRef.setInput('temFiltroAtivo', false);
    await fixture.whenStable();
    expect(element.querySelector('button')).toBeNull();
  });
});
