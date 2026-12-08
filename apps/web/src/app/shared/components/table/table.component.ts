import { NgTemplateOutlet } from '@angular/common';
import { Component, Directive, TemplateRef, computed, contentChildren, inject, input, output, signal } from '@angular/core';

export interface TableColumn<T> {
  key: string;
  header: string;
  cell?: (row: T) => string;
  align?: 'start' | 'end' | 'center';
  width?: string;
  sortable?: boolean;
}
export type TableState = 'loading' | 'ready' | 'error' | 'empty';
export type TableSort = { key: string; direction: 'asc' | 'desc' };

@Directive({ selector: 'ng-template[appTableCell]', standalone: true })
export class TableCellDirective {
  readonly appTableCell = input.required<string>();
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

@Component({
  selector: 'app-table',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    <div class="scroll"><table data-testid="table">
      <thead><tr>
        @for (column of columns(); track column.key) {
          <th scope="col" [style.width]="column.width" [style.text-align]="column.align"
            [attr.aria-sort]="sort()?.key === column.key ? (sort()?.direction === 'asc' ? 'ascending' : 'descending') : null">
            @if (column.sortable) {
              <button type="button" (click)="changeSort(column.key)">{{ column.header }}</button>
            } @else { {{ column.header }} }
          </th>
        }
      </tr></thead>
      <tbody>
        @if (state() === 'loading') {
          <tr><td [attr.colspan]="columns().length"><span role="status" data-testid="table-loading">Carregando…</span></td></tr>
        } @else if (state() === 'error') {
          <tr><td [attr.colspan]="columns().length"><span role="alert">Não foi possível carregar os registros.</span></td></tr>
        } @else if (state() === 'empty' || !rows().length) {
          <tr><td [attr.colspan]="columns().length" data-testid="table-empty">{{ emptyMessage() }}</td></tr>
        } @else {
          @for (row of rows(); track trackBy()(row)) {
            <tr data-testid="table-row" tabindex="0" [class.selected]="selectedId() === trackBy()(row)"
              (click)="activate(row, $event)" (keydown.enter)="activate(row, $event)">
              @for (column of columns(); track column.key) {
                <td [style.text-align]="column.align">
                  @if (templates().get(column.key); as template) {
                    <ng-container [ngTemplateOutlet]="template" [ngTemplateOutletContext]="{ $implicit: row }" />
                  } @else { {{ column.cell ? column.cell(row) : '' }} }
                </td>
              }
            </tr>
          }
        }
      </tbody>
    </table></div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .scroll { overflow-x: auto; border: var(--border-width) solid var(--color-border); border-radius: var(--radius-lg); }
    table { width: 100%; border-collapse: collapse; background: var(--color-surface); }
    th, td { padding: var(--space-3) var(--space-4); border-bottom: var(--border-width) solid var(--color-border); }
    tbody tr:last-child td { border-bottom: 0; }
    th { background: var(--color-surface-muted); text-align: start; white-space: nowrap; }
    tr[tabindex] { cursor: pointer; }
    tr[tabindex]:hover, tr.selected { background: var(--color-surface-muted); }
    tr:focus-visible { outline: var(--border-width) solid var(--color-primary); outline-offset: calc(-1 * var(--border-width)); }
  `],
})
export class TableComponent<T> {
  readonly columns = input.required<TableColumn<T>[]>();
  readonly rows = input<T[]>([]);
  readonly trackBy = input.required<(row: T) => string>();
  readonly state = input<TableState>('ready');
  readonly emptyMessage = input('Nenhum registro encontrado.');
  readonly selectedId = input<string | null>(null);
  readonly rowClick = output<T>();
  readonly sortChange = output<TableSort>();
  private readonly cells = contentChildren(TableCellDirective);
  protected readonly templates = computed(() => new Map(this.cells().map((cell) => [cell.appTableCell(), cell.template])));
  protected readonly sort = signal<TableSort | null>(null);

  protected activate(row: T, event: Event): void {
    if (event.target instanceof Element && event.target.closest('button, a, input, select, textarea, label')) return;
    this.rowClick.emit(row);
  }

  protected changeSort(key: string): void {
    const previous = this.sort();
    const direction = previous?.key === key && previous.direction === 'asc' ? 'desc' : 'asc';
    this.sort.set({ key, direction });
    this.sortChange.emit({ key, direction });
  }
}
