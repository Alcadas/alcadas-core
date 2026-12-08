import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  CATEGORIAS_SOLICITACAO,
  DEPARTAMENTO_TODOS,
  PAPEIS_APROVADOR_REGRA,
  PapelAprovadorRegra,
  RespostasQuestionario,
  aplicarFluxo,
  formatarMoedaBRL,
  gerarNosDoQuestionario,
  rotuloPapelAprovador,
  validarQuestionario,
} from '@alcadas-core/models';
import { LimitRuleItem } from '../../limits.models';
import { LimitsService } from '../../services/limits.service';

@Component({
  selector: 'app-flow-questionnaire',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './flow-questionnaire.component.html',
  styleUrl: './flow-questionnaire.component.scss',
})
export class FlowQuestionnaireComponent {
  protected readonly limitsService = inject(LimitsService);

  readonly initialCategory = input<string | null>(null);
  readonly closed = output<void>();
  readonly created = output<{ rule: LimitRuleItem; activated: boolean }>();

  constructor() {
    effect(() => {
      const cat = this.initialCategory();
      if (cat) {
        this.categoria.set(cat);
      }
    });
  }

  readonly step = signal<1 | 2 | 3>(1);

  readonly categories = CATEGORIAS_SOLICITACAO;
  readonly approverRoles = PAPEIS_APROVADOR_REGRA;
  readonly slaPresets = [12, 24, 48, 72] as const;
  readonly DEPARTAMENTO_TODOS = DEPARTAMENTO_TODOS;
  readonly rotuloPapel = rotuloPapelAprovador;
  readonly formatCurrency = formatarMoedaBRL;

  // Passo 1 — Identificação
  readonly nome = signal('');
  readonly departamento = signal<string>(DEPARTAMENTO_TODOS);
  readonly categoria = signal<string>(CATEGORIAS_SOLICITACAO[0]?.id ?? 'EQUIPAMENTOS');

  // Passo 2 — Perguntas
  readonly temTeto = signal(true);
  readonly valorTeto = signal<number | null>(15000);
  readonly regraTetoId = signal<string>('');
  readonly aprovadorAteTeto = signal<PapelAprovadorRegra>('GERENTE');
  readonly temFaixaAcima = signal(false);
  readonly limiteFaixa = signal<number | null>(50000);
  readonly aprovadorAcima = signal<PapelAprovadorRegra>('DIRETOR');
  readonly duplaAprovacao = signal(false);
  readonly parecerTecnico = signal(false);
  readonly temSla = signal(true);
  readonly slaHoras = signal<number>(24);
  readonly antiFracionamento = signal(true);
  readonly regrasExtrasIds = signal<string[]>([]);

  // Passo 3 — Simulador
  readonly simulatorAmount = signal<number>(8000);

  readonly departmentOptions = computed(() => {
    const nomes = this.limitsService.departments().map((d) => d.name);
    return Array.from(new Set(nomes));
  });

  readonly ceilingCatalogRules = computed(() =>
    this.limitsService
      .ruleTemplatesState()
      .filter((r) => r.type === 'CONDITION_VALUE'),
  );

  readonly customCatalogRules = computed(() =>
    this.limitsService
      .ruleTemplatesState()
      .filter((r) => r.category === 'CUSTOM'),
  );

  readonly respostas = computed<RespostasQuestionario>(() => ({
    nome: this.nome(),
    departamento: this.departamento(),
    categoria: this.categoria(),
    temTeto: this.temTeto(),
    valorTeto: this.temTeto() && this.valorTeto() !== null ? Number(this.valorTeto()) : undefined,
    regraTetoId: this.regraTetoId() || undefined,
    aprovadorAteTeto: this.aprovadorAteTeto(),
    temFaixaAcima: this.temFaixaAcima(),
    limiteFaixa:
      this.temFaixaAcima() && this.limiteFaixa() !== null
        ? Number(this.limiteFaixa())
        : undefined,
    aprovadorAcima: this.temFaixaAcima() ? this.aprovadorAcima() : undefined,
    duplaAprovacao: this.duplaAprovacao(),
    parecerTecnico: this.parecerTecnico(),
    temSla: this.temSla(),
    slaHoras: this.temSla() ? Number(this.slaHoras()) : undefined,
    antiFracionamento: this.antiFracionamento(),
    regrasExtrasIds: this.regrasExtrasIds(),
  }));

  readonly validationErrors = computed(() => validarQuestionario(this.respostas()));

  readonly step1Valid = computed(
    () => Boolean(this.nome().trim()) && Boolean(this.departamento().trim()) && Boolean(this.categoria()),
  );

  readonly conflictRule = computed(() =>
    this.limitsService.hasActiveConflict(this.categoria(), this.departamento()),
  );

  readonly previewNodes = computed(() =>
    gerarNosDoQuestionario(this.respostas(), this.limitsService.ruleTemplatesState()),
  );

  readonly simulationResult = computed(() =>
    aplicarFluxo(this.previewNodes(), Number(this.simulatorAmount()) || 0),
  );

  readonly simulationApproversLabel = computed(() => {
    const aprovadores = this.simulationResult().aprovadores;
    if (aprovadores.length === 0) return 'Esteira padrão';
    return aprovadores.map((p) => rotuloPapelAprovador(p)).join(' → ');
  });

  readonly selectedCategoryLabel = computed(
    () => this.categories.find((c) => c.id === this.categoria())?.label ?? this.categoria(),
  );

  errorFor(campo: keyof RespostasQuestionario): string | null {
    return this.validationErrors().find((e) => e.campo === campo)?.mensagem ?? null;
  }

  onCeilingRuleSelect(ruleKey: string): void {
    this.regraTetoId.set(ruleKey);
    if (!ruleKey) return;
    const found = this.ceilingCatalogRules().find(
      (r) => (r.id || r.title) === ruleKey,
    );
    if (found?.defaultConfig?.valueMax && found.defaultConfig.valueMax > 0) {
      this.valorTeto.set(found.defaultConfig.valueMax);
    }
  }

  isExtraRuleSelected(ruleKey: string): boolean {
    return this.regrasExtrasIds().includes(ruleKey);
  }

  toggleExtraRule(ruleKey: string): void {
    this.regrasExtrasIds.update((list) =>
      list.includes(ruleKey) ? list.filter((id) => id !== ruleKey) : [...list, ruleKey],
    );
  }

  onShortcutSubmit(event: Event): void {
    event.preventDefault();
    if (this.step() < 3) {
      if ((this.step() === 1 && this.step1Valid()) || (this.step() === 2 && this.validationErrors().length === 0)) {
        this.nextStep();
      }
      return;
    }
    if (this.validationErrors().length === 0 && !this.conflictRule()) {
      this.submit(true);
    }
  }

  nextStep(): void {
    if (this.step() === 1 && !this.step1Valid()) return;
    if (this.step() === 2 && this.validationErrors().length > 0) return;
    if (this.step() < 3) {
      this.step.set((this.step() + 1) as 1 | 2 | 3);
    }
  }

  prevStep(): void {
    if (this.step() > 1) {
      this.step.set((this.step() - 1) as 1 | 2 | 3);
    }
  }

  submit(ativar: boolean): void {
    if (this.validationErrors().length > 0) return;
    if (ativar && this.conflictRule()) return;

    const rule = this.limitsService.createFlowFromQuestionnaire(this.respostas(), ativar);
    this.created.emit({ rule, activated: ativar });
  }

  close(): void {
    this.closed.emit();
  }
}
