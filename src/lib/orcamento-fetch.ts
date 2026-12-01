import type { OrcamentoLinha } from '@/types'

const PAGE_SIZE = 1000
const CONCURRENT = 5

/**
 * Busca todas as linhas de `orcamentos` que passam pelo filtro dado,
 * paginando em blocos de 1000 (limite do Supabase por request) — uma única
 * unidade/negócio/ano já passa de 1000 linhas (155 contas × até 15 "meses"
 * contando os blocos de semestre e o total), e um ano inteiro com todas as
 * unidades passa de 50 mil.
 *
 * As páginas são buscadas em paralelo (5 por vez, mesmo padrão de
 * `fetchPorUnidade` no DataContext) — antes era uma página de cada vez,
 * esperando a anterior terminar pra só então pedir a próxima, o que numa
 * busca de dezenas de páginas (ex: todas as unidades de um ano, no cache
 * global) significava dezenas de idas-e-voltas sequenciais somando a
 * latência de cada uma. `contarTotal` dá o número de linhas de antemão
 * (`count: 'exact', head: true`, sem trazer dado) pra já saber quantas
 * páginas existem e disparar todas as buscas sem depender da anterior ter
 * voltado.
 */
export async function fetchOrcamentoPaginado(
  montarPagina: (from: number, to: number) => PromiseLike<{ data: OrcamentoLinha[] | null; error: { message: string } | null }>,
  contarTotal: () => PromiseLike<{ count: number | null; error: { message: string } | null }>,
): Promise<OrcamentoLinha[]> {
  const { count, error: errContagem } = await contarTotal()
  if (errContagem) throw new Error(errContagem.message)

  const totalPaginas = Math.ceil((count ?? 0) / PAGE_SIZE)
  const linhas: OrcamentoLinha[] = []
  for (let i = 0; i < totalPaginas; i += CONCURRENT) {
    const paginasDoLote = Array.from({ length: Math.min(CONCURRENT, totalPaginas - i) }, (_, j) => i + j)
    const resultados = await Promise.all(
      paginasDoLote.map(pagina => montarPagina(pagina * PAGE_SIZE, pagina * PAGE_SIZE + PAGE_SIZE - 1)),
    )
    for (const { data, error } of resultados) {
      if (error) throw new Error(error.message)
      linhas.push(...(data ?? []))
    }
  }
  return linhas
}
