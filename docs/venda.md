# Abrir o Ascend para quem compra

Quem compra não tem conta no Pangolin. Por isso o Ascend tem login próprio, com Google, em um endereço que vai direto
para a VM. O endereço do Pangolin continua funcionando para quem já usa: as duas portas abrem a mesma conta, pelo
e-mail.

## O que criar

1. **Domínio**, em duckdns.org: um para produção e outro para homologação, apontando para o IP da VM.
2. **Login do Google**, em console.cloud.google.com, "APIs e serviços":
   - Tela de consentimento: tipo externo, só os escopos `openid` e `email`.
   - Credenciais, ID do cliente OAuth, tipo "Aplicativo da Web". Em "URIs de redirecionamento autorizados", um por
     domínio: `https://DOMINIO/api/v1/login/google/callback`.
3. **No GitHub**, repositório `ascend`, Settings, Secrets and variables, Actions:
   - Variables: `GOOGLE_CLIENT_ID`, `PUBLIC_URL` (`https://DOMINIO`) e `PUBLIC_URL_HOM`.
   - Secrets: `GOOGLE_CLIENT_SECRET`. Nunca em outro lugar.
4. **No Caddy** (repositório `portal`), um bloco por domínio:

   ```
   DOMINIO {
       request_header -Remote-Email
       reverse_proxy ascend-web-1:80
   }
   ```

   Homologação usa `ascend-hom-web-1:80`.

Sem `GOOGLE_CLIENT_ID`, nada muda: só entra quem vem pelo Pangolin.

## Como a identidade funciona

- No host de `PUBLIC_URL`, só vale a sessão aberta pelo Google. O cabeçalho `Remote-Email` é ignorado.
- Nos outros hosts, só vale o `Remote-Email`, e o Caddy só aceita esses pedidos do Pangolin.
- A sessão dura 30 dias. O banco guarda só o hash dela; "Sair" a apaga.
- Conta nova é sempre de aluno.

`PUBLIC_URL` nunca pode ser o endereço que passa pelo Pangolin: quem entra por ele perderia o acesso.

## O que se vê sem entrar

A lista de cursos publicados e a página de cada um. Aulas, inclusive a grátis, desafios e o resto pedem login.
