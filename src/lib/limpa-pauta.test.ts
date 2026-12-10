import { describe, expect, it } from 'vitest'
import {
  agruparLimpaPautaPorUnidadeCategoria, agruparLimpaPautaPorUnidadeSegmento, agruparLimpaPautaPorUnidadeStatus,
  alcadaAtualLimpaPauta, statusAtualLimpaPauta, totalizarLinhasPorUnidade,
} from './limpa-pauta'

describe('statusAtualLimpaPauta', () => {
  it('fica "em_analise" quando nenhuma alçada decidiu ainda', () => {
    expect(statusAtualLimpaPauta({ status_god: 'em_analise', status_geo: 'em_analise', status_rpo: 'em_analise' })).toBe('em_analise')
  })

  it('assume a decisão do GOD quando só ele decidiu', () => {
    expect(statusAtualLimpaPauta({ status_god: 'nok', status_geo: 'em_analise', status_rpo: 'em_analise' })).toBe('nok')
  })

  it('a decisão da GEO sobrepõe a do GOD', () => {
    expect(statusAtualLimpaPauta({ status_god: 'nok', status_geo: 'ok', status_rpo: 'em_analise' })).toBe('ok')
  })

  it('a decisão do RPO sobrepõe GEO e GOD', () => {
    expect(statusAtualLimpaPauta({ status_god: 'ok', status_geo: 'ok', status_rpo: 'nok' })).toBe('nok')
  })
})

describe('alcadaAtualLimpaPauta', () => {
  const base = { status_god: 'em_analise', status_geo: 'em_analise', status_rpo: 'em_analise', justificativa_god: '', justificativa_geo: '', justificativa_rpo: '' } as const

  it('null quando ninguém decidiu ainda', () => {
    expect(alcadaAtualLimpaPauta(base)).toBeNull()
  })

  it('GOD quando só ele decidiu', () => {
    expect(alcadaAtualLimpaPauta({ ...base, status_god: 'nok', justificativa_god: 'Sem evidência' }))
      .toEqual({ titulo: 'GOD', justificativa: 'Sem evidência' })
  })

  it('GEO sobrepõe GOD', () => {
    expect(alcadaAtualLimpaPauta({ ...base, status_god: 'nok', justificativa_god: 'x', status_geo: 'ok', justificativa_geo: 'Aprovado pela GEO' }))
      .toEqual({ titulo: 'GEO', justificativa: 'Aprovado pela GEO' })
  })

  it('RPO sobrepõe GEO e GOD', () => {
    expect(alcadaAtualLimpaPauta({
      ...base, status_god: 'ok', justificativa_god: 'x', status_geo: 'ok', justificativa_geo: 'y',
      status_rpo: 'nok', justificativa_rpo: 'Reprovado em última instância',
    })).toEqual({ titulo: 'RPO', justificativa: 'Reprovado em última instância' })
  })
})

describe('agruparLimpaPautaPorUnidadeSegmento', () => {
  it('soma valor_solicitado por combinação Unidade+Segmento, maior primeiro', () => {
    const linhas = agruparLimpaPautaPorUnidadeSegmento([
      { unidade: 'CAMACARI', segmento: 'ARMAZEM', valor_solicitado: 100 },
      { unidade: 'CAMACARI', segmento: 'ARMAZEM', valor_solicitado: 50 },
      { unidade: 'CAMACARI', segmento: 'ROTA', valor_solicitado: 500 },
      { unidade: 'ARACAJU', segmento: 'ARMAZEM', valor_solicitado: 10 },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', segmento: 'ROTA', valorTotal: 500 },
      { unidade: 'CAMACARI', segmento: 'ARMAZEM', valorTotal: 150 },
      { unidade: 'ARACAJU', segmento: 'ARMAZEM', valorTotal: 10 },
    ])
  })
})

describe('agruparLimpaPautaPorUnidadeStatus', () => {
  it('soma valor_solicitado por Unidade, quebrado pelo status atual (ok/em_analise/nok)', () => {
    const linhas = agruparLimpaPautaPorUnidadeStatus([
      { unidade: 'CAMACARI', valor_solicitado: 100, valor_pago: 0, status_god: 'ok', status_geo: 'em_analise', status_rpo: 'em_analise' },
      { unidade: 'CAMACARI', valor_solicitado: 50, valor_pago: 0, status_god: 'nok', status_geo: 'em_analise', status_rpo: 'em_analise' },
      { unidade: 'CAMACARI', valor_solicitado: 30, valor_pago: 0, status_god: 'em_analise', status_geo: 'em_analise', status_rpo: 'em_analise' },
      { unidade: 'ARACAJU', valor_solicitado: 10, valor_pago: 0, status_god: 'em_analise', status_geo: 'em_analise', status_rpo: 'em_analise' },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', valorSolicitado: 180, valorAprovado: 100, valorEmAnalise: 30, valorReprovado: 50 },
      { unidade: 'ARACAJU', valorSolicitado: 10, valorAprovado: 0, valorEmAnalise: 10, valorReprovado: 0 },
    ])
  })

  it('usa valor_pago (não valor_solicitado) no bucket Aprovado assim que o pagamento é registrado', () => {
    const linhas = agruparLimpaPautaPorUnidadeStatus([
      // Aprovado mas ainda não pago — continua usando o solicitado.
      { unidade: 'CAMACARI', valor_solicitado: 100, valor_pago: 0, status_god: 'ok', status_geo: 'em_analise', status_rpo: 'em_analise' },
      // Aprovado E pago parcial — usa o valor realmente pago.
      { unidade: 'CAMACARI', valor_solicitado: 200, valor_pago: 150, status_god: 'ok', status_geo: 'em_analise', status_rpo: 'em_analise' },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', valorSolicitado: 300, valorAprovado: 250, valorEmAnalise: 0, valorReprovado: 0 },
    ])
  })
})

