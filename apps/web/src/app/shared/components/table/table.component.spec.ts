import { TestBed } from '@angular/core/testing';
import { TableComponent } from './table.component';

describe('TableComponent', () => {
  it('emite a linha selecionada pela tecla Enter', async () => {
    await TestBed.configureTestingModule({ imports: [TableComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TableComponent);
    fixture.componentRef.setInput('columns', [{ key: 'id', header: 'ID' }]);
    fixture.componentRef.setInput('trackBy', (row: { id: string }) => row.id);
    fixture.componentRef.setInput('rows', [{ id: 'one' }]);
    const onSelect = jest.fn();
    fixture.componentInstance.rowClick.subscribe(onSelect);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    const row = element.querySelector('[data-testid="table-row"]');
    row?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(onSelect).toHaveBeenCalledWith({ id: 'one' });
  });

  it('mostra o estado vazio quando não há linhas', async () => {
    await TestBed.configureTestingModule({ imports: [TableComponent] }).compileComponents();
    const fixture = TestBed.createComponent(TableComponent);
    fixture.componentRef.setInput('columns', [{ key: 'id', header: 'ID' }]);
    fixture.componentRef.setInput('trackBy', (row: { id: string }) => row.id);
    fixture.componentRef.setInput('rows', []);
    fixture.detectChanges();
    const element: HTMLElement = fixture.nativeElement;
    expect(element.querySelector('[data-testid="table-empty"]')).not.toBeNull();
  });
});
