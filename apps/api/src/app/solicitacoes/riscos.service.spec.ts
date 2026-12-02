import { FirestoreService } from '../database/firestore.service';
import {
  JANELA_DUPLICIDADE_DIAS,
  JANELA_FRACIONAMENTO_DIAS,
  RegistroSolicitacaoHistorico,
  RiscosService,
  TETO_PADRAO_FRACIONAMENTO,
} from './riscos.service';

process.env['FIRESTORE_EMULATOR_HOST'] = '127.0.0.1:9';

const AGORA = new Date('2026-11-29T12:00:00.000Z');
const MS_DIA = 24 * 60 * 60 * 1000;

function diasAtras(dias: number, offsetMs = 0): string {
  return new Date(AGORA.getTime() - dias * MS_DIA + offsetMs).toISOString();
}

describe('RiscosService — Motor Preventivo (RF05 Anti-Fracionamento 30d & RF06 Duplicidade 7d)', () => {
  let service: RiscosService;

  beforeEach(() => {
    service = new RiscosService(new FirestoreService());
  });

  describe('RF05 / CA-06.1 a CA-06.4 — Anti-Fracionamento em janela móvel de 30 dias', () => {
    it('CA-06.2 (BVA): soma exata de R$ 5.000,00 na janela de 30 dias NÃO sinaliza fracionamento', () => {
      const historico: RegistroSolicitacaoHistorico[] = [
        {
          id: 'sol-prev-1',
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'EQUIPAMENTOS',
          valor: 2500,
          status: 'APROVADA',
          createdAt: diasAtras(10),
        },
      ];

      const res = service.avaliarEmMemoria(
        { tenantId: 'startop', centroCustoId: 'cc-01', categoria: 'EQUIPAMENTOS', valor: 2500 },
        historico,
        TETO_PADRAO_FRACIONAMENTO,
        AGORA,
      );

      expect(res.splitSuspected).toBe(false);
      expect(res.somaJanela30Dias).toBe(5000);
      expect(res.alertaRisco).toBeNull();
    });

    it('CA-06.2 (BVA): pedido anterior há exatos 30 dias somando R$ 5.000,01 sinaliza fracionamento', () => {
      const historico: RegistroSolicitacaoHistorico[] = [
        {
          id: 'sol-30d',
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'EQUIPAMENTOS',
          valor: 2500,
          status: 'APROVADA',
          createdAt: diasAtras(JANELA_FRACIONAMENTO_DIAS),
        },
      ];

      const res = service.avaliarEmMemoria(
        { tenantId: 'startop', centroCustoId: 'cc-01', categoria: 'EQUIPAMENTOS', valor: 2500.01 },
        historico,
        TETO_PADRAO_FRACIONAMENTO,
        AGORA,
      );

      expect(res.splitSuspected).toBe(true);
      expect(res.somaJanela30Dias).toBe(5000.01);
      expect(res.alertaRisco).toContain('Suspeita de fracionamento');
    });

    it('CA-06.2 (BVA): pedido anterior há 31 dias fica FORA da janela e não sinaliza fracionamento', () => {
      const historico: RegistroSolicitacaoHistorico[] = [
        {
          id: 'sol-31d',
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'EQUIPAMENTOS',
          valor: 4000,
          status: 'APROVADA',
          createdAt: diasAtras(JANELA_FRACIONAMENTO_DIAS + 1),
        },
      ];

      const res = service.avaliarEmMemoria(
        { tenantId: 'startop', centroCustoId: 'cc-01', categoria: 'EQUIPAMENTOS', valor: 2000 },
        historico,
        TETO_PADRAO_FRACIONAMENTO,
        AGORA,
      );

      expect(res.splitSuspected).toBe(false);
      expect(res.somaJanela30Dias).toBe(2000);
    });

    it('ignora pedidos REJEITADOS e pedidos de outro tenant (RNF07)', () => {
      const historico: RegistroSolicitacaoHistorico[] = [
        {
          id: 'sol-rej',
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'EQUIPAMENTOS',
          valor: 4500,
          status: 'REJEITADA',
          createdAt: diasAtras(2),
        },
        {
          id: 'sol-outro-tenant',
          tenantId: 'empresa-b',
          centroCustoId: 'cc-01',
          categoria: 'EQUIPAMENTOS',
          valor: 4500,
          status: 'APROVADA',
          createdAt: diasAtras(2),
        },
      ];

      const res = service.avaliarEmMemoria(
        { tenantId: 'startop', centroCustoId: 'cc-01', categoria: 'EQUIPAMENTOS', valor: 2000 },
        historico,
        TETO_PADRAO_FRACIONAMENTO,
        AGORA,
      );

      expect(res.splitSuspected).toBe(false);
      expect(res.somaJanela30Dias).toBe(2000);
    });
  });

  describe('RF06 / CA-13.1 a CA-13.3 — Detecção de Duplicidade em janela < 7 dias', () => {
    it('CA-13.1 (BVA): mesmo valor, centro de custo e fornecedor em 6d23h sinaliza duplicidade', () => {
      const historico: RegistroSolicitacaoHistorico[] = [
        {
          id: 'sol-dup-1',
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'SERVICOS_TERCEIROS',
          valor: 1250.5,
          fornecedor: 'Tech Solutions LTDA',
          status: 'PENDENTE',
          createdAt: diasAtras(JANELA_DUPLICIDADE_DIAS, 60 * 60 * 1000), // 6 dias e 23h atrás
        },
      ];

      const res = service.avaliarEmMemoria(
        {
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'SERVICOS_TERCEIROS',
          valor: 1250.5,
          fornecedor: '  tech solutions ltda  ',
        },
        historico,
        TETO_PADRAO_FRACIONAMENTO,
        AGORA,
      );

      expect(res.suspiciousDuplicate).toBe(true);
      expect(res.duplicataDeId).toBe('sol-dup-1');
      expect(res.alertaRisco).toContain('Suspeita de duplicidade');
    });

    it('CA-13.1 (BVA): intervalo de exatos 7 dias ou diferença de R$ 0,01 NÃO sinaliza duplicidade', () => {
      const historico: RegistroSolicitacaoHistorico[] = [
        {
          id: 'sol-7d',
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'SERVICOS_TERCEIROS',
          valor: 1250.5,
          fornecedor: 'Tech Solutions LTDA',
          status: 'APROVADA',
          createdAt: diasAtras(JANELA_DUPLICIDADE_DIAS), // exatos 7 dias
        },
        {
          id: 'sol-centavo',
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'SERVICOS_TERCEIROS',
          valor: 1250.51,
          fornecedor: 'Tech Solutions LTDA',
          status: 'APROVADA',
          createdAt: diasAtras(1),
        },
      ];

      const res = service.avaliarEmMemoria(
        {
          tenantId: 'startop',
          centroCustoId: 'cc-01',
          categoria: 'SERVICOS_TERCEIROS',
          valor: 1250.5,
          fornecedor: 'Tech Solutions LTDA',
        },
        historico,
        TETO_PADRAO_FRACIONAMENTO,
        AGORA,
      );

      expect(res.suspiciousDuplicate).toBe(false);
      expect(res.duplicataDeId).toBeNull();
    });
  });
});
