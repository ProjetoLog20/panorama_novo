import { CONTA_FILHA_ORCAMENTO_BESPOKE } from '@/lib/constants'
import { ajustarSinal, paraCodigoTtDeslocado, usaNumeracaoDreNativa, usaOrcamentoTtDeslocado } from '@/lib/orcamento-farol'
import type { OrcamentoLinha } from '@/types'

export { CONTA_FILHA_ORCAMENTO_BESPOKE }

/**
 * Núcleo comum de `buscarOrcadoContaFilha`/`buscarMetaContaFilha` — mesmo
 * padrão dual-path de sempre: unidade nova (numeração nativa do DRE) busca
 * direto pelo `codigoNativo`, já que o Orçamento dela bate 1:1 com o DRE;
 * unidade antiga traduz via `CONTA_FILHA_ORCAMENTO_BESPOKE` (constants.ts,
 * sem entrada = conta nunca detalhada no formato antigo, retorna null — quem
 * chama decide se isso vira 0 na tela). `codigoNativo` já zero-padded de 3
 * dígitos (ex: "161"), igual `conta_codigo` no banco.
 */
function buscarCampoContaFilha(
  orcamentos: OrcamentoLinha[],
  params: { unidade: string; negocio: string; ano: number; mes: number },
  campo: 'av' | 'orcado',
  codigoNativo: string,
): number | null {
  if (usaNumeracaoDreNativa(orcamentos, params.unidade, params.negocio, params.ano)) {
    const linhas = orcamentos.filter(o =>
      o.unidade === params.unidade && o.negocio === params.negocio && o.ano === params.ano && o.mes === params.mes
      && o.conta_codigo === codigoNativo,
    )
    if (linhas.length === 0) return null
    return ajustarSinal(codigoNativo, linhas.reduce((acc, l) => acc + l[campo], 0))
  }

  const codigoBespoke = CONTA_FILHA_ORCAMENTO_BESPOKE[codigoNativo]
  if (!codigoBespoke) return null
  const codigoFinal = usaOrcamentoTtDeslocado(orcamentos, params.unidade, params.negocio, params.ano)
    ? paraCodigoTtDeslocado(codigoBespoke)
    : codigoBespoke
  const linhas = orcamentos.filter(o =>
    o.unidade === params.unidade && o.negocio === params.negocio && o.ano === params.ano && o.mes === params.mes
    && o.conta_codigo === codigoFinal,
  )
  if (linhas.length === 0) return null
  return ajustarSinal(codigoNativo, linhas.reduce((acc, l) => acc + l[campo], 0))
}

/**
 * Orçado (R$) "congelado" de uma conta-FILHA específica (não um pacote
 * inteiro — ver `buscarMetaOrcamento`/`buscarOrcadoRs` em orcamento-farol.ts
 * pra isso), preso ao cenário de receita ORÇADA original da planilha. Pra um
 * valor que acompanhe a receita REALIZADA do mês, use `buscarMetaContaFilha`
 * (o percentual) multiplicado pela receita realizada em vez desta função.
 */
export function buscarOrcadoContaFilha(
  orcamentos: OrcamentoLinha[],
  params: { unidade: string; negocio: string; ano: number; mes: number },
  codigoNativo: string,
): number | null {
  return buscarCampoContaFilha(orcamentos, params, 'orcado', codigoNativo)
}

/**
 * Meta (%) de uma conta-FILHA específica — mesmo dual-path de
 * `buscarOrcadoContaFilha`, só que lê `av` em vez de `orcado`. Multiplicando
 * isso pela receita REALIZADA do mês (mesma convenção de
 * `orcadoReconstruidoMes`, `pacote-gente-corporativo.ts`) dá um Orçado em R$
 * que acompanha a receita de verdade, em vez do R$ congelado do cenário
 * orçado original.
 */
export function buscarMetaContaFilha(
  orcamentos: OrcamentoLinha[],
  params: { unidade: string; negocio: string; ano: number; mes: number },
  codigoNativo: string,
): number | null {
  return buscarCampoContaFilha(orcamentos, params, 'av', codigoNativo)
}
