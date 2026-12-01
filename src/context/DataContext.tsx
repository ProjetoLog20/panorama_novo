import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { useToast } from '@/components/ui/use-toast'
import { CONTAS_ORCAMENTO_USADAS } from '@/lib/constants'
import {
  forcarNovaBusca, gravarCache, lerCache, liberarFetchEmAndamento, marcarIdentidadeAtual, pegarOuCriarFetchEmAndamento,
  type DadosCarregados,
} from '@/lib/data-provider-cache'
import type { DreLongoRow, MetaPerdas, OrcamentoLinha, PainelPerdasAux, Unidade } from '@/types'

interface DataContextValue {
  rowsDreTodas: DreLongoRow[]
  rowsAux: PainelPerdasAux[]
  metasPerdas: MetaPerdas[]
  orcamentos: OrcamentoLinha[]
  unidades: Unidade[]
  loading: boolean
  error: string | null
  /** Recarrega os datasets sem refresh da view materializada (ex: navegação pós-erro). */
  revalidar: () => Promise<void>
  /** Atualiza a view materializada no Supabase e depois recarrega os datasets. Chame após importação de DRE. */
  revalidarAposImport: () => Promise<void>
}

const DataContext = createContext<DataContextValue | null>(null)

/** Quanto tempo um cache (compartilhado entre instâncias, ou a revalidação por foco) é considerado bom o bastante sem refazer a busca. */
const INTERVALO_MINIMO_MS = 10 * 60 * 1000

interface ResultadoBusca {
  unidadesRows: Unidade[]
  dreR: PromiseSettledResult<DreLongoRow[]>
  auxR: PromiseSettledResult<PainelPerdasAux[]>
  metasR: PromiseSettledResult<MetaPerdas[]>
  orcamentoR: PromiseSettledResult<OrcamentoLinha[]>
}

/**
 * Busca uma tabela/view unidade por unidade, em vez de paginar por
 * OFFSET/LIMIT numérico crescente. OFFSET fica mais caro a cada página numa
 * tabela que só cresce (o Postgres precisa pular cada vez mais linha antes
 * de responder) — isso já estava estourando o statement_timeout do projeto,
 * e aumentar o timeout (`ALTER ROLE ... SET statement_timeout`) não
 * resolveu, então o teto de verdade está em outra camada (provavelmente o
 * pooler de conexões do Supabase), fora do nosso controle. Filtrar por
 * `unidade = código` é um lookup indexado direto (mesmo índice que já
 * existe, ex: idx_mv_dre_longo_unidade) — não importa quão grande a tabela
 * fique, cada busca individual continua rápida. Pra conta de unidade, a
 * maioria dessas buscas volta vazia na hora (RLS já filtra fora das outras
 * unidades) — só a própria + AMBEV (se aplicável) trazem dado de verdade.
 */
/**
 * `colunasOrdem` é obrigatório porque `.range()` sem `.order()` não tem
 * ordem garantida entre duas chamadas separadas — o Postgres pode devolver
 * as linhas em ordens diferentes a cada execução (replanejamento, atividade
 * concorrente etc.), então a página 1 pode pular ou repetir linhas que
 * "deveriam" ter vindo na página 0. Numa tabela pequena isso nunca aparece
 * (uma unidade nunca passa de PAGE linhas, então só existe uma página) — mas
 * o `mv_dre_longo` de uma unidade grande passa fácil de 10k linhas (contas ×
 * meses × tipo_período × anos × negócios), então a paginação de verdade entra
 * em ação, e sem ordem determinística uma unidade específica pode perder
 * linhas de forma imprevisível a cada carregamento (foi exatamente esse o bug
 * relatado: resultado de EBITDA zerado só numa unidade, mudando de unidade a
 * cada F5). As colunas passadas não precisam ser uma chave única sozinhas —
 * só precisam, juntas, dar uma ordem estável e repetível pra paginação.
 */
