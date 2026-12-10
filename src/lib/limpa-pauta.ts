import type { LimpaPauta, StatusAprovacaoLimpaPauta } from '@/types'

export const STATUS_APROVACAO_LABEL: Record<StatusAprovacaoLimpaPauta, string> = {
  em_analise: 'Em Análise',
  ok: 'OK',
  nok: 'NOK',
}

export const STATUS_APROVACAO_PILL: Record<StatusAprovacaoLimpaPauta, string> = {
  em_analise: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  ok: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  nok: 'bg-red-500/15 text-red-700 dark:text-red-400',
}

export const STATUS_APROVACAO_OPCOES: StatusAprovacaoLimpaPauta[] = ['em_analise', 'ok', 'nok']

/** As 3 aprovações internas, em ordem de alçada (GOD é a mais baixa, RPO a mais alta) — cada uma com seu campo de status e justificativa em `LimpaPauta`. */
export const CAMPOS_APROVACAO = [
  { chave: 'god', titulo: 'GOD', campoStatus: 'status_god', campoJustificativa: 'justificativa_god' },
  { chave: 'geo', titulo: 'GEO', campoStatus: 'status_geo', campoJustificativa: 'justificativa_geo' },
  { chave: 'rpo', titulo: 'RPO', campoStatus: 'status_rpo', campoJustificativa: 'justificativa_rpo' },
] as const

/**
 * "Status atual" do registro, pela hierarquia de alçada: quem decidiu por
 * último na ordem GOD → GEO → RPO vale mais — ou seja, a decisão da alçada
 * mais alta que já saiu de "Em Análise" vence (RPO sobrepõe GEO, que
 * sobrepõe GOD). Sem nenhuma decisão ainda, fica "Em Análise". Não tem
 * relação com `status_freightech` (que é só o status cru do Freightech,
 * mostrado à parte no detalhe).
 */
export function statusAtualLimpaPauta(r: Pick<LimpaPauta, 'status_god' | 'status_geo' | 'status_rpo'>): StatusAprovacaoLimpaPauta {
  if (r.status_rpo !== 'em_analise') return r.status_rpo
  if (r.status_geo !== 'em_analise') return r.status_geo
  return r.status_god
}

type ReferenciaLimpaPauta = Pick<
  LimpaPauta,
  'status_god' | 'status_geo' | 'status_rpo' | 'justificativa_god' | 'justificativa_geo' | 'justificativa_rpo'
>

/** Qual alçada decidiu o `statusAtualLimpaPauta` de hoje, e a justificativa que ela escreveu — pro preview ao passar o mouse na lista (`AcompanhamentoLimpaPautaTab`). Null quando ninguém decidiu ainda ("Em Análise"). */
export function alcadaAtualLimpaPauta(r: ReferenciaLimpaPauta): { titulo: string; justificativa: string } | null {
  if (r.status_rpo !== 'em_analise') return { titulo: 'RPO', justificativa: r.justificativa_rpo }
  if (r.status_geo !== 'em_analise') return { titulo: 'GEO', justificativa: r.justificativa_geo }
  if (r.status_god !== 'em_analise') return { titulo: 'GOD', justificativa: r.justificativa_god }
  return null
}

export interface LinhaDashboardUnidadeSegmento {
  unidade: string
  segmento: string
  valorTotal: number
}

/** Soma `valor_solicitado` por combinação Unidade+Segmento — pra tabela "Unidade/Segmento/Valor total" do Dashboard, maior valor primeiro. */
export function agruparLimpaPautaPorUnidadeSegmento(
  registros: Pick<LimpaPauta, 'unidade' | 'segmento' | 'valor_solicitado'>[],
): LinhaDashboardUnidadeSegmento[] {
  const mapa = new Map<string, LinhaDashboardUnidadeSegmento>()
  for (const r of registros) {
    const chave = `${r.unidade}|${r.segmento}`
    const atual = mapa.get(chave) ?? { unidade: r.unidade, segmento: r.segmento, valorTotal: 0 }
    atual.valorTotal += r.valor_solicitado
    mapa.set(chave, atual)
  }
  return Array.from(mapa.values()).sort((a, b) => b.valorTotal - a.valorTotal)
}

export interface LinhaDashboardUnidadeStatus {
  unidade: string
  valorSolicitado: number
  valorAprovado: number
  valorEmAnalise: number
  valorReprovado: number
}

/**
 * Soma `valor_solicitado` por Unidade, quebrado pelo "status atual"
 * (`statusAtualLimpaPauta`) — pra tabela "Unidade/Solicitado/Aprovado/Em
 * Análise/Reprovado" do Dashboard, maior solicitado primeiro. Uma linha "ok"
 * conta `valor_pago` em vez de `valor_solicitado` no bucket Aprovado assim
 * que o pagamento é registrado (pedido do usuário: antes disso, enquanto só
 * aprovado mas ainda não pago, continua usando o solicitado — `valor_pago`
 * só vira "verdade" depois de preenchido no detalhe, migration_126).
 */
export function agruparLimpaPautaPorUnidadeStatus(
  registros: Pick<LimpaPauta, 'unidade' | 'valor_solicitado' | 'valor_pago' | 'status_god' | 'status_geo' | 'status_rpo'>[],
): LinhaDashboardUnidadeStatus[] {
  const mapa = new Map<string, LinhaDashboardUnidadeStatus>()
  for (const r of registros) {
    const atual = mapa.get(r.unidade) ?? { unidade: r.unidade, valorSolicitado: 0, valorAprovado: 0, valorEmAnalise: 0, valorReprovado: 0 }
    atual.valorSolicitado += r.valor_solicitado
    const status = statusAtualLimpaPauta(r)
    if (status === 'ok') atual.valorAprovado += r.valor_pago > 0 ? r.valor_pago : r.valor_solicitado
    else if (status === 'nok') atual.valorReprovado += r.valor_solicitado
    else atual.valorEmAnalise += r.valor_solicitado
    mapa.set(r.unidade, atual)
  }
  return Array.from(mapa.values()).sort((a, b) => b.valorSolicitado - a.valorSolicitado)
}

