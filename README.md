<div align="center">

# TrackRide

**Planejador de viagens de moto com previsão do tempo por trecho.**

[![Svelte](https://img.shields.io/badge/Svelte-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Rails](https://img.shields.io/badge/Rails%208.1-CC0000?logo=rubyonrails&logoColor=white)](https://rubyonrails.org)
[![PostGIS](https://img.shields.io/badge/PostGIS-336791?logo=postgresql&logoColor=white)](https://postgis.net)
[![Capacitor](https://img.shields.io/badge/Capacitor-119EFF?logo=capacitor&logoColor=white)](https://capacitorjs.com)

</div>

O TrackRide estima a hora de passagem por cada trecho da viagem e mostra a previsão do tempo para aquele horário. Você pode comparar rotas e simular diferentes horários de saída antes de decidir qual caminho seguir.

<p align="center">
  <img src="docs/demo.gif" width="270" alt="Demonstração do TrackRide alternando entre dois caminhos de Florianópolis a Teutônia e consultando a previsão ao longo da rota" />
  <br />
  <sub>Florianópolis, SC → Teutônia, RS</sub>
</p>

## Rotas e horários de saída

De Florianópolis a Teutônia, o caminho pela Rota do Sol tem mais curvas e acrescenta **5 km e 33 minutos** à viagem em relação à Freeway.

Na simulação pela Freeway, a previsão indica chuva entre Osório e Gravataí para quem sai às 8h. Com a saída às 13h, a nota da mesma rota sobe de **80 para 98**.

<p align="center">
  <img src="docs/mapa.png" width="260" alt="Mapa com a rota mais rápida de 550 km e a alternativa com mais curvas de 555 km" />
  &nbsp;
  <img src="docs/clima.png" width="260" alt="Gráfico das notas por horário de saída e previsão por cidade na hora estimada de passagem" />
</p>

A **nota de 0 a 100** leva em conta chuva, vento, visibilidade, sensação térmica e trechos à noite. A preferência de pilotagem ajusta o peso das condições do tempo.

O app também sugere [postos pelo caminho](docs/postos.md) com base na autonomia da moto. Você pode explorar rotas compartilhadas na região e baixar o mapa para consultar sem sinal.

## Navegação e gravação

Durante a navegação, o mapa mostra a próxima manobra, a distância até ela e a faixa indicada. Se você sair da rota e tiver conexão, o TrackRide recalcula o trajeto.

<p align="center">
  <img src="docs/saida.gif" width="680" alt="O painel de navegação se abre e destaca a faixa da direita para a saída a 970 metros" />
</p>

Para registrar um percurso sem definir um destino, toque em **Gravar pilotagem**.

## Alertas no caminho

O TrackRide indica a distância até o próximo radar, lombada ou trecho com previsão de chuva. Ao abrir o alerta de chuva, você vê o tempo estimado até o trecho e, quando disponível, um posto no caminho.

<table>
  <tr>
    <th width="33%"><sub>Chuva</sub></th>
    <th width="33%"><sub>Radar</sub></th>
    <th width="33%"><sub>Lombada</sub></th>
  </tr>
  <tr>
    <td><a href="docs/alerta-chuva.gif"><img src="docs/alerta-chuva.gif" width="210" alt="Alerta de chuva forte aberto com a previsão de chegada e a distância até um posto" /></a></td>
    <td><a href="docs/alerta-radar.gif"><img src="docs/alerta-radar.gif" width="210" alt="Aproximação de um radar com limite de 60 km/h" /></a></td>
    <td><a href="docs/alerta-lombada.gif"><img src="docs/alerta-lombada.gif" width="210" alt="Alerta de lombada com a distância em metros" /></a></td>
  </tr>
</table>

## Resumo da viagem

Ao encerrar a viagem, você pode conferir o trajeto, a distância, a velocidade média e o tempo em movimento e nas paradas. Antes de salvar o resumo como imagem, você pode ocultar o traçado e a velocidade máxima.

<p align="center">
  <img src="docs/resumo.png" width="235" alt="Resumo da viagem do Centro ao João Paulo com o traçado e as estatísticas do percurso" />
</p>

Sem sinal, o app salva a viagem no aparelho e [sincroniza os dados quando a conexão volta](docs/conexao-viagens.md).

<sub>Capturas do app com GPS, clima e alertas simulados. Mapas © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> e © <a href="https://carto.com/attributions">CARTO</a>.</sub>

## Como foi feito

As versões web e Android compartilham a mesma interface, desenvolvida em **SvelteKit 3, Svelte 6 e TypeScript**. No Android, o **Capacitor** dá acesso ao GPS em segundo plano, inclusive com a tela bloqueada.

O **MapLibre** desenha o mapa, o **Photon** encontra os lugares e o **OSRM** calcula os trajetos. A previsão vem do **OpenWeatherMap**. A API em **Rails 8.1** guarda as viagens no **PostgreSQL 16** e usa o **PostGIS** para encontrar rotas próximas.

## Rodando localmente

Você vai precisar de Ruby 3.3.14 com Bundler, Node.js 24 e Docker Compose. Na raiz do projeto, copie o arquivo de exemplo.

```bash
cp .env.example .env
```

Defina uma senha local em `POSTGRES_PASSWORD` e preencha `OPENWEATHERMAP_API_KEY` para consultar a previsão. No Bash, carregue essas variáveis e prepare o projeto.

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

Com o JDK 21 e o Android SDK 37 instalados, configure em `frontend/.env` as URLs que o celular consegue acessar. Use `VITE_API_URL` para a API Rails e `VITE_PROXY_URL` para o servidor SvelteKit que atende a previsão.

```bash
cd frontend
cp capacitor.config.example.ts capacitor.config.ts
npm run cap:build
```

O app exige Android 8.0 ou superior. O APK fica em `frontend/android/app/build/outputs/apk/debug/app-debug.apk`.

</details>
