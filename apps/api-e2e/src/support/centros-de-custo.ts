import axios from 'axios';
import { TOKENS } from './tokens';

/**
 * Cadastra um centro de custo novo na StartOp (US-01) e devolve o ID gerado pela API.
 *
 * Desde o alcadas-core#169 a API recusa um `centroCustoId` que não existe no tenant. As suítes que
 * precisam de uma janela de risco só delas (fracionamento e duplicidade contam por centro de custo)
 * criam o próprio centro em vez de inventar um ID.
 */
export async function criarCentroDeCustoIsolado(nome: string): Promise<string> {
  const res = await axios.post(
    '/api/centros-custo',
    { name: `${nome} ${Date.now()}` },
    { headers: { Authorization: `Bearer ${TOKENS.adminA}` }, validateStatus: () => true },
  );
  if (res.status !== 201) {
    throw new Error(`Pré-condição falhou: centro de custo retornou ${res.status} ${JSON.stringify(res.data)}`);
  }
  return res.data.id;
}
