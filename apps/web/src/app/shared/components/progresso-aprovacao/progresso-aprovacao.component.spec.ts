import { TestBed } from '@angular/core/testing';
import { fluxoDaAlcada } from '../../../features/requests/requests.mapper';
import { ProgressoAprovacaoComponent } from './progresso-aprovacao.component';

describe('ProgressoAprovacaoComponent', () => {
  async function renderizar(status: 'PENDENTE' | 'EM_AJUSTE'): Promise<HTMLElement> {
    await TestBed.configureTestingModule({
      imports: [ProgressoAprovacaoComponent],
    }).compileComponents();
    const fixture = TestBed.createComponent(ProgressoAprovacaoComponent);
    fixture.componentRef.setInput('fluxo', fluxoDaAlcada(5000, status, [], {
      fluxoNome: 'Fluxo de teste',
      etapaAtual: 2,
      etapasFluxo: ['APROVADOR_N1', 'APROVADOR_N2', 'DIRETOR_CFO'],
    }));
    fixture.componentRef.setInput('status', status);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('CA-44.2: mostra a Submissão e os papéis responsáveis com rótulos legíveis', async () => {
    const element = await renderizar('PENDENTE');
    expect(element.querySelector('.passo-titulo')?.textContent?.trim()).toBe('Submissão');
    const papeis = Array.from(element.querySelectorAll('.selo-papel'), (selo) =>
      selo.textContent?.trim(),
    );
    expect(papeis.slice(1)).toEqual(['Coordenação', 'Gerência', 'Diretoria / CFO']);
  });

  it('CA-44.3: distingue etapas concluídas, atual e pendente por texto', async () => {
    const element = await renderizar('PENDENTE');
    const estados = Array.from(element.querySelectorAll('[data-testid="progresso-estado"]'),
      (badge) => badge.textContent?.trim(),
    );
    expect(estados).toEqual(['Concluído', 'Concluído', 'Etapa atual', 'Pendente']);
    expect(element.querySelectorAll('[aria-current="step"]')).toHaveLength(1);
  });

  it('CA-44.3: destaca Aguardando ajuste na etapa corrente quando o pedido é devolvido', async () => {
    const element = await renderizar('EM_AJUSTE');
    const atual = element.querySelector('[aria-current="step"] [data-testid="status-badge"]');
    expect(atual?.textContent?.trim()).toBe('Aguardando ajuste');
    expect(atual?.classList.contains('warning')).toBe(true);
  });

  it('CA-44.4: o resumo exclui a Submissão da contagem de aprovações', async () => {
    const element = await renderizar('PENDENTE');
    expect(element.querySelector('[data-testid="progresso-resumo"]')?.textContent?.trim())
      .toBe('Aprovação 2 de 3');
  });

  it('CA-44.5: a trilha não oferece controles para alterar o status', async () => {
    const element = await renderizar('PENDENTE');
    expect(element.querySelector('[data-testid="progresso-aprovacao"]')).not.toBeNull();
    expect(element.querySelector('button, a[href], input, select, [role="button"]')).toBeNull();
  });
});