async function fetchPorUnidade<T>(
  tabela: string,
  codigosUnidades: string[],
  colunasOrdem: string[],
  /** Nenhuma tela do app olha além de "ano atual - 1". */
  anoMinimo?: number,
  /** Só o Orçamento usa — mesmo filtro que a tela já aplicava (`CONTAS_ORCAMENTO_USADAS`). */
  contaCodigos?: string[],
): Promise<T[]> {
  const PAGE = 10000   // por unidade — não deveria nunca disparar na prática, é só precaução
  const CONCURRENT = 5

  async function buscarUnidade(codigo: string): Promise<T[]> {
    const linhasUnidade: T[] = []
    let pagina = 0
    let acabou = false
    while (!acabou) {
      let query = supabase.from(tabela).select('*').eq('unidade', codigo)
      if (anoMinimo !== undefined) query = query.gte('ano', anoMinimo)
      if (contaCodigos !== undefined) query = query.in('conta_codigo', contaCodigos)
      for (const coluna of colunasOrdem) query = query.order(coluna, { ascending: true })
      const { data, error } = await query.range(pagina * PAGE, (pagina + 1) * PAGE - 1)
      if (error) throw error
      const dados = data as T[]
      linhasUnidade.push(...dados)
      if (dados.length < PAGE) acabou = true
      pagina++
    }
    return linhasUnidade
  }

  const linhas: T[] = []
  for (let i = 0; i < codigosUnidades.length; i += CONCURRENT) {
    const resultados = await Promise.all(codigosUnidades.slice(i, i + CONCURRENT).map(buscarUnidade))
    for (const r of resultados) linhas.push(...r)
  }
  return linhas
}

/** A busca de verdade (rede) — só grava no cache compartilhado (`gravarCache`) se as 4 buscas derem certo; um resultado parcial/com erro não deveria ser tratado como "bom" pela próxima instância de DataProvider que montar. */
async function buscarTudo(role: 'admin' | 'unidade' | null, minhaUnidade: string | null, identidade: string): Promise<ResultadoBusca> {
  const unidadesResult = await supabase.from('unidades').select('*').order('nome')
  if (unidadesResult.error) throw new Error(`Unidades: ${unidadesResult.error.message}`)
  const unidadesRows = unidadesResult.data as Unidade[]

  // Usuário não-admin só enxerga a própria unidade + AMBEV nessas tabelas
  // (RLS de mv_dre_longo/painel_perdas_aux/metas_perdas/orcamentos já filtra
  // o resto pra vazio) — buscar as outras dezenas de unidades uma a uma só
  // pra receber vazio é desperdício de request a cada sessão. Admin continua
  // buscando todas, já que de fato enxerga todas.
  const codigosUnidades = role === 'admin'
    ? unidadesRows.map(u => u.codigo)
    : unidadesRows.map(u => u.codigo).filter(c => c === minhaUnidade || c === 'AMBEV')

  // Promise.allSettled, não Promise.all: uma busca falhar (estourar timeout
  // etc) não pode derrubar as outras junto.
  const [dreR, auxR, metasR, orcamentoR] = await Promise.allSettled([
    // Sem corte de ano, essa busca (de longe a mais pesada: todas as
    // unidades × todas as contas × todos os meses × MENSAL/ACUMULADO_ANO ×
    // negócio, desde o primeiro ano importado) cresce pra sempre e é o
    // principal motivo do carregamento lento do app. Nenhum seletor de ano
    // do app (Farol/RV/Ranking/Reunião/Orçamento — ver cada `ANOS_OPCOES`)
    // vai além de "ano atual - 1" (a comparação com o ano anterior), então o
    // corte é esse: conferido que não existe nenhum cálculo ou seletor que
    // olhe 2 anos pra trás.
    fetchPorUnidade<DreLongoRow>(
      'mv_dre_longo', codigosUnidades, ['negocio', 'ano', 'mes', 'tipo_periodo', 'conta_codigo'],
      new Date().getFullYear() - 1,
    ),
    fetchPorUnidade<PainelPerdasAux>('painel_perdas_aux', codigosUnidades, ['id']),
    fetchPorUnidade<MetaPerdas>('metas_perdas', codigosUnidades, ['id']),
    // Orçamento buscava por OFFSET global — a mesma armadilha que o DRE já
    // tinha e foi corrigida (ver comentário de `fetchPorUnidade` lá em
    // cima): OFFSET fica mais caro a cada página numa tabela que só cresce,
    // o Postgres precisa pular cada vez mais linha antes de responder
    // (visto na prática: ~7s por página, offset 70000+ — paralelizar isso só
    // concentrava esse custo, 5 OFFSETs fundos competindo pelo mesmo pooler
    // ao mesmo tempo). `orcamentos` já tem índice por unidade
    // (idx_orcamentos_lookup, migration 021), então pagina por unidade igual
    // o DRE: cada busca individual fica rápida não importa quão grande a
    // tabela fique.
    fetchPorUnidade<OrcamentoLinha>(
      'orcamentos', codigosUnidades, ['negocio', 'ano', 'mes', 'conta_codigo'],
      new Date().getFullYear() - 1, CONTAS_ORCAMENTO_USADAS,
    ),
  ])

  if (dreR.status === 'fulfilled' && auxR.status === 'fulfilled' && metasR.status === 'fulfilled' && orcamentoR.status === 'fulfilled') {
    const dados: DadosCarregados = {
      rowsDreTodas: dreR.value, rowsAux: auxR.value, metasPerdas: metasR.value,
      orcamentos: orcamentoR.value, unidades: unidadesRows,
    }
    gravarCache(identidade, dados)
  }

  return { unidadesRows, dreR, auxR, metasR, orcamentoR }
}

