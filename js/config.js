// Configuração do Lesbonomia.
// Preencha com os dados do seu projeto Supabase (Project Settings > API).
// A chave "publishable"/"anon" é pública por natureza: quem protege os dados é a RLS
// (regras de segurança das tabelas, veja a pasta supabase/). NUNCA coloque aqui a chave
// "service_role"/"secret".
window.LESBO_CONFIG = {
  supabaseUrl: '',          // ex.: 'https://abcdefgh.supabase.co'
  supabaseKey: '',          // chave publishable (sb_publishable_...) ou anon
  permitirCriarConta: true  // depois de criar as contas, mude para false (e desligue cadastros no Supabase)
};
