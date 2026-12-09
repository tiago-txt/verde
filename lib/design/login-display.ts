/**
 * Decisões de exibição da tela de login. Só decidem o que mostrar; nenhuma
 * credencial ou regra de autenticação é lida aqui.
 */

/**
 * A dica de primeiro acesso cita `ADMIN_EMAIL`/`ADMIN_PASSWORD`, variáveis que
 * só fazem sentido para quem administra o servidor. Em produção ela sairia
 * para qualquer visitante, então fica restrita ao ambiente de desenvolvimento.
 */
export function mostrarDicaDePrimeiroAcesso(
  ambiente: string | undefined,
): boolean {
  return ambiente !== "production";
}
