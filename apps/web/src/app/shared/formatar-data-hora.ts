const dataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

/** Formata datas ISO no fuso local, preservando a distinção de textos já formatados. */
export function formatarDataHora(iso: string): string | undefined {
  if (!/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(iso)) return undefined;
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? undefined : dataHora.format(data);
}