/**
 * Provider que busca os datasets pesados uma única vez por sessão e os
 * compartilha com todas as páginas. Navegar entre Farol → Ranking → Painel de
 * Perdas não refaz nenhum fetch — os dados já estão em memória. O mesmo vale
 * entre as 5 instâncias de Provider do app inteiro (grupo principal + 4
 * decks de apresentação do SDG, ver App.tsx e `src/lib/data-provider-cache.ts`):
 * sair do Farol de Metas e entrar direto num deck de apresentação do SDG
 * reaproveita a mesma busca, em vez de refazer tudo de novo.
 *
 * Após uma importação de DRE, chame `revalidarAposImport()` para atualizar
 * a view materializada no Supabase e recarregar o cache (ignorando o que já
 * tinha em cache — é o único jeito de garantir dado fresco depois de
 * importar).
 */
export function DataProvider({ children }: { children: React.ReactNode }) {
  const [rowsDreTodas, setRowsDreTodas] = useState<DreLongoRow[]>([])
  const [rowsAux, setRowsAux] = useState<PainelPerdasAux[]>([])
  const [metasPerdas, setMetasPerdas] = useState<MetaPerdas[]>([])
  const [orcamentos, setOrcamentos] = useState<OrcamentoLinha[]>([])
  const [unidades, setUnidades] = useState<Unidade[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const { toast } = useToast()
  const { role, unidade: minhaUnidade } = useAuth()
  const ultimaBuscaRef = useRef(0)

  const carregar = useCallback(async (opts?: { silencioso?: boolean; forcar?: boolean }) => {
    ultimaBuscaRef.current = Date.now()
    const identidadeAtual = `${role}|${minhaUnidade}`
    marcarIdentidadeAtual(identidadeAtual)

    if (opts?.forcar) forcarNovaBusca()

    const doCache = opts?.forcar ? null : lerCache(identidadeAtual, INTERVALO_MINIMO_MS)
    if (doCache) {
      setRowsDreTodas(doCache.rowsDreTodas)
      setRowsAux(doCache.rowsAux)
      setMetasPerdas(doCache.metasPerdas)
      setOrcamentos(doCache.orcamentos)
      setUnidades(doCache.unidades)
      setError(null)
      if (!opts?.silencioso) setLoading(false)
      return
    }

    // Sessão recém-trocada (ex: logout/login na mesma aba, ou o mount inicial
    // logo após o login) — o token pode não estar 100% pronto ainda nesse
    // instante. getSession() garante (renovando se preciso) que a busca sai
    // com um token válido — senão RLS (que exige `authenticated`) filtra
    // tudo pra vazio sem erro nenhum, e a tela mostra "sem unidade"/"sem
    // dado" mesmo com a conta certa, até uma busca seguinte por acaso sair
    // certa (mesmo bug que já corrigimos na revalidação por foco — aqui é a
    // mesma causa, só que no carregamento inicial).
    await supabase.auth.getSession()
    if (!opts?.silencioso) setLoading(true)
    setError(null)

    const promessa = pegarOuCriarFetchEmAndamento(identidadeAtual, () => buscarTudo(role, minhaUnidade, identidadeAtual))

    try {
      const r = await promessa
      setUnidades(r.unidadesRows)

      const erros: string[] = []
      if (r.dreR.status === 'fulfilled') setRowsDreTodas(r.dreR.value)
      else erros.push(`DRE: ${(r.dreR.reason as Error)?.message ?? r.dreR.reason}`)

      if (r.auxR.status === 'fulfilled') setRowsAux(r.auxR.value)
      else erros.push(`Painel de Perdas: ${(r.auxR.reason as Error)?.message ?? r.auxR.reason}`)

      if (r.metasR.status === 'fulfilled') setMetasPerdas(r.metasR.value)
      else erros.push(`Metas de Perdas: ${(r.metasR.reason as Error)?.message ?? r.metasR.reason}`)

      if (r.orcamentoR.status === 'fulfilled') setOrcamentos(r.orcamentoR.value)
      else erros.push(`Orçamento: ${(r.orcamentoR.reason as Error)?.message ?? r.orcamentoR.reason}`)

      if (erros.length > 0) setError(erros.join(' · '))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      liberarFetchEmAndamento(promessa)
      if (!opts?.silencioso) setLoading(false)
    }
  }, [role, minhaUnidade])

  const revalidar = useCallback(() => carregar({ forcar: true }), [carregar])

  const revalidarAposImport = useCallback(async () => {
    await supabase.rpc('refresh_mv_dre_longo')
    await carregar({ forcar: true })
  }, [carregar])

  useEffect(() => {
    carregar()
  }, [carregar])

  // A busca acima só acontece 1x por sessão (de propósito, pra não repetir
  // uma busca pesada a cada navegação) — mas isso significa que, se alguém
  // importa/corrige DRE ou Orçamento enquanto essa aba já estava aberta em
  // outra tela, ela nunca fica sabendo, e mostra número desatualizado sem
  // nenhum aviso até um F5 forçado. Refaz a busca sozinho (em silêncio, sem
  // piscar loading) sempre que a aba volta a ficar visível/em foco, contanto
  // que a última busca não tenha sido muito recente — evita repetir a busca
  // toda vez que alguém só troca de aba rapidinho.
  useEffect(() => {
    function talvezRevalidar() {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - ultimaBuscaRef.current < INTERVALO_MINIMO_MS) return
      carregar({ silencioso: true })
    }

    window.addEventListener('focus', talvezRevalidar)
    document.addEventListener('visibilitychange', talvezRevalidar)
    return () => {
      window.removeEventListener('focus', talvezRevalidar)
      document.removeEventListener('visibilitychange', talvezRevalidar)
    }
  }, [carregar])

  // Sem isso, uma falha na busca inicial (rede/timeout) deixa os dados
  // vazios pro resto da sessão e cada tela mostra "sem dados"/"sem meta
  // cadastrada" — parecendo um problema de dados quando na verdade é a
  // busca que falhou.
  useEffect(() => {
    if (error) {
      toast({
        title: 'Erro ao carregar dados do DRE/Orçamento',
        description: `${error} — recarregue a página pra tentar de novo.`,
        variant: 'destructive',
      })
    }
  }, [error, toast])

  return (
    <DataContext.Provider
      value={{ rowsDreTodas, rowsAux, metasPerdas, orcamentos, unidades, loading, error, revalidar, revalidarAposImport }}
    >
      {children}
    </DataContext.Provider>
  )
}

export function useData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useData precisa estar dentro de DataProvider')
  return ctx
}
