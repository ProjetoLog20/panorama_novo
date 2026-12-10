import { ChevronRight } from 'lucide-react'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { FilterLabel } from '@/components/farol/FarolFilters'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { TableCard, tableCardActionClass } from '@/components/ui/table-card'
import { cn, formatCurrency } from '@/lib/utils'
import {
  agruparLimpaPautaPorUnidadeCategoria, agruparLimpaPautaPorUnidadeSegmento, agruparLimpaPautaPorUnidadeStatus,
  totalizarLinhasPorUnidade,
  type LinhaDashboardUnidadeCategoria, type LinhaDashboardUnidadeSegmento, type LinhaDashboardUnidadeStatus, type LinhaDashboardUnidadeTotal,
} from '@/lib/limpa-pauta'
import { ColunaOrdenavel } from './ColunaOrdenavel'
import type { LimpaPauta, Unidade } from '@/types'

const MESES_NOMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro']

function unicos<T>(valores: T[]): T[] {
  return Array.from(new Set(valores))
}

type ColunaUnidadeSegmento = 'unidade' | 'segmento' | 'valorTotal'
type ColunaUnidadeStatus = 'unidade' | 'valorSolicitado' | 'valorAprovado' | 'valorEmAnalise' | 'valorReprovado'
type ColunaUnidadeCategoria = 'unidade' | 'valorSolicitado' | 'valorPago' | 'delta' | 'pagamento'

function formatarPagamento(l: Pick<LinhaDashboardUnidadeTotal, 'pagamentoMisto' | 'mesPagamento' | 'anoPagamento'>): string {
  if (l.pagamentoMisto) return 'Vários'
  if (l.mesPagamento && l.anoPagamento) return `${MESES_NOMES[l.mesPagamento - 1].slice(0, 3)}/${l.anoPagamento}`
  return '—'
}

/** Hook genérico de ordenação de tabela — nome em "use..." de propósito (convenção de Hooks do React), mesmo com o resto do código em português. */
function useOrdenacao<T, C extends string>(linhas: T[], chaveDe: (l: T, coluna: C) => string | number, colunaInicial: C, ascInicial: boolean) {
  const [coluna, setColuna] = useState<C>(colunaInicial)
  const [asc, setAsc] = useState(ascInicial)

  function alternar(c: C) {
    if (c === coluna) setAsc(v => !v)
    else { setColuna(c); setAsc(c === 'unidade' || c === 'segmento') }
  }

  const ordenadas = useMemo(() => {
    const copia = [...linhas]
    copia.sort((a, b) => {
      const chaveA = chaveDe(a, coluna)
      const chaveB = chaveDe(b, coluna)
      const cmp = typeof chaveA === 'number' && typeof chaveB === 'number' ? chaveA - chaveB : String(chaveA).localeCompare(String(chaveB))
      return asc ? cmp : -cmp
    })
    return copia
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhas, coluna, asc])

  return { coluna, alternar, ordenadas }
}

interface DashboardLimpaPautaTabProps {
  registros: LimpaPauta[]
  unidades: Unidade[]
  loading: boolean
}

/**
 * Aba Dashboard do Limpa Pauta — filtro próprio de Mês/Ano (sem Unidade,
 * já que as 3 tabelas comparam unidades entre si) + 3 tabelas, cada uma
 * com coluna clicável pra ordenar (`ColunaOrdenavel`/`useOrdenacao`): valor
 * total por Unidade/Segmento, por Unidade quebrado pelo "status atual"
 * (Solicitado/Aprovado/Em Análise/Reprovado — ver `limpa-pauta.ts`), e por
 * Unidade/Categoria (Solicitado/Pago/Delta/Pagamento). A linha "Total" no
 * fim de cada tabela fica sempre fixa, fora da ordenação.
 *
 * Mês/Ano só mostram opções que têm registro de verdade (Limpa Pauta só
 * acontece uns 3 meses por ano) — igual o padrão do Farol de Metas
 * (`FarolDeMetasPage.tsx`): deriva de `registros`, sempre abre no mês mais
 * recente disponível, não no mês corrente do calendário.
 */
