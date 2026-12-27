<div align="center">

# TrackRide

**Planejador de viagens de moto com previsão do tempo por trecho.**

[![Svelte](https://img.shields.io/badge/Svelte-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Rails](https://img.shields.io/badge/Rails%208.1-CC0000?logo=rubyonrails&logoColor=white)](https://rubyonrails.org)
[![PostGIS](https://img.shields.io/badge/PostGIS-336791?logo=postgresql&logoColor=white)](https://postgis.net)
[![Capacitor](https://img.shields.io/badge/Capacitor-119EFF?logo=capacitor&logoColor=white)](https://capacitorjs.com)

</div>

**Se eu sair de Floripa às 8h, vou pegar chuva em Osório lá pelo meio-dia?**

Ando de moto em Santa Catarina e fiz o TrackRide pra tirar esse tipo de dúvida antes de pegar a estrada. O app calcula a que horas devo passar por cada trecho e consulta a previsão praquele horário. Daí dá pra decidir se vale a pena mudar o caminho, sair mais tarde ou esticar a parada pro café.

<p align="center">
  <img src="docs/demo.gif" width="270" alt="Demonstração do TrackRide alternando entre dois caminhos de Florianópolis a Teutônia e consultando a previsão ao longo da rota" />
  <br />
  <sub>Florianópolis, SC → Teutônia, RS</sub>
</p>

## Antes de sair

Na simulação acima, a previsão indica chuva de Osório a Gravataí. Se eu mantiver o caminho pela Freeway e sair às 13h, a nota da viagem sobe de **80 pra 98**. Outra opção é ir pela Rota do Sol. São só **5 km a mais**, mas a viagem leva **33 minutos a mais**.

<p align="center">
  <img src="docs/mapa.png" width="260" alt="Mapa com a rota mais rápida de 550 km e a alternativa com mais curvas de 555 km" />
  &nbsp;
  <img src="docs/clima.png" width="260" alt="Gráfico das notas por horário de saída e previsão por cidade na hora estimada de passagem" />
</p>

A **nota de 0 a 100** leva em conta chuva, vento, visibilidade, sensação térmica e trechos à noite. A preferência de pilotagem ajusta o peso das condições do tempo.

Também dá pra explorar rotas compartilhadas por perto, procurar [postos pelo caminho](docs/postos.md) de acordo com a autonomia da moto e baixar o mapa antes de entrar numa área sem sinal.

## Na estrada

Tem dia em que eu só quero dar uma volta. Aí eu toco em **Gravar pilotagem** e saio sem escolher um destino.

Quando planejo a rota e levo o celular deitado no suporte, a próxima saída, a distância até ela e a indicação de faixa ficam juntas no canto do mapa. O app também avisa quando tem um radar à frente. Se eu sair do caminho e tiver conexão, ele recalcula a rota.

<p align="center">
  <img src="docs/horizontal.png" width="680" alt="Navegação na horizontal com a faixa da direita destacada para uma saída a 970 metros" />
</p>

## Da estrada pra galeria

Com ou sem rota planejada, o resumo mostra o caminho percorrido, quanto tempo passei rodando e quanto fiquei parado. Se estiver sem sinal, a viagem fica no aparelho e [sincroniza quando a conexão voltar](docs/conexao-viagens.md).

<p align="center">
  <img src="docs/tracking.png" width="225" alt="Navegação na vertical com distância restante, velocidade e aviso de radar à frente" />
  &nbsp;
  <img src="docs/resumo.png" width="225" alt="Resumo da viagem com distância, tempo em movimento, paradas e velocidade média" />
  &nbsp;
  <img src="docs/cartao.png" width="225" alt="Prévia da imagem da viagem e opções para ocultar o trajeto e a velocidade máxima" />
</p>

Antes de salvar a imagem na galeria, posso esconder o traçado e a velocidade máxima.

<sub>Capturas do app com GPS, clima e alertas simulados. Mapas © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> e © <a href="https://carto.com/attributions">CARTO</a>.</sub>

## Como foi feito

Queria descobrir até onde dava pra levar um app web no Android usando o mesmo código. Hoje o navegador e o aplicativo compartilham a interface em **SvelteKit 3, Svelte 6 e TypeScript**. No Android, o **Capacitor 8** dá acesso ao GPS em segundo plano, inclusive com a tela bloqueada.

O **MapLibre** desenha o mapa, o **Photon** encontra os lugares e o **OSRM** calcula os trajetos. A previsão vem do **OpenWeatherMap**. A API em **Rails 8.1** guarda as viagens no **PostgreSQL 16** e usa o **PostGIS** pra encontrar rotas próximas.

## Rodando localmente

Você vai precisar de Ruby 3.3.14 com Bundler, Node.js 24 e Docker Compose. Na raiz do projeto, copie o arquivo de exemplo.

```bash
cp .env.example .env
```

Defina uma senha local em `POSTGRES_PASSWORD` e preencha `OPENWEATHERMAP_API_KEY` pra consultar a previsão. No Bash, carregue essas variáveis e prepare o projeto.

```bash
source .env
export POSTGRES_USER POSTGRES_PASSWORD POSTGRES_HOST POSTGRES_PORT OPENWEATHERMAP_API_KEY

docker compose up -d
(cd frontend && npm ci)
(cd backend && bundle install && bin/rails db:create db:migrate db:seed)
./scripts/dev.sh
```

Abra [localhost:5173](http://localhost:5173) e crie uma conta. A API roda na porta 3000. Nas próximas vezes, basta carregar e exportar as variáveis no terminal e rodar `./scripts/dev.sh`.

<details>
<summary>Gerar um APK de teste</summary>

Com o JDK 21 e o Android SDK instalados, configure em `frontend/.env` as URLs que o celular consegue acessar. Use `VITE_API_URL` para a API Rails e `VITE_PROXY_URL` para o servidor SvelteKit que atende a previsão.

```bash
cd frontend
cp capacitor.config.example.ts capacitor.config.ts
npm run cap:build
```

O APK fica em `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.

</details>
