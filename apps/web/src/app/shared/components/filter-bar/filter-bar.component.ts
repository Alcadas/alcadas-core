import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-filter-bar',
  standalone: true,
  templateUrl: './filter-bar.component.html',
  styleUrl: './filter-bar.component.scss',
})
export class FilterBarComponent {
  readonly rotulo = input('Pesquisa e filtros');
  readonly temFiltroAtivo = input(false);
  readonly limparTestId = input('filter-bar-limpar');
  readonly limpar = output<void>();
}