export interface LinhaDashboardUnidadeCategoria {
  unidade: string
  categoria: string
  valorSolicitado: number
  valorPago: number
  /** `valorSolicitado - valorPago` — continua igual ao solicitado enquanto nada foi pago ainda (inclui as linhas "Em Análise"). */
  delta: number
  /** Mês/Ano do pagamento do grupo — só quando TODAS as linhas pagas do grupo caíram no mesmo mês/ano. null quando nada foi pago ainda OU quando o grupo tem pagamentos em mais de um mês/ano (`pagamentoMisto`, a tela mostra "Vários" nesse caso). */
  mesPagamento: number | null
  anoPagamento: number | null
  pagamentoMisto: boolean
}

/**
 * Soma valor solicitado/pago por combinação Unidade+Categoria (inclusive as
 * linhas ainda "Em Análise", que entram com `valorPago: 0` e `delta` igual
 * ao solicitado) — pra tabela "Unidade/Categoria" do Dashboard, com Delta e
 * mês de pagamento do grupo, maior solicitado primeiro. Linhas "nok" (já
 * reprovadas) ficam de fora — pedido do usuário, essa tabela é só pra
 * acompanhar o que ainda está em análise ou já foi aprovado/pago.
 */
export function agruparLimpaPautaPorUnidadeCategoria(
  registros: Pick<
    LimpaPauta,
    'unidade' | 'categoria' | 'valor_solicitado' | 'valor_pago' | 'mes_pagamento' | 'ano_pagamento' | 'status_god' | 'status_geo' | 'status_rpo'
  >[],
): LinhaDashboardUnidadeCategoria[] {
  const mapa = new Map<string, LinhaDashboardUnidadeCategoria>()
  for (const r of registros) {
    if (statusAtualLimpaPauta(r) === 'nok') continue
    const chave = `${r.unidade}|${r.categoria}`
    const atual = mapa.get(chave) ?? {
      unidade: r.unidade, categoria: r.categoria, valorSolicitado: 0, valorPago: 0,
      delta: 0, mesPagamento: null, anoPagamento: null, pagamentoMisto: false,
    }
    atual.valorSolicitado += r.valor_solicitado
    atual.valorPago += r.valor_pago
    if (r.valor_pago > 0 && r.mes_pagamento !== null && r.ano_pagamento !== null) {
      if (!atual.pagamentoMisto && atual.mesPagamento === null) {
        atual.mesPagamento = r.mes_pagamento
        atual.anoPagamento = r.ano_pagamento
      } else if (atual.mesPagamento !== r.mes_pagamento || atual.anoPagamento !== r.ano_pagamento) {
        atual.pagamentoMisto = true
        atual.mesPagamento = null
        atual.anoPagamento = null
      }
    }
    mapa.set(chave, atual)
  }
  const linhas = Array.from(mapa.values())
  for (const l of linhas) l.delta = l.valorSolicitado - l.valorPago
  return linhas.sort((a, b) => b.valorSolicitado - a.valorSolicitado)
}

export interface LinhaDashboardUnidadeTotal {
  unidade: string
  valorSolicitado: number
  valorPago: number
  delta: number
  mesPagamento: number | null
  anoPagamento: number | null
  pagamentoMisto: boolean
}

/**
 * Consolida as linhas de `agruparLimpaPautaPorUnidadeCategoria` por Unidade —
 * pra linha "pai" (clicável, mostra o total) da tabela "Valor por Unidade e
 * categoria" do Dashboard, que agora abre/fecha pra revelar as categorias
 * por baixo. `pagamentoMisto` fica true tanto quando a própria unidade tem
 * categorias com meses de pagamento diferentes quanto quando qualquer
 * categoria dela já veio marcada como mista.
 */
export function totalizarLinhasPorUnidade(linhas: LinhaDashboardUnidadeCategoria[]): LinhaDashboardUnidadeTotal[] {
  const mapa = new Map<string, LinhaDashboardUnidadeTotal>()
  for (const l of linhas) {
    const atual = mapa.get(l.unidade) ?? {
      unidade: l.unidade, valorSolicitado: 0, valorPago: 0, delta: 0,
      mesPagamento: null, anoPagamento: null, pagamentoMisto: false,
    }
    atual.valorSolicitado += l.valorSolicitado
    atual.valorPago += l.valorPago
    atual.delta += l.delta
    if (!atual.pagamentoMisto) {
      if (l.pagamentoMisto) {
        atual.pagamentoMisto = true
        atual.mesPagamento = null
        atual.anoPagamento = null
      } else if (l.mesPagamento !== null && l.anoPagamento !== null) {
        if (atual.mesPagamento === null && atual.anoPagamento === null) {
          atual.mesPagamento = l.mesPagamento
          atual.anoPagamento = l.anoPagamento
        } else if (atual.mesPagamento !== l.mesPagamento || atual.anoPagamento !== l.anoPagamento) {
          atual.pagamentoMisto = true
          atual.mesPagamento = null
          atual.anoPagamento = null
        }
      }
    }
    mapa.set(l.unidade, atual)
  }
  return Array.from(mapa.values()).sort((a, b) => b.valorSolicitado - a.valorSolicitado)
}
