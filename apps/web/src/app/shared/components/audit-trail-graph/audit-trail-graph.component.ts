import { CommonModule } from '@angular/common';
import {
  Component,
  ElementRef,
  HostListener,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { EloAuditoriaDto } from '@alcadas-core/models';
import { TrailGraphNode, construirGrafoTrilha } from './audit-trail-graph.model';

@Component({
  selector: 'app-audit-trail-graph',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './audit-trail-graph.component.html',
  styleUrl: './audit-trail-graph.component.scss',
})
export class AuditTrailGraphComponent {
  private readonly elementRef = inject(ElementRef);

  readonly elos = input.required<readonly EloAuditoriaDto[]>();
  readonly title = input<string>('Histórico da Trilha');
  readonly mode = input<'compact' | 'full'>('compact');
  readonly showHeader = input<boolean>(true);
  readonly highlightedSeqs = input<readonly number[]>([]);
  readonly stageLabelBySeq = input<Record<number, string>>({});
  readonly seqSelect = output<number>();

  readonly nodes = computed<TrailGraphNode[]>(() => construirGrafoTrilha(this.elos()));

  readonly hoveredSeq = signal<number | null>(null);
  readonly pinnedSeq = signal<number | null>(null);
  readonly expandedTechSeq = signal<number | null>(null);
  readonly copiedHashSeq = signal<number | null>(null);

  readonly activeSeq = computed<number | null>(() => this.pinnedSeq() ?? this.hoveredSeq());

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.pinnedSeq() === null) return;
    const target = event.target as HTMLElement | null;
    if (target && !this.elementRef.nativeElement.contains(target)) {
      this.closePopover();
    }
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    this.closePopover();
  }

  onRowEnter(seq: number): void {
    if (this.pinnedSeq() === null) {
      this.hoveredSeq.set(seq);
    }
  }

  onRowLeave(seq: number): void {
    if (this.hoveredSeq() === seq) {
      this.hoveredSeq.set(null);
    }
  }

  togglePin(seq: number, event?: Event): void {
    event?.stopPropagation();
    this.seqSelect.emit(seq);
    if (this.pinnedSeq() === seq) {
      this.closePopover();
      return;
    }
    this.pinnedSeq.set(seq);
    this.hoveredSeq.set(seq);
  }

  isHighlighted(seq: number): boolean {
    const hl = this.highlightedSeqs();
    return hl.length > 0 && hl.includes(seq);
  }

  isDimmedByStage(seq: number): boolean {
    const hl = this.highlightedSeqs();
    return hl.length > 0 && !hl.includes(seq);
  }

  closePopover(): void {
    this.pinnedSeq.set(null);
    this.hoveredSeq.set(null);
    this.expandedTechSeq.set(null);
  }

  toggleTechnicalDetails(seq: number, event?: Event): void {
    event?.stopPropagation();
    this.pinnedSeq.set(seq);
    this.expandedTechSeq.update((cur) => (cur === seq ? null : seq));
  }

  copyHash(node: TrailGraphNode, event?: Event): void {
    event?.stopPropagation();
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(node.hashAtual);
    }
    this.copiedHashSeq.set(node.sequencia);
    setTimeout(() => {
      if (this.copiedHashSeq() === node.sequencia) {
        this.copiedHashSeq.set(null);
      }
    }, 1800);
  }
}
