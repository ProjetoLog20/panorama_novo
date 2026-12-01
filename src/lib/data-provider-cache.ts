import type { DreLongoRow, MetaPerdas, OrcamentoLinha, PainelPerdasAux, Unidade } from '@/types'

export interface DadosCarregados {
  rowsDreTodas: DreLongoRow[]
  rowsAux: PainelPerdasAux[]
  metasPerdas: MetaPerdas[]
  orcamentos: OrcamentoLinha[]
  unidades: Unidade[]
}

interface CacheGlobal {
  identidade: string
  dados: DadosCarregados
  buscadoEm: number
}

/**
 * Cache compartilhado ENTRE as 5 instâncias de `DataProvider` que existem
 * hoje (grupo principal do AppShell + 4 decks de apresentação do SDG — ver
 * App.tsx/DataContext.tsx): cada rota monta seu próprio Provider (Context
 * não atravessa ramos diferentes da árvore do React), mas o dado pesado em
 * si (DRE/Orçamento/Painel de Perdas/Metas de Perdas) é o MESMO não importa
 * qual delas pediu. Sem isso, sair do Farol de Metas e entrar no modo
 * apresentação do SDG Gerentes (ou de qualquer deck pro outro) refazia a
 * busca inteira do zero.
 *
 * Vive num módulo à parte (não dentro de DataContext.tsx) só pra evitar
 * import circular: `limparTudo` precisa ser chamado pelo `signOut` do
 * AuthContext, e DataContext.tsx já importa `useAuth` de lá.
 *
 * `identidade` (role+unidade) invalida o cache se a sessão trocar de usuário
 * sem recarregar a página (logout/login na mesma aba). `marcarIdentidadeAtual`
 * fecha uma corrida rara: logout seguido de login como outro usuário, na
 * mesma aba, bem no meio de uma busca ainda em andamento — sem essa
 * checagem, quando essa busca atrasada terminasse ela gravaria no cache
 * compartilhado o dado do usuário ANTERIOR já com o novo usuário logado.
 */
let cache: CacheGlobal | null = null
let fetchEmAndamento: { identidade: string; promessa: Promise<unknown> } | null = null
let identidadeMaisRecente: string | null = null

export function marcarIdentidadeAtual(identidade: string) {
  identidadeMaisRecente = identidade
}

export function lerCache(identidade: string, intervaloMinimoMs: number): DadosCarregados | null {
  if (cache && cache.identidade === identidade && Date.now() - cache.buscadoEm < intervaloMinimoMs) return cache.dados
  return null
}

export function gravarCache(identidade: string, dados: DadosCarregados) {
  if (identidade === identidadeMaisRecente) cache = { identidade, dados, buscadoEm: Date.now() }
}

/** Reaproveita uma busca já em andamento pra mesma identidade (ex: 2 DataProviders montando quase ao mesmo tempo) em vez de duplicar a requisição. */
export function pegarOuCriarFetchEmAndamento<T>(identidade: string, criar: () => Promise<T>): Promise<T> {
  if (fetchEmAndamento && fetchEmAndamento.identidade === identidade) return fetchEmAndamento.promessa as Promise<T>
  const promessa = criar()
  fetchEmAndamento = { identidade, promessa }
  return promessa
}

export function liberarFetchEmAndamento(promessa: Promise<unknown>) {
  if (fetchEmAndamento?.promessa === promessa) fetchEmAndamento = null
}

/** `revalidarAposImport`/`revalidar` chamam isso — ignora o cache existente e força uma busca de verdade. */
export function forcarNovaBusca() {
  cache = null
  fetchEmAndamento = null
}

/** Chamado pelo `signOut` (AuthContext) — ver comentário do cache acima. */
export function limparCacheGlobalDoDataProvider() {
  cache = null
  fetchEmAndamento = null
  identidadeMaisRecente = null
}
