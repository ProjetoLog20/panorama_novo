import { useMemo, useState } from 'react'
import { ArrowUpDown } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn, formatCurrencyInteiro, formatPercent } from '@/lib/utils'
import {
  avrPorPrefixo, calcularImpactoFinanceiro, calcularReceita, mesOrcamentoDoPeriodo, normalizarParaCalculo,
  rowsPeriodoFarol, type PeriodoFarolCalc,
} from '@/lib/farol-calculations'
import { corGapRs } from '@/pages/sdg/abertura-conta-shared'
import { buscarMetaOrcamento } from '@/lib/orcamento-farol'
import { PACOTES } from '@/lib/constants'
import type { DreLongoRow, OrcamentoLinha, Unidade } from '@/types'

interface LinhaDetalheUnidade {
  unidade: string
  nomeUnidade: string
  avr: number
  meta: number | null
  gap: number
}

type Coluna = 'unidade' | 'meta' | 'avr' | 'gap'

interface Props {
  /** Id do pacote clicado (mesma chave de PACOTES) — null fecha o dialog. */
  codigo: string | null
  onOpenChange: (open: boolean) => void
  /** Todas as linhas de TODAS as unidades (`useDreLongoTodasUnidades` — cache global, sem fetch próprio). */
  rowsTodasUnidades: DreLongoRow[]
  orcamentosTodasUnidades: OrcamentoLinha[]
  /** Unidades físicas (sem AMBEV) — uma linha por unidade na tabela. */
  unidades: Unidade[]
  negocio: string
  ano: number | null
  periodo: PeriodoFarolCalc
  selMes: number | null
  mesAcumMax: number | null
  periodoTexto: string
}

/**
 * Drill-down "quem puxou esse indicador" — aberto ao clicar num card do Farol
 * de Metas com a unidade AMBEV (consolidado) selecionada (pedido do
 * corporativo): mesmo cálculo de `calcularIndicador` (FarolDeMetasPage.tsx),
 * repetido pra cada unidade física em vez de só a AMBEV, no mesmo
 * negócio/ano/período já escolhido nos filtros — sem fetch novo, só filtra em
 * memória o cache global que a página já carregou.
 */
export function DetalheIndicadorPorUnidadeDialog({
  codigo, onOpenChange, rowsTodasUnidades, orcamentosTodasUnidades, unidades, negocio, ano, periodo, selMes, mesAcumMax, periodoTexto,
}: Props) {
  const [colunaOrdenada, setColunaOrdenada] = useState<Coluna>('gap')
  const [ordemAsc, setOrdemAsc] = useState(true)

  function alternarOrdenacao(coluna: Coluna) {
    if (coluna === colunaOrdenada) setOrdemAsc(v => !v)
    else { setColunaOrdenada(coluna); setOrdemAsc(coluna === 'gap') }
  }

  const info = codigo ? PACOTES[codigo] : null

  const linhas = useMemo<LinhaDetalheUnidade[]>(() => {
    if (!info || ano === null) return []
    return unidades
      .map(u => {
        const rowsAno = rowsTodasUnidades.filter(r => r.unidade === u.codigo && r.negocio === negocio && r.ano === ano)
        const rowsBase = rowsPeriodoFarol(rowsAno, periodo, selMes, mesAcumMax)
        if (rowsBase.length === 0) return null
        const calc = normalizarParaCalculo(rowsBase)
        const avr = avrPorPrefixo(calc, info.prefixos)
        const receita = calcularReceita(calc)
        const orcamentoRowsUnidade = orcamentosTodasUnidades.filter(o => o.unidade === u.codigo && o.negocio === negocio && o.ano === ano)
        const meta = buscarMetaOrcamento(orcamentoRowsUnidade, {
          unidade: u.codigo, negocio, ano, codigo: codigo!, mes: mesOrcamentoDoPeriodo(periodo, selMes),
        })
        const gap = calcularImpactoFinanceiro(avr, meta, receita, info.natureza)
        return { unidade: u.codigo, nomeUnidade: u.nome, avr, meta, gap }
      })
      .filter((l): l is LinhaDetalheUnidade => l !== null)
  }, [info, codigo, ano, unidades, rowsTodasUnidades, orcamentosTodasUnidades, negocio, periodo, selMes, mesAcumMax])

  const linhasOrdenadas = useMemo(() => {
    return [...linhas].sort((a, b) => {
      if (colunaOrdenada === 'unidade') return ordemAsc ? a.nomeUnidade.localeCompare(b.nomeUnidade) : b.nomeUnidade.localeCompare(a.nomeUnidade)
      const va = colunaOrdenada === 'meta' ? a.meta : colunaOrdenada === 'avr' ? a.avr : a.gap
      const vb = colunaOrdenada === 'meta' ? b.meta : colunaOrdenada === 'avr' ? b.avr : b.gap
      if (va === null && vb === null) return 0
      if (va === null) return 1
      if (vb === null) return -1
      return ordemAsc ? va - vb : vb - va
    })
  }, [linhas, colunaOrdenada, ordemAsc])

  function Cabecalho({ coluna, children, className }: { coluna: Coluna; children: React.ReactNode; className?: string }) {
    return (
      <TableHead className={className}>
        <button type="button" onClick={() => alternarOrdenacao(coluna)} className="inline-flex items-center gap-1 hover:opacity-80">
          {children}
          <ArrowUpDown className={cn('h-3 w-3', colunaOrdenada === coluna ? 'opacity-100' : 'opacity-50')} />
        </button>
      </TableHead>
    )
  }

  return (
    <Dialog open={codigo !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[80vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{info?.nome ?? ''} — resultado por unidade</DialogTitle>
        </DialogHeader>
        <p className="-mt-2 text-xs text-muted-foreground">{periodoTexto} · {negocio}</p>
        {linhas.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma unidade com DRE importado para esse período ainda.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <Cabecalho coluna="unidade">Unidade</Cabecalho>
                <Cabecalho coluna="avr" className="text-center">AVR Mês</Cabecalho>
                <Cabecalho coluna="meta" className="text-center">AVR Meta</Cabecalho>
                <Cabecalho coluna="gap" className="text-center">Gap R$</Cabecalho>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhasOrdenadas.map(l => (
                <TableRow key={l.unidade}>
                  <TableCell className="text-sm font-medium">{l.nomeUnidade}</TableCell>
                  <TableCell className="text-center text-sm tabular-nums">{formatPercent(l.avr, 2)}</TableCell>
                  <TableCell className="text-center text-sm tabular-nums">{l.meta === null ? '—' : formatPercent(l.meta, 2)}</TableCell>
                  <TableCell className={cn('text-center text-sm font-semibold tabular-nums', l.meta === null ? 'text-muted-foreground' : corGapRs(l.gap))}>
                    {l.meta === null ? '—' : formatCurrencyInteiro(l.gap)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </DialogContent>
    </Dialog>
  )
}