describe('agruparLimpaPautaPorUnidadeCategoria', () => {
  const okStatus = { status_god: 'ok', status_geo: 'em_analise', status_rpo: 'em_analise' } as const
  const emAnaliseStatus = { status_god: 'em_analise', status_geo: 'em_analise', status_rpo: 'em_analise' } as const
  const nokStatus = { status_god: 'nok', status_geo: 'em_analise', status_rpo: 'em_analise' } as const

  it('soma solicitado/pago por Unidade+Categoria e calcula o delta, incluindo linhas ainda em análise', () => {
    const linhas = agruparLimpaPautaPorUnidadeCategoria([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valor_solicitado: 100, valor_pago: 100, mes_pagamento: 3, ano_pagamento: 2026, ...okStatus },
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valor_solicitado: 50, valor_pago: 0, mes_pagamento: null, ano_pagamento: null, ...emAnaliseStatus },
      { unidade: 'ARACAJU', categoria: 'Turnover', valor_solicitado: 10, valor_pago: 0, mes_pagamento: null, ano_pagamento: null, ...emAnaliseStatus },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valorSolicitado: 150, valorPago: 100, delta: 50, mesPagamento: 3, anoPagamento: 2026, pagamentoMisto: false },
      { unidade: 'ARACAJU', categoria: 'Turnover', valorSolicitado: 10, valorPago: 0, delta: 10, mesPagamento: null, anoPagamento: null, pagamentoMisto: false },
    ])
  })

  it('marca pagamentoMisto quando o grupo tem pagamentos em mais de um mês/ano', () => {
    const linhas = agruparLimpaPautaPorUnidadeCategoria([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valor_solicitado: 100, valor_pago: 100, mes_pagamento: 3, ano_pagamento: 2026, ...okStatus },
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valor_solicitado: 100, valor_pago: 100, mes_pagamento: 4, ano_pagamento: 2026, ...okStatus },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valorSolicitado: 200, valorPago: 200, delta: 0, mesPagamento: null, anoPagamento: null, pagamentoMisto: true },
    ])
  })

  it('deixa de fora linhas já reprovadas (nok)', () => {
    const linhas = agruparLimpaPautaPorUnidadeCategoria([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valor_solicitado: 100, valor_pago: 0, mes_pagamento: null, ano_pagamento: null, ...emAnaliseStatus },
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valor_solicitado: 999, valor_pago: 0, mes_pagamento: null, ano_pagamento: null, ...nokStatus },
      { unidade: 'ARACAJU', categoria: 'Turnover', valor_solicitado: 500, valor_pago: 0, mes_pagamento: null, ano_pagamento: null, ...nokStatus },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valorSolicitado: 100, valorPago: 0, delta: 100, mesPagamento: null, anoPagamento: null, pagamentoMisto: false },
    ])
  })
})

describe('totalizarLinhasPorUnidade', () => {
  it('soma as categorias de cada unidade e mantém o mês de pagamento quando todas batem', () => {
    const linhas = totalizarLinhasPorUnidade([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valorSolicitado: 100, valorPago: 100, delta: 0, mesPagamento: 3, anoPagamento: 2026, pagamentoMisto: false },
      { unidade: 'CAMACARI', categoria: 'Turnover', valorSolicitado: 50, valorPago: 0, delta: 50, mesPagamento: null, anoPagamento: null, pagamentoMisto: false },
      { unidade: 'ARACAJU', categoria: 'QLP ADM', valorSolicitado: 10, valorPago: 10, delta: 0, mesPagamento: 3, anoPagamento: 2026, pagamentoMisto: false },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', valorSolicitado: 150, valorPago: 100, delta: 50, mesPagamento: 3, anoPagamento: 2026, pagamentoMisto: false },
      { unidade: 'ARACAJU', valorSolicitado: 10, valorPago: 10, delta: 0, mesPagamento: 3, anoPagamento: 2026, pagamentoMisto: false },
    ])
  })

  it('marca pagamentoMisto quando as categorias da unidade pagaram em meses diferentes', () => {
    const linhas = totalizarLinhasPorUnidade([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valorSolicitado: 100, valorPago: 100, delta: 0, mesPagamento: 3, anoPagamento: 2026, pagamentoMisto: false },
      { unidade: 'CAMACARI', categoria: 'Turnover', valorSolicitado: 50, valorPago: 50, delta: 0, mesPagamento: 4, anoPagamento: 2026, pagamentoMisto: false },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', valorSolicitado: 150, valorPago: 150, delta: 0, mesPagamento: null, anoPagamento: null, pagamentoMisto: true },
    ])
  })

  it('herda pagamentoMisto quando alguma categoria já vem marcada como mista', () => {
    const linhas = totalizarLinhasPorUnidade([
      { unidade: 'CAMACARI', categoria: 'QLP ADM', valorSolicitado: 200, valorPago: 200, delta: 0, mesPagamento: null, anoPagamento: null, pagamentoMisto: true },
      { unidade: 'CAMACARI', categoria: 'Turnover', valorSolicitado: 50, valorPago: 0, delta: 50, mesPagamento: null, anoPagamento: null, pagamentoMisto: false },
    ])
    expect(linhas).toEqual([
      { unidade: 'CAMACARI', valorSolicitado: 250, valorPago: 200, delta: 50, mesPagamento: null, anoPagamento: null, pagamentoMisto: true },
    ])
  })
})