export function DashboardLimpaPautaTab({ registros, unidades, loading }: DashboardLimpaPautaTabProps) {
  const nomesUnidades = useMemo(() => new Map(unidades.map(u => [u.codigo, u.nome])), [unidades])

  const anosDisponiveis = useMemo(() => unicos(registros.map(r => r.ano)).sort((a, b) => a - b), [registros])
  const [selAno, setSelAno] = useState<number | null>(null)
  useEffect(() => {
    if (anosDisponiveis.length === 0) return
    if (selAno !== null && anosDisponiveis.includes(selAno)) return
    setSelAno(anosDisponiveis[anosDisponiveis.length - 1])
  }, [anosDisponiveis, selAno])

  const mesesDisponiveis = useMemo(
    () => unicos(registros.filter(r => r.ano === selAno).map(r => r.mes)).sort((a, b) => a - b),
    [registros, selAno],
  )
  const [selMes, setSelMes] = useState<number | null>(null)
  useEffect(() => {
    if (mesesDisponiveis.length === 0) return
    if (selMes !== null && mesesDisponiveis.includes(selMes)) return
    setSelMes(mesesDisponiveis[mesesDisponiveis.length - 1])
  }, [mesesDisponiveis, selMes])

  const filtrados = useMemo(
    () => registros.filter(r => r.ano === selAno && r.mes === selMes),
    [registros, selAno, selMes],
  )

  const porUnidadeSegmento = useMemo(() => agruparLimpaPautaPorUnidadeSegmento(filtrados), [filtrados])
  const porUnidadeCategoria = useMemo(() => agruparLimpaPautaPorUnidadeCategoria(filtrados), [filtrados])
  const porUnidadeStatus = useMemo(() => agruparLimpaPautaPorUnidadeStatus(filtrados), [filtrados])
  const porUnidadeTotal = useMemo(() => totalizarLinhasPorUnidade(porUnidadeCategoria), [porUnidadeCategoria])
  const categoriasPorUnidade = useMemo(() => {
    const mapa = new Map<string, LinhaDashboardUnidadeCategoria[]>()
    for (const l of porUnidadeCategoria) {
      const lista = mapa.get(l.unidade) ?? []
      lista.push(l)
      mapa.set(l.unidade, lista)
    }
    return mapa
  }, [porUnidadeCategoria])

  const [unidadesAbertas, setUnidadesAbertas] = useState<Set<string>>(new Set())
  function alternarUnidadeAberta(unidade: string) {
    setUnidadesAbertas(prev => {
      const novo = new Set(prev)
      if (novo.has(unidade)) novo.delete(unidade)
      else novo.add(unidade)
      return novo
    })
  }

  const { coluna: colunaSegmento, alternar: alternarSegmento, ordenadas: segmentoOrdenado } = useOrdenacao<LinhaDashboardUnidadeSegmento, ColunaUnidadeSegmento>(
    porUnidadeSegmento,
    (l, c) => c === 'unidade' ? (nomesUnidades.get(l.unidade) ?? l.unidade) : l[c],
    'valorTotal',
    false,
  )
  const { coluna: colunaStatus, alternar: alternarStatus, ordenadas: statusOrdenado } = useOrdenacao<LinhaDashboardUnidadeStatus, ColunaUnidadeStatus>(
    porUnidadeStatus,
    (l, c) => c === 'unidade' ? (nomesUnidades.get(l.unidade) ?? l.unidade) : l[c],
    'valorSolicitado',
    false,
  )
  const { coluna: colunaCategoria, alternar: alternarCategoria, ordenadas: categoriaOrdenado } = useOrdenacao<LinhaDashboardUnidadeTotal, ColunaUnidadeCategoria>(
    porUnidadeTotal,
    (l, c) => {
      if (c === 'unidade') return nomesUnidades.get(l.unidade) ?? l.unidade
      if (c === 'pagamento') return (l.anoPagamento ?? -1) * 100 + (l.mesPagamento ?? -1)
      return l[c]
    },
    'valorSolicitado',
    false,
  )

  const totalSegmento = useMemo(() => porUnidadeSegmento.reduce((s, l) => s + l.valorTotal, 0), [porUnidadeSegmento])
  const totalStatus = useMemo(() => porUnidadeStatus.reduce((acc, l) => ({
    valorSolicitado: acc.valorSolicitado + l.valorSolicitado,
    valorAprovado: acc.valorAprovado + l.valorAprovado,
    valorEmAnalise: acc.valorEmAnalise + l.valorEmAnalise,
    valorReprovado: acc.valorReprovado + l.valorReprovado,
  }), { valorSolicitado: 0, valorAprovado: 0, valorEmAnalise: 0, valorReprovado: 0 }), [porUnidadeStatus])
  const totalCategoria = useMemo(() => porUnidadeCategoria.reduce((acc, l) => ({
    valorSolicitado: acc.valorSolicitado + l.valorSolicitado,
    valorPago: acc.valorPago + l.valorPago,
    delta: acc.delta + l.delta,
  }), { valorSolicitado: 0, valorPago: 0, delta: 0 }), [porUnidadeCategoria])

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-white/10 bg-gradient-to-r from-[hsl(222,45%,20%)] to-[hsl(222,35%,30%)] shadow-xl shadow-blue-900/20 dark:from-[hsl(224,28%,14%)] dark:to-[hsl(224,22%,20%)]">
        <div className="grid grid-cols-2 gap-4 p-4 sm:max-w-md md:p-6">
          <div className="space-y-1.5">
            <FilterLabel>Mês</FilterLabel>
            <Select value={selMes === null ? '' : String(selMes)} onValueChange={v => setSelMes(Number(v))}>
              <SelectTrigger className="border-white/20 bg-white/10 text-white hover:bg-white/20 focus:ring-white/30">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border border-gray-200/30 bg-white/90 backdrop-blur-xl dark:border-gray-700/30 dark:bg-gray-800/90">
                {mesesDisponiveis.map(m => <SelectItem key={m} value={String(m)}>{MESES_NOMES[m - 1]}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <FilterLabel>Ano</FilterLabel>
            <Select value={selAno === null ? '' : String(selAno)} onValueChange={v => setSelAno(Number(v))}>
              <SelectTrigger className="border-white/20 bg-white/10 text-white hover:bg-white/20 focus:ring-white/30">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="border border-gray-200/30 bg-white/90 backdrop-blur-xl dark:border-gray-700/30 dark:bg-gray-800/90">
                {anosDisponiveis.map(a => <SelectItem key={a} value={String(a)}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {loading ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Carregando...</p>
      ) : selAno === null || selMes === null ? (
        <p className="p-6 text-center text-sm text-muted-foreground">Nenhum registro de Limpa Pauta importado ainda.</p>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          <TableCard titulo="Valor total por Unidade/Segmento" subtitulo={`${porUnidadeSegmento.length} linha(s)`}>
            {porUnidadeSegmento.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma linha nessa competência.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead><ColunaOrdenavel coluna="unidade" colunaAtual={colunaSegmento} onClick={alternarSegmento}>Unidade</ColunaOrdenavel></TableHead>
                    <TableHead><ColunaOrdenavel coluna="segmento" colunaAtual={colunaSegmento} onClick={alternarSegmento}>Segmento</ColunaOrdenavel></TableHead>
                    <TableHead className="text-right"><ColunaOrdenavel coluna="valorTotal" colunaAtual={colunaSegmento} onClick={alternarSegmento}>Valor total</ColunaOrdenavel></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {segmentoOrdenado.map(l => (
                    <TableRow key={`${l.unidade}|${l.segmento}`}>
                      <TableCell className="text-sm">{nomesUnidades.get(l.unidade) ?? l.unidade}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{l.segmento}</TableCell>
                      <TableCell className="text-right text-sm font-medium tabular-nums">{formatCurrency(l.valorTotal)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="border-t-2 bg-muted/40 font-semibold">
                    <TableCell className="text-sm">Total</TableCell>
                    <TableCell />
                    <TableCell className="text-right text-sm tabular-nums">{formatCurrency(totalSegmento)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            )}
          </TableCard>

          <TableCard titulo="Valor por Unidade e status" subtitulo={`${porUnidadeStatus.length} unidade(s)`}>
            {porUnidadeStatus.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma linha nessa competência.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead><ColunaOrdenavel coluna="unidade" colunaAtual={colunaStatus} onClick={alternarStatus}>Unidade</ColunaOrdenavel></TableHead>
                    <TableHead className="text-right"><ColunaOrdenavel coluna="valorSolicitado" colunaAtual={colunaStatus} onClick={alternarStatus}>Solicitado</ColunaOrdenavel></TableHead>
                    <TableHead className="text-right"><ColunaOrdenavel coluna="valorAprovado" colunaAtual={colunaStatus} onClick={alternarStatus}>Aprovado</ColunaOrdenavel></TableHead>
                    <TableHead className="text-right"><ColunaOrdenavel coluna="valorEmAnalise" colunaAtual={colunaStatus} onClick={alternarStatus}>Em Análise</ColunaOrdenavel></TableHead>
                    <TableHead className="text-right"><ColunaOrdenavel coluna="valorReprovado" colunaAtual={colunaStatus} onClick={alternarStatus}>Reprovado</ColunaOrdenavel></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {statusOrdenado.map(l => (
                    <TableRow key={l.unidade}>
                      <TableCell className="text-sm">{nomesUnidades.get(l.unidade) ?? l.unidade}</TableCell>
                      <TableCell className="text-right text-sm font-medium tabular-nums">{formatCurrency(l.valorSolicitado)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums text-emerald-700 dark:text-emerald-400">{formatCurrency(l.valorAprovado)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums text-amber-700 dark:text-amber-400">{formatCurrency(l.valorEmAnalise)}</TableCell>
                      <TableCell className="text-right text-sm tabular-nums text-red-700 dark:text-red-400">{formatCurrency(l.valorReprovado)}</TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="border-t-2 bg-muted/40 font-semibold">
                    <TableCell className="text-sm">Total</TableCell>
                    <TableCell className="text-right text-sm tabular-nums">{formatCurrency(totalStatus.valorSolicitado)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums text-emerald-700 dark:text-emerald-400">{formatCurrency(totalStatus.valorAprovado)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums text-amber-700 dark:text-amber-400">{formatCurrency(totalStatus.valorEmAnalise)}</TableCell>
                    <TableCell className="text-right text-sm tabular-nums text-red-700 dark:text-red-400">{formatCurrency(totalStatus.valorReprovado)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            )}
          </TableCard>
        </div>
      )}

      {!loading && selAno !== null && selMes !== null && (
        <TableCard
          titulo="Valor por Unidade e categoria"
          subtitulo={`${porUnidadeTotal.length} unidade(s) · clique numa unidade pra abrir as categorias`}
          acoes={porUnidadeTotal.length > 0 ? (
            <>
              <Button variant="outline" size="sm" className={tableCardActionClass} onClick={() => setUnidadesAbertas(new Set(porUnidadeTotal.map(l => l.unidade)))}>
                Abrir todas
              </Button>
              <Button variant="outline" size="sm" className={tableCardActionClass} onClick={() => setUnidadesAbertas(new Set())}>
                Fechar todas
              </Button>
            </>
          ) : undefined}
        >
          {porUnidadeTotal.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Nenhuma linha nessa competência.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead><ColunaOrdenavel coluna="unidade" colunaAtual={colunaCategoria} onClick={alternarCategoria}>Unidade</ColunaOrdenavel></TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead className="text-right"><ColunaOrdenavel coluna="valorSolicitado" colunaAtual={colunaCategoria} onClick={alternarCategoria}>Solicitado</ColunaOrdenavel></TableHead>
                  <TableHead className="text-right"><ColunaOrdenavel coluna="valorPago" colunaAtual={colunaCategoria} onClick={alternarCategoria}>Pago</ColunaOrdenavel></TableHead>
                  <TableHead className="text-right"><ColunaOrdenavel coluna="delta" colunaAtual={colunaCategoria} onClick={alternarCategoria}>Delta</ColunaOrdenavel></TableHead>
                  <TableHead><ColunaOrdenavel coluna="pagamento" colunaAtual={colunaCategoria} onClick={alternarCategoria}>Pagamento</ColunaOrdenavel></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {categoriaOrdenado.map(l => {
                  const aberta = unidadesAbertas.has(l.unidade)
                  const categorias = categoriasPorUnidade.get(l.unidade) ?? []
                  return (
                    <Fragment key={l.unidade}>
                      <TableRow className="cursor-pointer select-none hover:bg-muted/30" onClick={() => alternarUnidadeAberta(l.unidade)}>
                        <TableCell className="text-sm font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            <ChevronRight className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', aberta && 'rotate-90')} />
                            {nomesUnidades.get(l.unidade) ?? l.unidade}
                          </span>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{categorias.length} categoria(s)</TableCell>
                        <TableCell className="text-right text-sm font-medium tabular-nums">{formatCurrency(l.valorSolicitado)}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums text-muted-foreground">{l.valorPago > 0 ? formatCurrency(l.valorPago) : '—'}</TableCell>
                        <TableCell className="text-right text-sm tabular-nums">{formatCurrency(l.delta)}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">{formatarPagamento(l)}</TableCell>
                      </TableRow>
                      {aberta && categorias.map(c => (
                        <TableRow key={`${c.unidade}|${c.categoria}`} className="bg-muted/10">
                          <TableCell />
                          <TableCell className="pl-6 text-sm text-muted-foreground">{c.categoria}</TableCell>
                          <TableCell className="text-right text-sm tabular-nums">{formatCurrency(c.valorSolicitado)}</TableCell>
                          <TableCell className="text-right text-sm tabular-nums text-muted-foreground">{c.valorPago > 0 ? formatCurrency(c.valorPago) : '—'}</TableCell>
                          <TableCell className="text-right text-sm tabular-nums">{formatCurrency(c.delta)}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatarPagamento(c)}</TableCell>
                        </TableRow>
                      ))}
                    </Fragment>
                  )
                })}
                <TableRow className="border-t-2 bg-muted/40 font-semibold">
                  <TableCell className="text-sm">Total</TableCell>
                  <TableCell />
                  <TableCell className="text-right text-sm tabular-nums">{formatCurrency(totalCategoria.valorSolicitado)}</TableCell>
                  <TableCell className="text-right text-sm tabular-nums">{formatCurrency(totalCategoria.valorPago)}</TableCell>
                  <TableCell className="text-right text-sm tabular-nums">{formatCurrency(totalCategoria.delta)}</TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          )}
        </TableCard>
      )}
    </div>
  )
}
